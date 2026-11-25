//! Service start and end on a station's workers.

use super::*;

impl NetworkEngine {
    pub(super) fn handle_service_start(&mut self, station: usize, request: u64, server: usize) {
        if self.state[self.state[request as usize].root as usize].terminal
            && !self.state[request as usize].consumer_orphaned
            && !self.query_detached(request)
        {
            return;
        }
        let jitter = self.rng.range_inclusive(0, self.model.run.jitter_ms);
        let mut duration = self.model.stations[station]
            .service_ms
            .saturating_add(jitter);
        if let Some(tail) = self.model.run.slow_tail
            && self.tail_rng.range_inclusive(0, 999) < u64::from(tail.permille)
        {
            duration = duration.saturating_mul(u64::from(tail.factor));
        }
        let end = self.now.millis().saturating_add(duration);
        if end > MAX_SCHEDULABLE_MS {
            self.stop = Some(StopReason::Bounded);
            return;
        }
        self.state[request as usize].service_slot =
            Some((station, server, self.now.millis(), end, false));
        self.server_owners[station][server] = Some(request);
        if let Some(slot) = self.servers_free_at[station].get_mut(server) {
            *slot = SimTime::from_millis(end);
        }
        if let Some(slot) = self.busy_since[station].get_mut(server) {
            *slot = Some(self.now);
        }
        self.busy_servers[station] = self.busy_servers[station].saturating_add(1);
        self.schedule(
            end,
            Scheduled::ServiceEnd {
                station,
                request,
                server,
            },
        );
        self.emit(station, request, TraceKind::ServiceStart, None, None);
    }

    pub(super) fn handle_service_end(&mut self, station: usize, request: u64, server: usize) {
        if (self.state[self.state[request as usize].root as usize].terminal
            && !self.state[request as usize].consumer_detached
            && !self.state[request as usize].consumer_orphaned
            && !self.query_detached(request))
            || self.state[request as usize].visit_completed
            || self.server_owners[station][server] != Some(request)
        {
            return;
        }
        self.state[request as usize].visit_completed = true;
        self.state[request as usize].reservation = None;
        if let Some(slot) = self.state[request as usize].service_slot.as_mut() {
            slot.4 = true;
        }
        let hold = !self.state[request as usize].consumer_orphaned
            && self.state[request as usize].workload.is_some_and(|index| {
                let workload = &self.model.run.workloads[index];
                workload
                    .path
                    .get(self.state[request as usize].hops as usize)
                    .is_some_and(|node| workload.synchronous_callers.contains(node))
                    && (self.state[request as usize].hops as usize + 1) < workload.path.len()
            });
        let admission_hold = !self.state[request as usize].consumer_orphaned
            && !hold
            && self.state[request as usize].workload.is_some_and(|index| {
                let workload = &self.model.run.workloads[index];
                workload
                    .path
                    .get(self.state[request as usize].hops as usize + 1)
                    .is_some_and(|target| workload.backpressure.contains(target))
            });
        if admission_hold {
            self.admission_holds.insert(request);
        }
        let hold = hold || admission_hold;
        let started = if hold {
            let root = self.state[request as usize].root;
            self.held_callers
                .entry(root)
                .or_default()
                .push((station, server, request));
            self.servers_free_at[station][server] = SimTime::from_millis(u64::MAX);
            self.busy_since[station][server]
        } else {
            self.release_worker(station, server, request)
        };
        let station_latency = started.map_or(0, |start| self.now.since(start));
        if let Some(start) = started.filter(|_| !hold) {
            self.account_busy(station, start.millis(), self.now.millis());
        }
        self.completions[station] = self.completions[station].saturating_add(1);
        let index = self.bucket_of(self.now.millis());
        if let Some(bucket) = self
            .bucket_completions
            .get_mut(station)
            .and_then(|buckets| buckets.get_mut(index))
        {
            *bucket = bucket.saturating_add(1);
        }
        self.latency_samples[station].push(station_latency);
        self.circuit_result(station, request, true);
        self.observe_storage(station, request);
        if !self.state[request as usize].consumer_orphaned
            && let Some(index) = self
                .state
                .get(request as usize)
                .and_then(|state| state.workload)
            && let Some(rule) = self.model.run.workloads[index]
                .cache_rules
                .iter()
                .find(|rule| rule.node_id == self.model.stations[station].id)
                .cloned()
        {
            let write =
                self.model.run.workloads[index].operation == crate::model::RequestOperation::Write;
            let hit = if rule.capacity_entries.is_some() {
                let key = self.storage_key(request);
                let cache = self.cache_contents.get_mut(&station).unwrap();
                let hit = if write {
                    if rule.write_policy == crate::model::CacheWritePolicy::WriteBack {
                        cache.accept_write_back(key.clone(), self.now.millis());
                        let root = self.state[request as usize].root;
                        self.pending_write_backs
                            .entry(root)
                            .or_default()
                            .push(station);
                    } else {
                        cache.invalidate(&key, self.now.millis());
                    }
                    false
                } else {
                    cache.lookup(&key, self.now.millis())
                };
                if !hit
                    && (!write || rule.write_policy == crate::model::CacheWritePolicy::WriteThrough)
                {
                    let generation = cache.generation(&key);
                    let root = self.state[request as usize].root;
                    self.pending_cache_fills
                        .entry(root)
                        .or_default()
                        .push(PendingCacheFill {
                            request,
                            station,
                            key,
                            generation,
                            write,
                        });
                }
                hit
            } else {
                !write && self.rng.range_inclusive(0, 999) < u64::from(rule.hit_permille)
            };
            self.state[request as usize].cache_outcome = Some(if write {
                CacheOutcome::Bypass
            } else if hit {
                CacheOutcome::Hit
            } else {
                CacheOutcome::Miss
            });
        }

        let end_to_end = self.end_to_end_for(request);
        self.emit(
            station,
            request,
            TraceKind::ServiceEnd,
            Some(station_latency),
            Some(end_to_end),
        );
        if self.state[request as usize].consumer_orphaned {
            let index = self.state[request as usize].workload.unwrap();
            let broker = self
                .model
                .index_of(
                    self.model.run.workloads[index]
                        .async_handoff
                        .as_ref()
                        .unwrap(),
                )
                .unwrap();
            self.broker_restarts
                .get_mut(&broker)
                .unwrap()
                .orphaned_completions += 1;
            if let Some(delay) = self.model.run.workloads[index].consumer_ack_delay_ms {
                self.schedule(
                    self.now.millis().saturating_add(delay),
                    Scheduled::ConsumerAck { station, request },
                );
            } else {
                self.state[request as usize].consumer_orphaned = false;
            }
            self.dispatch(station);
            return;
        }
        if self.state[request as usize].consumer_detached {
            let index = self.state[request as usize].workload.unwrap();
            self.workload_accounting[index]
                .consumer_visibility
                .running_expired -= 1;
            self.workload_accounting[index]
                .consumer_visibility
                .completed_after_expiry += 1;
            let delay = self.model.run.workloads[index]
                .consumer_ack_delay_ms
                .unwrap();
            self.schedule(
                self.now.millis().saturating_add(delay),
                Scheduled::ConsumerAck { station, request },
            );
            self.dispatch(station);
            return;
        }
        if hold {
            self.emit(station, request, TraceKind::CallerWait, None, None);
        }
        let root = self.state[request as usize].root;
        if self.state[request as usize].workload.is_some_and(|index| {
            self.model.run.workloads[index].async_handoff.as_ref()
                == Some(&self.model.stations[station].id)
        }) && !self.state[root as usize].async_accepted
        {
            if self.model.stations[station].kind == "queue" {
                let previous = self.retained_messages.insert(
                    root,
                    RetainedMessage {
                        broker: station,
                        workload: self.state[request as usize].workload.unwrap(),
                        created_ms: self.state[request as usize].created_ms,
                        broker_hop: self.state[request as usize].hops,
                    },
                );
                debug_assert!(previous.is_none());
            }
            self.state[root as usize].async_accepted = true;
            let workload = self.state[request as usize].workload.unwrap();
            self.workload_accounting[workload]
                .producer_ack_samples
                .push(end_to_end);
            self.emit(
                station,
                request,
                TraceKind::AsyncHandoff,
                None,
                Some(end_to_end),
            );
            self.release_callers(root);
        }
        if let Some(delay) = self.state[request as usize]
            .workload
            .filter(|_| self.state[root as usize].async_accepted)
            .and_then(|index| {
                let workload = &self.model.run.workloads[index];
                (self.state[request as usize].hops as usize + 1 == workload.path.len())
                    .then_some(workload.consumer_ack_delay_ms)
                    .flatten()
            })
        {
            let index = self.state[request as usize].workload.unwrap();
            self.state[request as usize].consumer_ack_pending = true;
            self.workload_accounting[index].consumer_ack.pending += 1;
            self.emit(station, request, TraceKind::ConsumerAckWait, None, None);
            self.schedule(
                self.now.millis().saturating_add(delay),
                Scheduled::ConsumerAck { station, request },
            );
            if let Some(timeout) = self.model.run.workloads[index].consumer_ack_timeout_ms {
                self.schedule(
                    self.now.millis().saturating_add(timeout),
                    Scheduled::ConsumerAckTimeout { station, request },
                );
            }
            self.dispatch(station);
            return;
        }
        if self.wait_for_write_copies(station, request) {
            self.dispatch(station);
            return;
        }
        self.complete_and_route(station, request, end_to_end);
    }
}

#[cfg(test)]
mod worker_ownership_tests {
    use super::*;

    fn engine(hold: bool) -> NetworkEngine {
        let graph=serde_json::from_value(serde_json::json!({
            "schema_version":"0.3.0","graph_id":"worker-ownership","revision":"rev-1",
            "nodes":[{"id":"api","kind":"service","label":"API","configuration":{"replicas":1}},{"id":"db","kind":"database","label":"Database","configuration":{}}],
            "edges":[{"id":"read","source":"api","target":"db","relationship":"reads_from"}],"provenance":{"sources":[]}
        })).unwrap();
        let inputs=serde_json::from_value(serde_json::json!({
            "id":"ownership","seed":1,"duration_ms":40,"arrival_interval_ms":5,"service_ms":[["service",1],["database",20]],"jitter_ms":0,"queue_capacity":null,"ingress":["api"],"bucket_ms":10,"max_hops":64,"max_events":10000,"max_sim_time_ms":1000,"max_trace_events":1000,
            "workloads":if hold {serde_json::json!([{"id":"held","path":["api","db"],"arrival_interval_ms":100,"duration_ms":1,"synchronous_callers":["api"]}])}else{serde_json::json!([])}
        })).unwrap();
        NetworkEngine::new(crate::from_graph(graph, inputs).unwrap()).unwrap()
    }

    #[test]
    fn stale_visit_completion_and_release_cannot_free_a_reused_worker() {
        let mut engine = engine(false);
        let api = engine.model.index_of("api").unwrap();
        while engine.step().is_some() {
            if engine.now.millis() == 5
                && engine.server_owners[api][0].is_some_and(|owner| owner != 0)
            {
                break;
            }
        }
        assert!(
            !engine.state[0].terminal,
            "the first journey is still in its database dependency"
        );
        let owner = engine.server_owners[api][0].unwrap();
        assert_ne!(owner, 0);
        let report = engine.report();
        let expected = engine.snapshot().restore().run();
        engine.handle_service_end(api, 0, 0);
        engine.release_caller_slot(api, 0, 0);
        assert_eq!(engine.server_owners[api][0], Some(owner));
        assert_eq!(engine.report(), report);
        assert_eq!(engine.run(), expected);
    }

    #[test]
    fn duplicate_completion_cannot_duplicate_a_held_reservation_or_its_release() {
        let mut engine = engine(true);
        let api = engine.model.index_of("api").unwrap();
        while engine.step().is_some() {
            if engine.state[0].visit_completed {
                break;
            }
        }
        assert_eq!(engine.server_owners[api][0], Some(0));
        assert_eq!(engine.held_callers[&0].len(), 1);
        let report = engine.report();
        engine.handle_service_end(api, 0, 0);
        assert_eq!(engine.report(), report);
        assert_eq!(engine.held_callers[&0].len(), 1);
        while engine.step().is_some() {}
        let completed = engine.report();
        assert_eq!(completed.network.completed, 1);
        assert_eq!(engine.server_owners[api][0], None);
        engine.release_caller_slot(api, 0, 0);
        assert_eq!(engine.report(), completed);
    }
}

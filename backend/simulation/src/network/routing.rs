//! Releasing workers and callers, completing journeys and routing to successors through circuits.

use super::*;

impl NetworkEngine {
    /// Release a worker only when the exact visit still owns it. Late attempts cannot free reuse.
    pub(super) fn release_worker(
        &mut self,
        station: usize,
        server: usize,
        request: u64,
    ) -> Option<SimTime> {
        if self.server_owners[station][server] != Some(request) {
            return None;
        }
        self.server_owners[station][server] = None;
        let start = self.busy_since[station][server].take();
        if start.is_some() {
            self.busy_servers[station] = self.busy_servers[station].saturating_sub(1);
        }
        self.servers_free_at[station][server] = self.now;
        start
    }

    pub(super) fn release_caller_slot(&mut self, station: usize, server: usize, request: u64) {
        self.admission_holds.remove(&request);
        let Some(start) = self.release_worker(station, server, request) else {
            return;
        };
        self.account_busy(station, start.millis(), self.now.millis());
        self.emit(station, request, TraceKind::CallerRelease, None, None);
    }

    pub(super) fn release_admission(&mut self, request: u64) {
        let root = self.state[request as usize].root;
        let Some(held) = self.held_callers.get_mut(&root) else {
            return;
        };
        let Some(position) = held
            .iter()
            .position(|(_, _, parent)| self.admission_holds.contains(parent))
        else {
            return;
        };
        let (station, server, parent) = held.remove(position);
        if held.is_empty() {
            self.held_callers.remove(&root);
        }
        self.release_caller_slot(station, server, parent);
        self.dispatch(station);
    }

    pub(super) fn resume_caller(&mut self, root: u64, station: usize) -> Option<usize> {
        let held = self.held_callers.get_mut(&root)?;
        let position = held.iter().position(|&(owner, _, _)| owner == station)?;
        let (_, server, request) = held.remove(position);
        if held.is_empty() {
            self.held_callers.remove(&root);
        }
        self.release_caller_slot(station, server, request);
        Some(server)
    }

    pub(super) fn release_callers(&mut self, root: u64) {
        let held = self.held_callers.remove(&root).unwrap_or_default();
        for (station, server, request) in held {
            self.release_caller_slot(station, server, request);
            self.dispatch(station);
        }
    }

    /// Closes one request's stay at a station: route on, or end its journey.
    ///
    /// A station with no successors is terminal, so a completion there is a journey end. That rule
    /// applies to a pass-through exactly as it does to a queueing station: an `external` node with an
    /// outgoing edge forwards the demand it sources rather than swallowing it. Either way the
    /// completion frees a server, so the next waiting request is dispatched — a terminal station's
    /// backlog must drain exactly like any other station's.
    pub(super) fn complete_and_route(&mut self, station: usize, request: u64, end_to_end: u64) {
        if self.state[request as usize].query_coordinator.is_some() {
            self.physical_query_reply(station, request, true);
            self.dispatch(station);
            return;
        }
        if self.begin_physical_read(station, request) {
            self.dispatch(station);
            return;
        }

        let hit_return = self.state.get(request as usize).and_then(|state| {
            if state.cache_outcome != Some(CacheOutcome::Hit) {
                return None;
            }
            state.workload.and_then(|index| {
                self.model.run.workloads[index]
                    .cache_rules
                    .iter()
                    .find(|rule| {
                        rule.node_id == self.model.stations[station].id
                            && rule.hit_return_to.is_some()
                    })
                    .map(|_| index)
            })
        });
        if let Some(index) = hit_return {
            self.state[request as usize].hops =
                self.model.run.workloads[index].path.len() as u32 - 2;
            self.route_to_successors(station, request);
            self.dispatch(station);
            return;
        }
        if self.model.stations[station].successors.is_empty()
            || self
                .state
                .get(request as usize)
                .is_some_and(|state| state.cache_outcome == Some(CacheOutcome::Hit))
            || self.state.get(request as usize).is_some_and(|state| {
                state.workload.is_some_and(|index| {
                    state.hops as usize + 1 >= self.model.run.workloads[index].path.len()
                })
            })
        {
            self.finish_journey(station, request, end_to_end);
        } else {
            self.route_to_successors(station, request);
        }
        self.dispatch(station);
    }

    /// End-to-end latency for one request: now minus its creation instant.
    pub(super) fn end_to_end_for(&self, request: u64) -> u64 {
        self.state.get(request as usize).map_or(0, |state| {
            self.now.millis().saturating_sub(state.created_ms)
        })
    }

    pub(super) fn finish_journey(&mut self, station: usize, request: u64, end_to_end: u64) {
        let root = self.state[request as usize].root;
        if self.state[root as usize].terminal {
            return;
        }
        self.state[root as usize].terminal = true;
        self.retained_messages.remove(&root);
        for cache in self.pending_write_backs.remove(&root).unwrap_or_default() {
            self.cache_contents
                .get_mut(&cache)
                .unwrap()
                .finish_write_back(!self.state[request as usize].end_on_arrival);
        }
        let fills = self.pending_cache_fills.remove(&root).unwrap_or_default();
        for fill in fills {
            let available = !self.unavailable(fill.station);
            let cache = self.cache_contents.get_mut(&fill.station).unwrap();
            if self.state[request as usize].end_on_arrival {
                if fill.write {
                    cache.abandon_write();
                } else {
                    cache.abandon();
                }
            } else if fill.write {
                cache.fill_write(fill.key, fill.generation, available, self.now.millis());
            } else {
                cache.fill(fill.key, fill.generation, available, self.now.millis());
            }
        }
        self.completed = self.completed.saturating_add(1);
        if let Some(index) = self
            .state
            .get(request as usize)
            .and_then(|state| state.workload)
        {
            self.workload_accounting[index].completed += 1;
            if self.state[root as usize].async_accepted {
                self.workload_accounting[index].async_completed += 1;
            }
            self.workload_accounting[index].latencies.push(end_to_end);
        }
        self.end_to_end_samples.push(end_to_end);
        self.emit(
            station,
            request,
            TraceKind::JourneyEnd,
            None,
            Some(end_to_end),
        );
        self.release_callers(root);
    }

    /// Routes one completed request to its next station under the equal-split rule.
    pub(super) fn route_to_successors(&mut self, station: usize, request: u64) {
        let successors = self.model.stations[station].successors.clone();
        if successors.is_empty() {
            return;
        }
        // Equal split, made reproducible: a station's completions rotate through its successor list in
        // station order, so of `n` successors each receives one in every `n` completions.
        let offset = self.routed_from[station] as usize;
        let workload = self
            .state
            .get(request as usize)
            .and_then(|state| state.workload);
        let mut successor = if let Some(index) = workload {
            let hops = self.state[request as usize].hops as usize;
            self.model
                .index_of(&self.model.run.workloads[index].path[hops + 1])
                .expect("audited path")
        } else {
            successors[offset % successors.len()]
        };
        if let Some(index) = workload
            && self.unavailable(successor)
            && let Some(backup) = self.model.run.workloads[index]
                .failover
                .iter()
                .find(|rule| rule.primary == self.model.stations[successor].id)
                .and_then(|rule| self.model.index_of(&rule.backup))
            && !self.unavailable(backup)
            && successors.contains(&backup)
        {
            self.state[request as usize].failover_from = Some(successor);
            successor = backup;
            self.workload_accounting[index].failovers += 1;
        }
        if let Some(index) = workload
            && !self.circuit_allows(station, successor, request, index)
        {
            self.reject_request(
                station,
                request,
                self.bucket_of(self.now.millis()),
                RejectionReason::CircuitOpen,
            );
            self.dispatch(station);
            return;
        }
        let local = workload.and_then(|index| {
            self.model.run.workloads[index]
                .link_delays
                .iter()
                .find(|link| {
                    link.from == self.model.stations[station].id
                        && link.to == self.model.stations[successor].id
                })
        });
        let physical = self.link_specs.get(&(station, successor));
        let delay = physical.map_or(0, |link| {
            link.latency_ms.saturating_add(link.cross_region_ms)
        });
        let Some(timing) = self.wire_clock.reserve(
            station,
            successor,
            self.now.millis(),
            local.map_or(0, |link| link.payload_bytes),
            crate::wire::WireSpec {
                propagation_ms: delay,
                bandwidth_bytes_per_sec: physical.and_then(|link| link.bandwidth_bytes_per_sec),
            },
            MAX_SCHEDULABLE_MS,
        ) else {
            self.stop = Some(StopReason::Bounded);
            return;
        };
        let (start, end, due) = (timing.start_ms, timing.end_ms, timing.arrival_ms);
        self.state[request as usize].transmission = Some((start, end));
        self.state[request as usize].route_from = Some(station);
        self.state[request as usize].payload_bytes = local.map_or(0, |link| link.payload_bytes);
        self.state[request as usize].route_plan = Some((successor, due));
        self.emit(station, request, TraceKind::Route, None, None);
        self.routed_from[station] = self.routed_from[station].saturating_add(1);

        let hops = self
            .state
            .get(request as usize)
            .map_or(0, |state| state.hops);
        let next_hops = hops.saturating_add(1);
        let created_ms = self
            .state
            .get(request as usize)
            .map_or(0, |state| state.created_ms);
        let end_on_arrival = next_hops >= self.model.run.max_hops;
        let next_request =
            self.create_request(created_ms, next_hops, end_on_arrival, false, Some(request));
        self.state[next_request as usize].workload = workload;
        self.state[next_request as usize].circuit_caller = Some(station);
        self.state[next_request as usize].circuit_token = Some(request);
        self.state[request as usize].routed_child = Some(next_request);
        self.schedule(
            due,
            Scheduled::Arrival {
                station: successor,
                request: next_request,
            },
        );
    }

    pub(super) fn circuit_allows(
        &mut self,
        caller: usize,
        target: usize,
        token: u64,
        index: usize,
    ) -> bool {
        let Some(policy) = self.model.run.workloads[index]
            .circuit_breakers
            .iter()
            .find(|rule| rule.node_id == self.model.stations[target].id)
        else {
            return true;
        };
        let circuit = self.circuits.entry((caller, target)).or_insert_with(|| {
            crate::circuit::Breaker::new(policy.failure_threshold, policy.cooldown_ms)
        });
        let allowed = circuit.allows(self.now.millis(), token);
        if allowed {
            self.state[token as usize].circuit_epoch = Some(circuit.epoch());
        }
        if allowed && circuit.probe == Some(token) {
            self.state[token as usize].recovery_probe = true;
        }
        allowed
    }
    pub(super) fn circuit_result(&mut self, target: usize, request: u64, success: bool) {
        let state = self.state[request as usize];
        let Some(index) = state.workload else {
            return;
        };
        if !self.model.run.workloads[index]
            .circuit_breakers
            .iter()
            .any(|rule| rule.node_id == self.model.stations[target].id)
        {
            return;
        }
        if let Some(circuit) = state
            .circuit_caller
            .and_then(|caller| self.circuits.get_mut(&(caller, target)))
        {
            if success {
                let token = state.circuit_token.unwrap_or(request);
                if let Some(epoch) = self.state[token as usize].circuit_epoch {
                    circuit.success(token, epoch);
                }
            } else {
                let token = state.circuit_token.unwrap_or(request);
                if let Some(epoch) = self.state[token as usize].circuit_epoch {
                    circuit.failure(self.now.millis(), token, epoch);
                }
            }
        }
    }
}

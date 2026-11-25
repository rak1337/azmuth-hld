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
        if self.state[root as usize].abandoned_by.is_some() {
            self.close_abandoned(station, request);
            return;
        }
        self.state[root as usize].terminal = true;
        self.drop_calls(root);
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
        let successor_count = self.model.stations[station].successors.len();
        if successor_count == 0 {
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
        } else if let Some(target) = self.state[request as usize]
            .call_target
            .filter(|target| self.model.stations[station].successors.contains(target))
        {
            target
        } else {
            self.model.stations[station].successors[offset % successor_count]
        };
        if let Some(index) = workload
            && self.unavailable(successor)
            && let Some(backup) = self.model.run.workloads[index]
                .failover
                .iter()
                .find(|rule| rule.primary == self.model.stations[successor].id)
                .and_then(|rule| self.model.index_of(&rule.backup))
            && !self.unavailable(backup)
            && self.model.stations[station].successors.contains(&backup)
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
        let edge = self.edge_calls.get(&(station, successor)).copied();
        let call_due = edge.map(|(timeout, _, _)| self.now.millis().saturating_add(timeout));
        if call_due.is_some_and(|due| due > MAX_SCHEDULABLE_MS) {
            self.stop = Some(StopReason::Bounded);
            return;
        }
        let attempt = self.state[request as usize].call_attempt.max(1);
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
        if let Some(due_ms) = call_due {
            self.call_trace = Some(CallTrace {
                target: successor,
                due_ms: Some(due_ms),
                attempt,
                abandoned: None,
                retry: None,
            });
        }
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
        if let (Some((_, retries, backoff_ms)), Some(due_ms)) = (edge, call_due) {
            let root = self.state[request as usize].root;
            let call = self.next_call;
            self.next_call += 1;
            self.calls.insert(
                call,
                Call {
                    root,
                    caller: station,
                    target: successor,
                    caller_visit: request,
                    child: next_request,
                    attempt,
                    retries,
                    backoff_ms,
                    backing_off: false,
                },
            );
            self.call_stacks.entry(root).or_default().push(call);
            self.schedule(due_ms, Scheduled::CallTimeout { call });
        }
    }

    /// Closes every call the journey has now answered by arriving back at its caller.
    ///
    /// Arriving at a station answers that station's outstanding call and every call nested inside it.
    pub(super) fn answer_calls(&mut self, root: u64, station: usize) {
        let Some(stack) = self.call_stacks.get_mut(&root) else {
            return;
        };
        let calls = &mut self.calls;
        if let Some(position) = stack.iter().position(|id| calls[id].caller == station) {
            for id in stack.drain(position..) {
                calls.remove(&id);
            }
        }
        if stack.is_empty() {
            self.call_stacks.remove(&root);
        }
    }

    /// Forgets every outstanding call of a journey that has ended; their timers become no-ops.
    pub(super) fn drop_calls(&mut self, root: u64) {
        for id in self.call_stacks.remove(&root).unwrap_or_default() {
            self.calls.remove(&id);
        }
    }

    /// The caller stops waiting. The called work is handed to a separate abandoned root, which keeps
    /// running and occupying capacity but is never counted as a journey; the caller re-sends after
    /// the edge's backoff while retries remain, and otherwise fails the journey.
    pub(super) fn call_timeout(&mut self, id: u64) {
        let Some(call) = self.calls.get(&id).copied() else {
            return;
        };
        let root = call.root;
        if call.backing_off || self.state[root as usize].terminal {
            return;
        }
        let mut stack = self.call_stacks.remove(&root).unwrap_or_default();
        let position = stack
            .iter()
            .position(|&other| other == id)
            .expect("outstanding call is on its journey's stack");
        let deeper = stack.split_off(position + 1);
        stack.pop();
        if !stack.is_empty() {
            self.call_stacks.insert(root, stack);
        }
        self.calls.remove(&id);

        let journey = self.state[root as usize];
        let ghost = self.create_request(journey.created_ms, 0, false, false, None);
        self.state[ghost as usize].abandoned_by = Some(call.caller);
        self.state[ghost as usize].workload = journey.workload;
        self.state[ghost as usize].retries = journey.retries;
        self.state[ghost as usize].current_visit = journey.current_visit.max(call.child);
        for visit in call.child..ghost {
            if self.state[visit as usize].root == root {
                self.state[visit as usize].root = ghost;
            }
        }
        if let Some(held) = self.held_callers.remove(&root) {
            let (moved, kept): (Vec<_>, Vec<_>) = held
                .into_iter()
                .partition(|&(_, _, visit)| visit >= call.child);
            if !kept.is_empty() {
                self.held_callers.insert(root, kept);
            }
            if !moved.is_empty() {
                self.held_callers.insert(ghost, moved);
            }
        }
        if let Some(fills) = self.pending_cache_fills.remove(&root) {
            let (moved, kept): (Vec<_>, Vec<_>) = fills
                .into_iter()
                .partition(|fill| fill.request >= call.child);
            if !kept.is_empty() {
                self.pending_cache_fills.insert(root, kept);
            }
            if !moved.is_empty() {
                self.pending_cache_fills.insert(ghost, moved);
            }
        }
        for &nested in &deeper {
            if let Some(nested) = self.calls.get_mut(&nested) {
                nested.root = ghost;
            }
        }
        if !deeper.is_empty() {
            self.call_stacks.insert(ghost, deeper);
        }
        self.state[root as usize].current_visit = call.caller_visit;
        self.station_call_timeouts[call.caller] += 1;
        if let Some(index) = journey.workload {
            self.workload_accounting[index].call_timeouts += 1;
        }

        if call.attempt <= call.retries {
            let due = self.now.millis().saturating_add(call.backoff_ms);
            if due > MAX_SCHEDULABLE_MS {
                self.stop = Some(StopReason::Bounded);
                return;
            }
            let visit = self.state[call.caller_visit as usize];
            let resend = self.create_request(
                visit.created_ms,
                visit.hops,
                visit.end_on_arrival,
                false,
                Some(call.caller_visit),
            );
            let state = &mut self.state[resend as usize];
            state.workload = visit.workload;
            state.station = Some(call.caller);
            state.arrived = true;
            state.visit_completed = true;
            state.cache_outcome = visit.cache_outcome;
            state.call_attempt = call.attempt + 1;
            state.call_target = Some(call.target);
            self.state[root as usize].current_visit = resend;
            let retry = self.next_call;
            self.next_call += 1;
            self.calls.insert(
                retry,
                Call {
                    caller_visit: resend,
                    child: resend,
                    attempt: call.attempt + 1,
                    backing_off: true,
                    ..call
                },
            );
            self.call_stacks.entry(root).or_default().push(retry);
            self.schedule(due, Scheduled::CallRetry { call: retry });
            self.call_trace = Some(CallTrace {
                target: call.target,
                due_ms: Some(self.now.millis()),
                attempt: call.attempt,
                abandoned: Some(call.child),
                retry: Some((resend, due)),
            });
            self.emit(
                call.caller,
                call.caller_visit,
                TraceKind::CallTimeout,
                None,
                None,
            );
            return;
        }
        self.call_trace = Some(CallTrace {
            target: call.target,
            due_ms: Some(self.now.millis()),
            attempt: call.attempt,
            abandoned: Some(call.child),
            retry: None,
        });
        self.emit(
            call.caller,
            call.caller_visit,
            TraceKind::CallTimeout,
            None,
            None,
        );
        self.reject_request(
            call.caller,
            call.caller_visit,
            self.bucket_of(self.now.millis()),
            RejectionReason::CallTimeout,
        );
    }

    /// The backoff after a timed-out call has passed: the caller sends the call again.
    pub(super) fn call_retry(&mut self, id: u64) {
        let Some(call) = self.calls.get(&id).copied() else {
            return;
        };
        if !call.backing_off || self.state[call.root as usize].terminal {
            return;
        }
        if let Some(stack) = self.call_stacks.get_mut(&call.root) {
            stack.retain(|&other| other != id);
            if stack.is_empty() {
                self.call_stacks.remove(&call.root);
            }
        }
        self.calls.remove(&id);
        self.station_call_retries[call.caller] += 1;
        if let Some(index) = self.state[call.caller_visit as usize].workload {
            self.workload_accounting[index].call_retries += 1;
        }
        self.call_trace = Some(CallTrace {
            target: call.target,
            due_ms: None,
            attempt: call.attempt,
            abandoned: None,
            retry: None,
        });
        self.emit(
            call.caller,
            call.caller_visit,
            TraceKind::CallRetry,
            None,
            None,
        );
        self.route_to_successors(call.caller, call.caller_visit);
    }

    /// Ends abandoned work without counting it as a journey, and frees what it still holds.
    pub(super) fn close_abandoned(&mut self, station: usize, request: u64) {
        let ghost = self.state[request as usize].root;
        self.state[ghost as usize].terminal = true;
        self.drop_calls(ghost);
        for fill in self.pending_cache_fills.remove(&ghost).unwrap_or_default() {
            let cache = self.cache_contents.get_mut(&fill.station).unwrap();
            if fill.write {
                cache.abandon_write();
            } else {
                cache.abandon();
            }
        }
        let end_to_end = self.end_to_end_for(request);
        self.emit(
            station,
            request,
            TraceKind::AbandonedEnd,
            None,
            Some(end_to_end),
        );
        self.release_callers(ghost);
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
        let state = &self.state[request as usize];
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

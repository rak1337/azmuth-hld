//! The `(time, sequence)` scheduler: stepping, emitting trace events and dispatching what is due.

use super::*;

impl NetworkEngine {
    /// Borrows the model this engine executes.
    pub fn model(&self) -> &Network {
        &self.model
    }

    /// Seed every random draw in this run uses.
    pub fn seed(&self) -> u64 {
        self.model.run.seed
    }

    /// Simulated time reached so far.
    pub fn now(&self) -> SimTime {
        self.now
    }

    /// Events processed, including any whose trace event was dropped.
    pub fn events_processed(&self) -> u64 {
        self.events_processed
    }

    /// The retained trace so far.
    pub fn trace(&self) -> &VecDeque<TraceEvent> {
        &self.trace
    }

    /// Asks the run to stop at the next step boundary.
    pub fn cancel(&mut self) {
        self.cancelled = true;
    }

    /// Reports whether cancellation was requested.
    pub fn is_cancelled(&self) -> bool {
        self.cancelled
    }

    /// Captures the whole engine state for replay.
    pub fn snapshot(&self) -> NetworkSnapshot {
        NetworkSnapshot {
            engine: self.clone(),
        }
    }

    /// Processes exactly one event, returning the trace event it emitted.
    pub fn step(&mut self) -> Option<TraceEvent> {
        if self.stop.is_some() {
            return None;
        }
        if self.cancelled {
            self.stop = Some(StopReason::Cancelled);
            return None;
        }
        if self.events_processed >= self.model.run.max_events {
            self.stop = Some(StopReason::EventBudgetExhausted);
            return None;
        }
        if self.state.len() > MAX_REQUEST_VISITS {
            self.stop = Some(StopReason::Bounded);
            return None;
        }
        let Some((&(time_ms, _sequence), _)) = self.queue.iter().next() else {
            self.stop = Some(StopReason::Drained);
            return None;
        };
        if time_ms > self.cutoff_ms() {
            // The next event lies past the observation boundary; it is left scheduled, not processed.
            self.stop = Some(self.cutoff_stop());
            return None;
        }
        let Some((_, kind)) = self.queue.pop_first() else {
            self.stop = Some(StopReason::Drained);
            return None;
        };
        self.now = SimTime::from_millis(time_ms);
        self.events_processed = self.events_processed.saturating_add(1);
        self.handle(kind);
        self.trace.back().cloned()
    }

    /// Runs until a stop condition is reached and reports the result.
    pub fn run(&mut self) -> SimulationReport {
        while self.step().is_some() {}
        self.report()
    }

    /// The observation cutoff: the earliest applicable boundary. An event exactly on it is processed.
    pub fn cutoff_ms(&self) -> u64 {
        self.model
            .run
            .duration_ms
            .min(self.model.run.max_sim_time_ms)
    }

    /// The stop reason implied by reaching the cutoff. Ties go to the explicit time budget.
    pub(super) fn cutoff_stop(&self) -> StopReason {
        if self.model.run.max_sim_time_ms <= self.model.run.duration_ms {
            StopReason::TimeBudgetExhausted
        } else {
            StopReason::DurationReached
        }
    }

    /// The boundary this report observes.
    ///
    /// Reaching the cutoff or draining the queue observes the whole cutoff window. A budget or a halt
    /// that stops the run early observes only up to the last processed event, so its report is
    /// partial by construction.
    pub(super) fn observation_ms(&self) -> u64 {
        match self.stop {
            Some(
                StopReason::DurationReached | StopReason::TimeBudgetExhausted | StopReason::Drained,
            ) => self.cutoff_ms(),
            Some(
                StopReason::EventBudgetExhausted | StopReason::Cancelled | StopReason::Bounded,
            )
            | None => self.now.millis(),
        }
    }

    /// Bucket index one timestamp belongs to, clamped into the declared series.
    ///
    /// The last bucket is a partial bucket: it ends at the observation boundary when that boundary
    /// does not fall on a bucket edge. An event exactly on the boundary therefore belongs to the last
    /// bucket, which keeps the buckets summing to the aggregates.
    pub(super) fn bucket_of(&self, time_ms: u64) -> usize {
        let width = self.model.run.bucket_ms.max(1);
        let last = self
            .bucket_arrivals
            .first()
            .map_or(0, Vec::len)
            .saturating_sub(1);
        ((time_ms / width) as usize).min(last)
    }

    /// Schedules one event under the total order `(time, sequence)`.
    ///
    /// The key and the event live in one map entry, so the order an event runs in cannot be separated
    /// from the event itself. `sequence` is assigned at scheduling time, which is what makes a tie at
    /// one timestamp replay identically.
    pub(super) fn schedule(&mut self, time_ms: u64, kind: Scheduled) {
        if self.next_sequence > MAX_SCHEDULER_SEQUENCE || time_ms > MAX_SCHEDULABLE_MS {
            // Refuse out-of-range events rather than wrapping sequence or running them early.
            self.stop = Some(StopReason::Bounded);
            return;
        }
        let sequence = self.next_sequence;
        self.next_sequence = self.next_sequence.saturating_add(1);
        self.queue.insert((time_ms, sequence), kind);
    }

    /// Pushes a trace event, dropping the oldest when the retained cap is reached.
    pub(super) fn emit(
        &mut self,
        station: usize,
        request: u64,
        kind: TraceKind,
        station_latency_ms: Option<u64>,
        end_to_end_latency_ms: Option<u64>,
    ) {
        let cap = self.model.run.max_trace_events as usize;
        let depth = self.waiting[station].len() as u64;
        let index = self.bucket_of(self.now.millis());
        if let Some(slot) = self
            .bucket_max_queue
            .get_mut(station)
            .and_then(|buckets| buckets.get_mut(index))
        {
            *slot = (*slot).max(depth);
        }
        let call = self.call_trace.take();
        let abandoned = self.state[self.state[request as usize].root as usize]
            .abandoned_by
            .is_some()
            .then_some(true);
        let event = TraceEvent {
            abandoned,
            call_timeout_due_ms: call.and_then(|call| call.due_ms),
            call_attempt: call.map(|call| call.attempt),
            abandoned_request: call.and_then(|call| call.abandoned),
            query_coordinator: self.state[request as usize].query_coordinator,
            query: self.query_trace.clone(),
            visibility_deadline_ms: self.state[request as usize].consumer_lease_deadline,
            delivery_orphaned: self.state[request as usize]
                .consumer_orphaned
                .then_some(true),
            delivery_expired: self.state[request as usize]
                .consumer_lease_deadline
                .map(|_| self.state[request as usize].consumer_detached),
            circuit_probe: if matches!(kind, TraceKind::Route | TraceKind::Arrival)
                && (self.state[request as usize].recovery_probe
                    || self.state[request as usize]
                        .circuit_token
                        .is_some_and(|token| self.state[token as usize].recovery_probe))
            {
                Some(true)
            } else {
                None
            },
            failover_from: if kind == TraceKind::Route {
                self.state[request as usize]
                    .failover_from
                    .map(|index| self.model.stations[index].id.clone())
            } else {
                None
            },
            redelivery_broker: if kind == TraceKind::ConsumerRedelivery {
                self.state[request as usize]
                    .workload
                    .and_then(|index| self.model.run.workloads[index].async_handoff.clone())
            } else {
                None
            },
            retry_request: if matches!(kind, TraceKind::Retry | TraceKind::ConsumerRedelivery) {
                self.state[request as usize].retry_plan.map(|plan| plan.1)
            } else {
                call.and_then(|call| call.retry).map(|(visit, _)| visit)
            },
            retry_due_ms: if matches!(kind, TraceKind::Retry | TraceKind::ConsumerRedelivery) {
                self.state[request as usize].retry_plan.map(|plan| plan.0)
            } else {
                call.and_then(|call| call.retry).map(|(_, due)| due)
            },
            counts_as_station_rejection: if matches!(
                kind,
                TraceKind::Rejection
                    | TraceKind::Retry
                    | TraceKind::ConsumerDeliveryRejected
                    | TraceKind::ConsumerLeaseExpired
                    | TraceKind::ReadQueryRejected
            ) || (kind == TraceKind::AbandonedEnd
                && self.state[request as usize].rejection_reason.is_some())
            {
                Some(self.state[request as usize].rejection_accounted)
            } else {
                None
            },
            required_write_copies: self.state[request as usize]
                .write_ack
                .map(|(_, _, required)| required),
            write_version: self.state[request as usize]
                .write_ack
                .map(|(_, version, _)| version),
            visible_write_copies: self.state[request as usize].write_ack.map(
                |(primary, version, _)| {
                    self.visible_write_copies(primary, &self.storage_key(request), version)
                },
            ),
            storage_key: if self.model.stations[station].kind == "database" {
                self.storage_key(request)
            } else {
                None
            },
            required_read_copies: self
                .read_copy_visibility(station, request)
                .map(|(required, _)| required),
            visible_read_copies: self
                .read_copy_visibility(station, request)
                .map(|(_, visible)| visible),
            hop_limited: (kind == TraceKind::JourneyEnd)
                .then_some(self.state[request as usize].end_on_arrival),
            required_replica_version: self
                .state
                .get(request as usize)
                .and_then(|state| state.freshness_target),
            sequence: self.trace_sequence,
            time_ms: self.now.millis(),
            station,
            station_id: self.model.stations[station].id.clone(),
            request,
            parent_request: self
                .state
                .get(request as usize)
                .and_then(|state| state.parent_request),
            workload_id: self
                .state
                .get(request as usize)
                .and_then(|state| state.workload)
                .map(|index| self.model.run.workloads[index].id.clone()),
            cache_outcome: self
                .state
                .get(request as usize)
                .and_then(|state| state.cache_outcome),
            route_to: if kind == TraceKind::Route {
                self.state
                    .get(request as usize)
                    .and_then(|state| state.route_plan)
                    .map(|(to, _)| self.model.stations[to].id.clone())
            } else {
                call.map(|call| self.model.stations[call.target].id.clone())
            },
            arrival_due_ms: if kind == TraceKind::Route {
                self.state
                    .get(request as usize)
                    .and_then(|state| state.route_plan)
                    .map(|(_, due)| due)
            } else {
                None
            },
            transmission_start_ms: if kind == TraceKind::Route {
                self.state
                    .get(request as usize)
                    .and_then(|state| state.transmission)
                    .map(|(start, _)| start)
            } else {
                None
            },
            transmission_end_ms: if kind == TraceKind::Route {
                self.state
                    .get(request as usize)
                    .and_then(|state| state.transmission)
                    .map(|(_, end)| end)
            } else {
                None
            },
            rejection_reason: if matches!(
                kind,
                TraceKind::Rejection
                    | TraceKind::Retry
                    | TraceKind::ConsumerDeliveryRejected
                    | TraceKind::ConsumerLeaseExpired
                    | TraceKind::ReadQueryRejected
                    | TraceKind::AbandonedEnd
            ) {
                self.state
                    .get(request as usize)
                    .and_then(|state| state.rejection_reason)
            } else {
                None
            },
            kind,
            queue_depth: depth,
            busy_servers: self.busy_servers[station],
            station_latency_ms,
            end_to_end_latency_ms,
        };
        self.trace_total = self.trace_total.saturating_add(1);
        self.trace_sequence = self.trace_sequence.saturating_add(1);
        if cap == 0 {
            self.trace_dropped = self.trace_dropped.saturating_add(1);
            return;
        }
        if self.trace.len() >= cap {
            self.trace.pop_front();
            self.trace_dropped = self.trace_dropped.saturating_add(1);
        }
        self.trace.push_back(event);
    }

    /// Records a finished service interval: it joins the station total and the buckets it spans.
    ///
    /// The interval is split at bucket boundaries so every occupied millisecond lands in exactly one
    /// bucket, and the station total is the sum of the finished intervals plus the still-running ones
    /// clipped to the observation boundary.
    pub(super) fn account_busy(&mut self, station: usize, start_ms: u64, end_ms: u64) {
        if end_ms <= start_ms {
            return;
        }
        self.busy_done_ms[station] = self.busy_done_ms[station].saturating_add(end_ms - start_ms);
        let width = self.model.run.bucket_ms.max(1);
        split_busy(&mut self.bucket_busy_ms[station], width, start_ms, end_ms);
    }

    /// Server time occupied at `station` over the covered window.
    ///
    /// Finished intervals come from the accumulated total; a service still running at the boundary
    /// contributes the part of its interval that falls inside the window, clipped to it. Reading this
    /// repeatedly cannot double count because the running part is derived, never accumulated.
    pub(super) fn busy_ms_covered(&self, station: usize, covered_ms: u64) -> u64 {
        let mut total = self.busy_done_ms[station];
        for (index, started) in self.busy_since[station].iter().enumerate() {
            let Some(started) = started else {
                continue;
            };
            let end = self.servers_free_at[station][index]
                .millis()
                .min(covered_ms);
            total = total.saturating_add(end.saturating_sub(started.millis()));
        }
        total
    }

    pub(super) fn handle(&mut self, kind: Scheduled) {
        match kind {
            Scheduled::CallTimeout { call } => self.call_timeout(call),
            Scheduled::CallRetry { call } => self.call_retry(call),
            Scheduled::ConsumerVisibility { station, request } => {
                self.expire_consumer_visibility(station, request)
            }
            Scheduled::ConsumerAckTimeout { station, request } => {
                let root = self.state[request as usize].root;
                if !self.state[root as usize].terminal
                    && self.state[request as usize].consumer_ack_pending
                {
                    if self.redeliver_consumer(station, request, true) {
                        return;
                    }
                    self.reject_request(
                        station,
                        request,
                        self.bucket_of(self.now.millis()),
                        RejectionReason::ConsumerAckTimeout,
                    );
                }
            }
            Scheduled::ConsumerRedelivery { broker, request } => {
                let root = self.state[request as usize].root;
                if self.state[root as usize].terminal {
                    return;
                }
                if self.unavailable(broker) {
                    let recovery = self.outage_windows[&broker]
                        .iter()
                        .filter(|&&(start, end)| {
                            start <= self.now.millis() && self.now.millis() < end
                        })
                        .map(|&(_, end)| end)
                        .max()
                        .unwrap();
                    self.schedule(recovery, Scheduled::ConsumerRedelivery { broker, request });
                    return;
                }
                self.emit(
                    broker,
                    request,
                    TraceKind::ConsumerRedeliveryReady,
                    None,
                    None,
                );
                self.route_to_successors(broker, request);
            }
            Scheduled::ConsumerAck { station, request } => {
                let root = self.state[request as usize].root;
                let detached = self.state[request as usize].consumer_detached;
                let orphaned = self.state[request as usize].consumer_orphaned;
                if !detached
                    && !orphaned
                    && (self.state[root as usize].terminal
                        || !self.state[request as usize].consumer_ack_pending)
                {
                    return;
                }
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
                if self.unavailable(broker) {
                    let recovery = self.outage_windows[&broker]
                        .iter()
                        .filter(|&&(start, end)| {
                            start <= self.now.millis() && self.now.millis() < end
                        })
                        .map(|&(_, end)| end)
                        .max()
                        .unwrap();
                    self.schedule(recovery, Scheduled::ConsumerAck { station, request });
                    return;
                }
                if orphaned {
                    self.broker_restarts.get_mut(&broker).unwrap().ignored_acks += 1;
                    self.emit(station, request, TraceKind::ConsumerAckIgnored, None, None);
                    self.state[request as usize].consumer_orphaned = false;
                    return;
                }
                if detached {
                    self.workload_accounting[index]
                        .consumer_visibility
                        .ignored_acks += 1;
                    self.emit(station, request, TraceKind::ConsumerAckIgnored, None, None);
                    self.state[request as usize].consumer_detached = false;
                    return;
                }
                if self.state[request as usize].consumer_lease_active {
                    self.state[request as usize].consumer_lease_active = false;
                    self.workload_accounting[index].consumer_visibility.active -= 1;
                    self.workload_accounting[index]
                        .consumer_visibility
                        .acknowledged += 1;
                }
                self.state[request as usize].consumer_ack_pending = false;
                self.workload_accounting[index].consumer_ack.pending -= 1;
                self.workload_accounting[index].consumer_ack.acknowledged += 1;
                self.emit(station, request, TraceKind::ConsumerAck, None, None);
                self.finish_journey(station, request, self.end_to_end_for(request));
            }
            Scheduled::RetryArrival { station, request } => {
                if self.state[self.state[request as usize].root as usize].terminal {
                    return;
                }
                let caller = self.state[request as usize].circuit_caller;
                let index = self.state[request as usize].workload.unwrap();
                if caller
                    .is_some_and(|caller| !self.circuit_allows(caller, station, request, index))
                {
                    let parent = self.state[request as usize].parent_request.unwrap();
                    self.reject_request(
                        station,
                        parent,
                        self.bucket_of(self.now.millis()),
                        RejectionReason::CircuitOpen,
                    );
                } else {
                    self.handle_arrival(station, request);
                }
            }
            Scheduled::Deadline { root } => self.expire_journey(root),
            Scheduled::QueueTimeout { station, request } => {
                if let Some(blocked) = self.blocked_admissions.get_mut(&station)
                    && let Some(position) = blocked.iter().position(|&id| id == request)
                {
                    blocked.remove(position);
                    self.reject_request(
                        station,
                        request,
                        self.bucket_of(self.now.millis()),
                        RejectionReason::QueueTimeout,
                    );
                    self.dispatch(station);
                    return;
                }
                if let Some(position) = self.waiting[station].iter().position(|&id| id == request) {
                    self.account_queue(station);
                    self.waiting[station].remove(position);
                    self.reject_request(
                        station,
                        request,
                        self.bucket_of(self.now.millis()),
                        RejectionReason::QueueTimeout,
                    );
                    self.dispatch(station);
                }
            }
            Scheduled::Replicate {
                source_request,
                primary,
                replica,
                version,
            } => {
                if self.unavailable(replica) {
                    let recovery = self.outage_windows[&replica]
                        .iter()
                        .filter(|&&(start, end)| {
                            start <= self.now.millis() && self.now.millis() < end
                        })
                        .map(|&(_, end)| end)
                        .max()
                        .unwrap();
                    self.schedule(
                        recovery,
                        Scheduled::Replicate {
                            source_request,
                            primary,
                            replica,
                            version,
                        },
                    );
                } else {
                    let key = self.storage_key(source_request);
                    let keyed = self
                        .keyed_replica_versions
                        .entry((replica, key))
                        .or_default();
                    *keyed = (*keyed).max(version);
                    let current = self.replica_versions.entry(replica).or_default();
                    *current = (*current).max(version);
                    *self.replica_applied.entry(replica).or_default() += 1;
                    self.resolve_write_copies(primary, self.storage_key(source_request));
                    self.dispatch(replica);
                    self.dispatch_read_quorums();
                }
            }
            Scheduled::ReadQueryArrival {
                station,
                request,
                packet,
            } => self.physical_query_arrival(station, request, packet),
            Scheduled::ReadReplyArrival {
                request,
                packet,
                success,
                version,
            } => self.physical_reply_arrival(request, packet, success, version),
            Scheduled::BrokerCrash { station, durable } => {
                let interrupted: Vec<_> = self
                    .state
                    .iter()
                    .enumerate()
                    .filter_map(|(request, state)| {
                        (state.station == Some(station)
                            && !state.visit_completed
                            && !self.state[state.root as usize].terminal
                            && self.state[state.root as usize].current_visit == request as u64)
                            .then_some(state.root)
                    })
                    .collect();
                let metrics = self.broker_restarts.get_mut(&station).unwrap();
                metrics.crashes += 1;
                let retained: Vec<_> = self
                    .retained_messages
                    .iter()
                    .filter_map(|(&root, message)| (message.broker == station).then_some(root))
                    .collect();
                if durable {
                    metrics.message_survivals += retained.len() as u64;
                } else {
                    metrics.message_losses += retained.len() as u64;
                }

                metrics.interrupted_visits += interrupted.len() as u64;
                for root in interrupted {
                    self.cancel_current_visit(root, RejectionReason::Unavailable);
                }
                if !durable {
                    for root in retained {
                        let request = self.state[root as usize].current_visit;
                        let state = &mut self.state[request as usize];
                        if state.arrived
                            && (!state.visit_completed || state.consumer_ack_pending)
                            && !state.consumer_detached
                        {
                            state.consumer_orphaned = true;
                        }
                        let current_station = state.station.unwrap_or(station);
                        self.reject_request(
                            current_station,
                            request,
                            self.bucket_of(self.now.millis()),
                            RejectionReason::BrokerMessageLost,
                        );
                    }
                }
            }
            Scheduled::BrokerRecovered { station } => {
                self.broker_restarts.get_mut(&station).unwrap().recoveries += 1;
                self.dispatch(station);
            }
            Scheduled::Recovery { station } => {
                self.dispatch(station);
                self.dispatch_read_quorums();
            }
            Scheduled::ScaleCheck { station } => self.scale_check(station),
            Scheduled::ScaleReady { station, target } => self.scale_ready(station, target),
            Scheduled::Arrival { station, request } => self.handle_arrival(station, request),
            Scheduled::ServiceEnd {
                station,
                request,
                server,
            } => self.handle_service_end(station, request, server),
        }
    }

    pub(super) fn expire_journey(&mut self, root: u64) {
        self.cancel_current_visit(root, RejectionReason::Deadline);
    }

    pub(super) fn cancel_current_visit(&mut self, root: u64, reason: RejectionReason) {
        if self.state[root as usize].terminal {
            return;
        }
        self.cancel_physical_read(root);
        if reason == RejectionReason::Deadline {
            for circuit in self.circuits.values_mut() {
                if let Some(token) = circuit.probe
                    && self.state[token as usize].root == root
                {
                    circuit.failure(
                        self.now.millis(),
                        token,
                        self.state[token as usize].circuit_epoch.unwrap(),
                    );
                }
            }
        }
        let request = self.state[root as usize].current_visit;
        let Some(station) = self.state[request as usize].station else {
            return;
        };
        if let Some(position) = self.waiting[station].iter().position(|&id| id == request) {
            self.account_queue(station);
            self.waiting[station].remove(position);
        }
        if let Some(blocked) = self.blocked_admissions.get_mut(&station) {
            blocked.retain(|&id| id != request);
        }
        if let Some((owner, server)) = self.state[request as usize].reservation.take()
            && let Some(start) = self.release_worker(owner, server, request)
        {
            self.account_busy(owner, start.millis(), self.now.millis());
            if let Some(slot) = self.state[request as usize].service_slot.as_mut() {
                slot.3 = self.now.millis();
            }
        }
        self.reject_request(station, request, self.bucket_of(self.now.millis()), reason);
        self.dispatch(station);
    }
}

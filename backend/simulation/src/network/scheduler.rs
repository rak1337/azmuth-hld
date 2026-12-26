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

    /// Processes exactly one event, returning the latest retained trace event.
    ///
    /// `None` means the run stopped, or that no event so far has left a trace: an autoscaler's check before
    /// the first arrival leaves none. Loop on [`Self::advance`] to run to the end.
    pub fn step(&mut self) -> Option<&TraceEvent> {
        if self.advance() {
            self.trace.back()
        } else {
            None
        }
    }

    /// Processes exactly one event, reporting whether one was processed.
    pub fn advance(&mut self) -> bool {
        if self.stop.is_some() {
            return false;
        }
        if self.cancelled {
            self.stop = Some(StopReason::Cancelled);
            return false;
        }
        if self.events_processed >= self.model.run.max_events {
            self.stop = Some(StopReason::EventBudgetExhausted);
            return false;
        }
        if self.state.len() > MAX_REQUEST_VISITS {
            self.stop = Some(StopReason::Bounded);
            return false;
        }
        let cutoff_ms = self.cutoff_ms();
        let Some(entry) = self.queue.first_entry() else {
            self.stop = Some(StopReason::Drained);
            return false;
        };
        let (time_ms, _sequence) = *entry.key();
        if time_ms > cutoff_ms {
            // The next event lies past the observation boundary; it is left scheduled, not processed.
            self.stop = Some(self.cutoff_stop());
            return false;
        }
        let kind = entry.remove();
        self.now = SimTime::from_millis(time_ms);
        self.events_processed = self.events_processed.saturating_add(1);
        self.handle(kind);
        true
    }

    /// Runs until a stop condition is reached and reports the result.
    pub fn run(&mut self) -> SimulationReport {
        while self.advance() {}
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
        // Taken even when nothing is retained, so it never leaks into a later event.
        let call = self.call_trace.take();
        if cap == 0 {
            self.trace_total = self.trace_total.saturating_add(1);
            self.trace_sequence = self.trace_sequence.saturating_add(1);
            self.trace_dropped = self.trace_dropped.saturating_add(1);
            return;
        }
        // The oldest retained event's slot is overwritten in place, reusing its allocations.
        let mut trace = std::mem::take(&mut self.trace);
        if trace.len() >= cap {
            trace.rotate_left(1);
            self.trace_dropped = self.trace_dropped.saturating_add(1);
        } else {
            trace.push_back(TraceEvent::blank());
        }
        let slot = trace.back_mut().expect("a slot was just made");
        self.fill_event(
            slot,
            EventSite {
                station,
                request,
                kind,
                depth,
                call,
            },
            station_latency_ms,
            end_to_end_latency_ms,
        );
        self.trace = trace;
        self.trace_total = self.trace_total.saturating_add(1);
        self.trace_sequence = self.trace_sequence.saturating_add(1);
    }

    /// Writes one trace event into `slot`, every field, keeping the slot's string buffers.
    fn fill_event(
        &self,
        slot: &mut TraceEvent,
        site: EventSite,
        station_latency_ms: Option<u64>,
        end_to_end_latency_ms: Option<u64>,
    ) {
        let EventSite {
            station,
            request,
            kind,
            depth,
            call,
        } = site;
        let state = &self.state[request as usize];
        let rejection_like = matches!(
            kind,
            TraceKind::Rejection
                | TraceKind::Retry
                | TraceKind::ConsumerDeliveryRejected
                | TraceKind::ConsumerLeaseExpired
                | TraceKind::ReadQueryRejected
        );
        let abandoned_end = kind == TraceKind::AbandonedEnd;
        let retry_like = matches!(kind, TraceKind::Retry | TraceKind::ConsumerRedelivery);
        let is_route = kind == TraceKind::Route;
        let is_database = self.model.stations[station].kind == "database";
        let storage_key = if is_database || state.write_ack.is_some() {
            self.storage_key(request)
        } else {
            None
        };
        let read_copies = self.read_copy_visibility(station, request);
        // Exhaustive on purpose: a new field fails to compile here until it is filled.
        let TraceEvent {
            abandoned,
            call_timeout_due_ms,
            call_attempt,
            abandoned_request,
            query_coordinator,
            query,
            visibility_deadline_ms,
            delivery_orphaned,
            delivery_expired,
            required_write_copies,
            visible_write_copies,
            write_version,
            storage_key: event_storage_key,
            circuit_probe,
            failover_from,
            retry_request,
            redelivery_broker,
            retry_due_ms,
            counts_as_station_rejection,
            required_replica_version,
            hop_limited,
            required_read_copies,
            visible_read_copies,
            sequence,
            time_ms,
            station: event_station,
            station_id,
            request: event_request,
            parent_request,
            workload_id,
            cache_outcome,
            route_to,
            arrival_due_ms,
            transmission_start_ms,
            transmission_end_ms,
            rejection_reason,
            kind: event_kind,
            queue_depth,
            busy_servers,
            station_latency_ms: event_station_latency_ms,
            end_to_end_latency_ms: event_end_to_end_latency_ms,
        } = slot;
        *abandoned = self.state[state.root as usize]
            .abandoned_by
            .is_some()
            .then_some(true);
        *call_timeout_due_ms = call.and_then(|call| call.due_ms);
        *call_attempt = call.map(|call| call.attempt);
        *abandoned_request = call.and_then(|call| call.abandoned);
        *query_coordinator = state.query_coordinator;
        query.clone_from(&self.query_trace);
        *visibility_deadline_ms = state.consumer_lease_deadline;
        *delivery_orphaned = state.consumer_orphaned.then_some(true);
        *delivery_expired = state
            .consumer_lease_deadline
            .map(|_| state.consumer_detached);
        *circuit_probe = (matches!(kind, TraceKind::Route | TraceKind::Arrival)
            && (state.recovery_probe
                || state
                    .circuit_token
                    .is_some_and(|token| self.state[token as usize].recovery_probe)))
        .then_some(true);
        *failover_from = state
            .failover_from
            .filter(|_| is_route)
            .map(|index| self.station_ids[index].clone());
        *redelivery_broker = state
            .workload
            .filter(|_| kind == TraceKind::ConsumerRedelivery)
            .and_then(|index| self.broker_ids[index].clone());
        let call_retry = call.and_then(|call| call.retry);
        *retry_request = if retry_like {
            state.retry_plan.map(|plan| plan.1)
        } else {
            call_retry.map(|(visit, _)| visit)
        };
        *retry_due_ms = if retry_like {
            state.retry_plan.map(|plan| plan.0)
        } else {
            call_retry.map(|(_, due)| due)
        };
        *counts_as_station_rejection = (rejection_like
            || (abandoned_end && state.rejection_reason.is_some()))
        .then_some(state.rejection_accounted);
        *required_write_copies = state.write_ack.map(|(_, _, required)| required);
        *write_version = state.write_ack.map(|(_, version, _)| version);
        *visible_write_copies = state
            .write_ack
            .map(|(primary, version, _)| self.visible_write_copies(primary, &storage_key, version));
        trace::set_id(
            event_storage_key,
            storage_key.as_deref().filter(|_| is_database),
        );
        *required_read_copies = read_copies.map(|(required, _)| required);
        *visible_read_copies = read_copies.map(|(_, visible)| visible);
        *hop_limited = (kind == TraceKind::JourneyEnd).then_some(state.end_on_arrival);
        *required_replica_version = state.freshness_target;
        *sequence = self.trace_sequence;
        *time_ms = self.now.millis();
        *event_station = station;
        station_id.clone_from(&self.station_ids[station]);
        *event_request = request;
        *parent_request = state.parent_request;
        *workload_id = state.workload.map(|index| self.workload_ids[index].clone());
        *cache_outcome = state.cache_outcome;
        *route_to = if is_route {
            state.route_plan.map(|(to, _)| self.station_ids[to].clone())
        } else {
            call.map(|call| self.station_ids[call.target].clone())
        };
        *arrival_due_ms = state.route_plan.filter(|_| is_route).map(|(_, due)| due);
        *transmission_start_ms = state
            .transmission
            .filter(|_| is_route)
            .map(|(start, _)| start);
        *transmission_end_ms = state.transmission.filter(|_| is_route).map(|(_, end)| end);
        *rejection_reason = state
            .rejection_reason
            .filter(|_| rejection_like || abandoned_end);
        *event_kind = kind;
        *queue_depth = depth;
        *busy_servers = self.busy_servers[station];
        *event_station_latency_ms = station_latency_ms;
        *event_end_to_end_latency_ms = end_to_end_latency_ms;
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
                if let Some(position) = self.waiting_position(station, request) {
                    self.account_queue(station);
                    self.remove_waiting(station, position);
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
        if let Some(position) = self.waiting_position(station, request) {
            self.account_queue(station);
            self.remove_waiting(station, position);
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

/// Where and what one trace event records, as [`NetworkEngine::emit`] hands it to the slot filler.
#[derive(Debug, Clone, Copy)]
struct EventSite {
    station: usize,
    request: u64,
    kind: TraceKind,
    depth: u64,
    call: Option<CallTrace>,
}

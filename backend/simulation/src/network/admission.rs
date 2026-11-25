//! Arrival at a station: admission, rejection and the pass-through stations.

use super::*;

impl NetworkEngine {
    pub(super) fn handle_arrival(&mut self, station: usize, request: u64) {
        self.state[request as usize].arrived = true;
        let root = self.state[request as usize].root;
        if self.state[root as usize].terminal && !self.query_detached(request) {
            return;
        }
        if self.state[request as usize].query_coordinator.is_none() {
            self.state[root as usize].current_visit = request;
        }
        self.state[request as usize].station = Some(station);
        // The response of abandoned work reaching the caller that gave up on it is discarded there.
        if self.state[root as usize].abandoned_by == Some(station) {
            self.close_abandoned(station, request);
            return;
        }
        self.answer_calls(root, station);
        if let Some(index) = self.state[request as usize].workload
            && self.state[root as usize].async_accepted
            && self.state[request as usize].hops as usize + 1
                == self.model.run.workloads[index].path.len()
            && let Some(lease) = self.model.run.workloads[index].consumer_visibility_ms
        {
            let deadline = self.now.millis().saturating_add(lease);
            self.state[request as usize].consumer_lease_active = true;
            self.state[request as usize].consumer_lease_deadline = Some(deadline);
            self.workload_accounting[index].consumer_visibility.active += 1;
            self.schedule(deadline, Scheduled::ConsumerVisibility { station, request });
            self.emit(station, request, TraceKind::ConsumerLeaseStart, None, None);
        }

        if self.state[request as usize].origin_ingress
            && let Some(deadline) = self.state[request as usize]
                .workload
                .and_then(|index| self.model.run.workloads[index].deadline_ms)
        {
            self.schedule(
                self.now.millis().saturating_add(deadline),
                Scheduled::Deadline { root },
            );
        }
        if self.state[request as usize].workload.is_some_and(|index| {
            self.model.run.workloads[index].operation == crate::RequestOperation::Read
                && (self.model.run.workloads[index].read_consistency
                    == crate::ReadConsistency::PrimaryAtArrival
                    || self.model.run.workloads[index].read_quorum_copies.is_some())
        }) && let Some(primary) = self.read_group(station)
        {
            self.state[request as usize].freshness_target = Some(
                *self
                    .keyed_versions
                    .get(&(primary, self.storage_key(request)))
                    .unwrap_or(&0),
            );
        }
        self.arrivals[station] = self.arrivals[station].saturating_add(1);
        if self.state[root as usize].abandoned_by.is_some() {
            self.station_abandoned_arrivals[station] += 1;
        }
        let index = self.bucket_of(self.now.millis());
        if let Some(bucket) = self
            .bucket_arrivals
            .get_mut(station)
            .and_then(|buckets| buckets.get_mut(index))
        {
            *bucket = bucket.saturating_add(1);
        }
        let state = self.state.get(request as usize).copied();
        if state.is_some_and(|state| state.origin_ingress) {
            // Only the ingress stream that created the request counts it; a routed request arriving
            // downstream is a station arrival, not a new ingress arrival.
            self.ingress_arrivals = self.ingress_arrivals.saturating_add(1);
            if let Some(index) = state.and_then(|state| state.workload) {
                self.workload_accounting[index].arrivals += 1;
            }
        }
        self.emit(station, request, TraceKind::Arrival, None, None);

        // A journey ended at the declared hop bound arrives only to be closed out, so conservation
        // still counts the arrival it is closing.
        if state.is_some_and(|state| state.end_on_arrival) {
            self.hop_limited_visits[station] += 1;
            if self.state[root as usize].abandoned_by.is_none() {
                self.truncated_journeys = self.truncated_journeys.saturating_add(1);
            }
            let end_to_end = self.end_to_end_for(request);
            self.finish_journey(station, request, end_to_end);
            return;
        }

        // An explicit response visit resumes an already admitted caller, rather than
        // competing with unrelated queued requests for its own retained worker.
        let returning = state.and_then(|state| state.workload).is_some_and(|index| {
            self.state[request as usize].hops as usize + 1
                == self.model.run.workloads[index].path.len()
        });
        if returning && let Some(server) = self.resume_caller(root, station) {
            self.reserve_start(station, request, server);
            return;
        }

        if self.unavailable(station) {
            self.reject_request(station, request, index, RejectionReason::Unavailable);
            return;
        }

        // An `external` station is a pass-through demand source: no queue, no server, no service time.
        if self.model.stations[station].is_pass_through() {
            self.release_admission(request);
            self.pass_through_cross(station, request);
            return;
        }

        // A request that can take a free worker never joins the waiting line.
        self.dispatch(station);
        if let Some(server) = self.free_server_for(station, request) {
            self.reserve_start(station, request, server);
            self.release_admission(request);
            return;
        }

        let full = match self.model.run.queue_capacity {
            Some(capacity) => (self.waiting[station].len() as u32) >= capacity,
            None => false,
        };
        if full
            && self.state[request as usize].workload.is_some_and(|index| {
                let workload = &self.model.run.workloads[index];
                workload
                    .path
                    .get(self.state[request as usize].hops as usize)
                    .is_some_and(|target| workload.backpressure.contains(target))
            })
        {
            self.blocked_admissions
                .entry(station)
                .or_default()
                .push_back(request);
            if let Some(timeout) = state
                .and_then(|state| state.workload)
                .and_then(|index| self.model.run.workloads[index].queue_timeout_ms)
            {
                self.schedule(
                    self.now.millis().saturating_add(timeout),
                    Scheduled::QueueTimeout { station, request },
                );
            }
            self.emit(station, request, TraceKind::AdmissionWait, None, None);
            return;
        }
        if full {
            self.reject_request(station, request, index, RejectionReason::QueueFull);
            return;
        }
        self.account_queue(station);
        self.waiting[station].push_back(request);
        if let Some(timeout) = state
            .and_then(|state| state.workload)
            .and_then(|index| self.model.run.workloads[index].queue_timeout_ms)
        {
            self.schedule(
                self.now.millis().saturating_add(timeout),
                Scheduled::QueueTimeout { station, request },
            );
        }
        self.emit(station, request, TraceKind::Enqueue, None, None);
        self.release_admission(request);
        self.dispatch(station);
    }

    pub(super) fn unavailable(&self, station: usize) -> bool {
        self.outage_windows.get(&station).is_some_and(|windows| {
            windows
                .iter()
                .any(|&(start, end)| self.now.millis() >= start && self.now.millis() < end)
        })
    }

    pub(super) fn reject_request(
        &mut self,
        station: usize,
        request: u64,
        bucket: usize,
        reason: RejectionReason,
    ) {
        if self.state[request as usize].query_coordinator.is_some() {
            self.reject_physical_query(station, request, bucket, reason);
            return;
        }
        let root = self.state[request as usize].root;
        if self.state[root as usize].terminal {
            if self.state[request as usize].consumer_orphaned
                && !self.state[request as usize].visit_completed
                && reason == RejectionReason::QueueTimeout
            {
                self.state[request as usize].visit_completed = true;
                self.state[request as usize].rejection_accounted = true;
                self.state[request as usize].rejection_reason = Some(reason);
                self.rejections[station] += 1;
                self.station_rejection_counts[station].record(reason);
                self.bucket_rejections[station][bucket] += 1;
                self.emit(
                    station,
                    request,
                    TraceKind::ConsumerDeliveryRejected,
                    None,
                    None,
                );
                self.state[request as usize].consumer_orphaned = false;
            }
            return;
        }
        if matches!(
            reason,
            RejectionReason::QueueFull
                | RejectionReason::QueueTimeout
                | RejectionReason::Unavailable
        ) {
            self.circuit_result(station, request, false);
        }
        let station_rejection = !self.state[request as usize].visit_completed
            && !matches!(
                reason,
                RejectionReason::ConsumerVisibilityTimeout
                    | RejectionReason::BrokerMessageLost
                    | RejectionReason::ReadQuorumUnavailable
            );
        self.state[request as usize].rejection_accounted = station_rejection;
        self.state[request as usize].rejection_reason = Some(reason);
        if station_rejection {
            self.rejections[station] += 1;
            self.station_rejection_counts[station].record(reason);
            if let Some(slot) = self.bucket_rejections[station].get_mut(bucket) {
                *slot += 1;
            }
        }
        // Abandoned work has no caller left to retry or fail; it simply stops.
        if self.state[root as usize].abandoned_by.is_some() {
            self.close_abandoned(station, request);
            return;
        }
        let workload = self.state[request as usize].workload;
        if self.state[request as usize].consumer_lease_active
            && !matches!(
                reason,
                RejectionReason::Deadline
                    | RejectionReason::ConsumerVisibilityTimeout
                    | RejectionReason::BrokerMessageLost
            )
        {
            self.state[request as usize].visit_completed = true;
            self.emit(
                station,
                request,
                TraceKind::ConsumerDeliveryRejected,
                None,
                None,
            );
            return;
        }
        let retry = workload
            .and_then(|index| self.model.run.workloads[index].retry.as_ref())
            .filter(|policy| {
                matches!(
                    reason,
                    RejectionReason::QueueFull
                        | RejectionReason::QueueTimeout
                        | RejectionReason::Unavailable
                ) && self.state[root as usize].retries < policy.max_retries
            })
            .cloned();
        if let Some(policy) = retry {
            let due = self.now.millis().saturating_add(policy.backoff_ms);
            if due > MAX_SCHEDULABLE_MS {
                self.stop = Some(StopReason::Bounded);
                return;
            }
            self.state[root as usize].retries += 1;
            let state = self.state[request as usize];
            let next = self.create_request(
                state.created_ms,
                state.hops,
                state.end_on_arrival,
                false,
                Some(request),
            );
            self.state[next as usize].workload = workload;
            self.state[next as usize].circuit_caller = state.circuit_caller;
            self.state[next as usize].circuit_token = Some(next);
            self.state[request as usize].visit_completed = true;
            self.state[request as usize].retry_plan = Some((due, next));
            self.workload_accounting[workload.unwrap()].retries_scheduled += 1;
            self.station_retries_scheduled[station] += 1;
            self.schedule(
                due,
                Scheduled::RetryArrival {
                    station,
                    request: next,
                },
            );
            self.emit(station, request, TraceKind::Retry, None, None);
            return;
        }
        if self.state[request as usize].consumer_ack_pending {
            self.state[request as usize].consumer_ack_pending = false;
            let index = self.state[request as usize].workload.unwrap();
            self.workload_accounting[index].consumer_ack.pending -= 1;
            if reason == RejectionReason::ConsumerAckTimeout {
                self.workload_accounting[index].consumer_ack.timed_out += 1;
            } else if reason == RejectionReason::BrokerMessageLost {
                self.workload_accounting[index].consumer_ack.lost += 1;
            } else {
                self.workload_accounting[index].consumer_ack.expired += 1;
            }
        }
        if self.state[request as usize].consumer_lease_active {
            self.state[request as usize].consumer_lease_active = false;
            let index = workload.unwrap();
            self.workload_accounting[index].consumer_visibility.active -= 1;
            self.workload_accounting[index]
                .consumer_visibility
                .cancelled += 1;
        }
        self.cancel_write_ack(request, reason);
        self.state[root as usize].terminal = true;
        self.drop_calls(root);
        self.retained_messages.remove(&root);
        for cache in self.pending_write_backs.remove(&root).unwrap_or_default() {
            self.cache_contents
                .get_mut(&cache)
                .unwrap()
                .finish_write_back(false);
        }
        for fill in self.pending_cache_fills.remove(&root).unwrap_or_default() {
            let cache = self.cache_contents.get_mut(&fill.station).unwrap();
            if fill.write {
                cache.abandon_write();
            } else {
                cache.abandon();
            }
        }
        self.rejected += 1;
        if let Some(index) = workload {
            self.workload_accounting[index].rejected += 1;
            if self.state[root as usize].async_accepted {
                self.workload_accounting[index].async_rejected += 1;
            }
            self.workload_accounting[index]
                .rejection_counts
                .record(reason);
        }
        self.emit(station, request, TraceKind::Rejection, None, None);
        self.release_callers(root);
    }

    /// Crosses one request over a pass-through station.
    ///
    /// A pass-through station owns no server and never queues, so the crossing occupies no server
    /// time and is recorded as an immediate zero-latency completion: an arrival, a completion that
    /// carries the end-to-end latency, and then a route or a journey end. It emits no enqueue and no
    /// service start, because neither a waiting line nor a server ever exists there.
    pub(super) fn pass_through_cross(&mut self, station: usize, request: u64) {
        self.state[request as usize].visit_completed = true;
        let index = self.bucket_of(self.now.millis());
        self.completions[station] = self.completions[station].saturating_add(1);
        self.latency_samples[station].push(0);
        if let Some(bucket) = self
            .bucket_completions
            .get_mut(station)
            .and_then(|buckets| buckets.get_mut(index))
        {
            *bucket = bucket.saturating_add(1);
        }
        let end_to_end = self.end_to_end_for(request);
        self.emit(
            station,
            request,
            TraceKind::ServiceEnd,
            Some(0),
            Some(end_to_end),
        );
        self.complete_and_route(station, request, end_to_end);
    }
}

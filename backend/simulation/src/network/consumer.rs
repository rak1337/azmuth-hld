//! Consumer visibility timeouts and broker redelivery.

use super::*;

impl NetworkEngine {
    pub(super) fn expire_consumer_visibility(&mut self, station: usize, request: u64) {
        let root = self.state[request as usize].root;
        if self.state[root as usize].terminal || !self.state[request as usize].consumer_lease_active
        {
            return;
        }
        let index = self.state[request as usize].workload.unwrap();
        self.state[request as usize].consumer_lease_active = false;
        self.state[request as usize].consumer_detached = true;
        self.state[request as usize].rejection_accounted = false;
        self.workload_accounting[index].consumer_visibility.active -= 1;
        self.workload_accounting[index].consumer_visibility.expired += 1;
        if self.state[request as usize].consumer_ack_pending {
            self.state[request as usize].consumer_ack_pending = false;
            self.workload_accounting[index].consumer_ack.pending -= 1;
            self.workload_accounting[index]
                .consumer_visibility
                .ack_waits_expired += 1;
        }
        if self.state[request as usize].reservation.is_some() {
            self.workload_accounting[index]
                .consumer_visibility
                .running_expired += 1;
        }
        if let Some(position) = self.waiting[station].iter().position(|&id| id == request) {
            self.account_queue(station);
            self.waiting[station].remove(position);
            self.state[request as usize].visit_completed = true;
            self.state[request as usize].rejection_accounted = true;
            self.state[request as usize].rejection_reason =
                Some(RejectionReason::ConsumerVisibilityTimeout);
            self.rejections[station] += 1;
            self.station_rejection_counts[station]
                .record(RejectionReason::ConsumerVisibilityTimeout);
            let bucket = self.bucket_of(self.now.millis());
            self.bucket_rejections[station][bucket] += 1;
            self.workload_accounting[index]
                .consumer_visibility
                .queued_expired += 1;
        }
        self.emit(
            station,
            request,
            TraceKind::ConsumerLeaseExpired,
            None,
            None,
        );
        if !self.redeliver_consumer(station, request, false) {
            self.reject_request(
                station,
                request,
                self.bucket_of(self.now.millis()),
                RejectionReason::ConsumerVisibilityTimeout,
            );
        }
        self.dispatch(station);
    }

    pub(super) fn redeliver_consumer(
        &mut self,
        station: usize,
        request: u64,
        ack_timeout: bool,
    ) -> bool {
        let index = self.state[request as usize].workload.unwrap();
        let Some(policy) = self.model.run.workloads[index].consumer_redelivery.clone() else {
            return false;
        };
        let root = self.state[request as usize].root;
        if self.state[root as usize].consumer_redeliveries >= policy.max_redeliveries {
            return false;
        }
        let due = self.now.millis().saturating_add(policy.backoff_ms);
        if due > MAX_SCHEDULABLE_MS {
            self.stop = Some(StopReason::Bounded);
            return true;
        }
        let Some(message) = self.retained_messages.get(&root).cloned() else {
            return false;
        };
        debug_assert_eq!(message.workload, index);
        let broker = message.broker;
        if ack_timeout {
            self.state[request as usize].consumer_ack_pending = false;
            self.workload_accounting[index].consumer_ack.pending -= 1;
            self.workload_accounting[index].consumer_ack.timed_out += 1;
        }
        self.workload_accounting[index].consumer_ack.redeliveries += 1;
        self.state[root as usize].consumer_redeliveries += 1;
        let next = self.create_request(
            message.created_ms,
            message.broker_hop,
            false,
            false,
            Some(request),
        );
        self.state[next as usize].workload = Some(index);
        self.state[next as usize].station = Some(broker);
        // This is retained broker state, not another publish or queue service visit.
        self.state[next as usize].visit_completed = true;
        self.state[root as usize].current_visit = next;
        self.state[request as usize].retry_plan = Some((due, next));
        self.emit(station, request, TraceKind::ConsumerRedelivery, None, None);
        self.schedule(
            due,
            Scheduled::ConsumerRedelivery {
                broker,
                request: next,
            },
        );
        true
    }
}

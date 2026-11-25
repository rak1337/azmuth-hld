//! Write acknowledgements that wait for replica copies.

use super::*;

impl NetworkEngine {
    pub(super) fn visible_write_copies(
        &self,
        primary: usize,
        key: &Option<String>,
        version: u64,
    ) -> u32 {
        1 + self
            .replication
            .range((primary, 0)..=(primary, usize::MAX))
            .filter(|((_, replica), _)| {
                self.keyed_replica_versions
                    .get(&(*replica, key.clone()))
                    .copied()
                    .unwrap_or(0)
                    >= version
            })
            .count() as u32
    }

    pub(super) fn wait_for_write_copies(&mut self, station: usize, request: u64) -> bool {
        let Some((primary, version, required)) = self.state[request as usize].write_ack else {
            return false;
        };
        if primary != station {
            return false;
        }
        let workload = self.state[request as usize].workload.unwrap();
        let key = self.storage_key(request);
        if self.visible_write_copies(primary, &key, version) >= required {
            self.workload_accounting[workload].write_acks_satisfied += 1;
            self.emit(station, request, TraceKind::WriteAck, None, None);
            return false;
        }
        self.pending_write_acks
            .entry((primary, key, required))
            .or_default()
            .insert((version, request));
        self.workload_accounting[workload].write_acks_pending += 1;
        self.emit(station, request, TraceKind::WriteAckWait, None, None);
        true
    }

    pub(super) fn resolve_write_copies(&mut self, primary: usize, key: Option<String>) {
        let groups: Vec<_> = self
            .pending_write_acks
            .range((primary, key.clone(), 0)..=(primary, key.clone(), u32::MAX))
            .map(|(group, _)| group.clone())
            .collect();
        if groups.is_empty() {
            return;
        }
        let mut copies: Vec<_> = self
            .replication
            .range((primary, 0)..=(primary, usize::MAX))
            .map(|((_, replica), _)| {
                self.keyed_replica_versions
                    .get(&(*replica, key.clone()))
                    .copied()
                    .unwrap_or(0)
            })
            .collect();
        copies.sort_unstable_by(|left, right| right.cmp(left));
        for group in groups {
            let visible_through = copies
                .get(group.2.saturating_sub(2) as usize)
                .copied()
                .unwrap_or(0);
            while let Some(&(version, request)) = self
                .pending_write_acks
                .get(&group)
                .and_then(|pending| pending.first())
            {
                if version > visible_through {
                    break;
                }
                self.pending_write_acks.get_mut(&group).unwrap().pop_first();
                let workload = self.state[request as usize].workload.unwrap();
                self.workload_accounting[workload].write_acks_pending -= 1;
                self.workload_accounting[workload].write_acks_satisfied += 1;
                self.emit(primary, request, TraceKind::WriteAck, None, None);
                let end_to_end = self.end_to_end_for(request);
                self.complete_and_route(primary, request, end_to_end);
            }
            if self
                .pending_write_acks
                .get(&group)
                .is_some_and(|pending| pending.is_empty())
            {
                self.pending_write_acks.remove(&group);
            }
        }
    }

    pub(super) fn cancel_write_ack(&mut self, request: u64, reason: RejectionReason) {
        if let Some((primary, version, required)) = self.state[request as usize].write_ack {
            let group = (primary, self.storage_key(request), required);
            if self
                .pending_write_acks
                .get_mut(&group)
                .is_some_and(|pending| pending.remove(&(version, request)))
            {
                let workload = self.state[request as usize].workload.unwrap();
                self.workload_accounting[workload].write_acks_pending -= 1;
                if reason == RejectionReason::Deadline {
                    self.workload_accounting[workload].write_acks_expired += 1;
                } else {
                    self.workload_accounting[workload].write_acks_cancelled += 1;
                }
            }
            if self
                .pending_write_acks
                .get(&group)
                .is_some_and(|pending| pending.is_empty())
            {
                self.pending_write_acks.remove(&group);
            }
        }
    }
}

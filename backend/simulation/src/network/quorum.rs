//! Parallel query protocol. Branch visits consume ordinary workers; replies consume real wire time.
use super::*;

/// Observed physical query protocol counters, independent of retained trace coverage.
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, JsonSchema)]
pub struct PhysicalReadMetrics {
    /// Logical fan-out groups actually started.
    pub started: u64,
    /// Groups satisfied by actual successful replies.
    pub satisfied: u64,
    /// Groups whose reply threshold became impossible.
    pub unavailable: u64,
    /// Groups cancelled by their original workflow deadline.
    pub deadline: u64,
    /// Logical groups still awaiting a result.
    pub pending: u64,
    /// Query packets actually sent, not new ingress journeys.
    pub queries_sent: u64,
    /// Queries still awaiting replies, excluding explicit deadline cancellations.
    pub queries_pending: u64,
    /// Queries cancelled by workflow expiration before a reply was sent.
    pub queries_cancelled: u64,
    /// Reply packets actually received, including late and negative replies.
    pub replies_received: u64,
    /// Received rejection replies.
    pub negative_replies: u64,
    /// Replies received after the logical journey ended.
    pub late_replies: u64,
    /// Successful results older than their primary version captured at fan-out start.
    pub stale_at_start: u64,
}
/// Protocol evidence accompanying query/response trace events.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, JsonSchema)]
pub struct QueryTrace {
    /// Physical branch identity, absent for group-level events.
    pub branch: Option<u64>,
    /// Other endpoint of a packet or reply, absent for group-level events.
    pub peer: Option<String>,
    /// Scheduled serialization start, absent without a packet.
    pub transmission_start_ms: Option<u64>,
    /// Scheduled serialization end, absent without a packet.
    pub transmission_end_ms: Option<u64>,
    /// Scheduled packet arrival, distinct from a reported receipt.
    pub arrival_due_ms: Option<u64>,
    /// Required successful replies.
    pub required_replies: u32,
    /// Successful replies observed at this event.
    pub successful_replies: u32,
    /// Whether this reply or group succeeded.
    pub success: Option<bool>,
    /// Actual sampled or selected logical register version; not a stored value.
    pub version: Option<u64>,
}
#[derive(Debug, Clone)]
pub(super) struct ReadGroup {
    pub coordinator: u64,
    pub caller: usize,
    pub required: u32,
    pub total: u32,
    pub received: u32,
    pub successes: u32,
    pub maximum: u64,
    pub baseline: u64,
    pub finished: Option<bool>,
    pub cancelled: bool,
}
#[derive(Debug, Clone)]
pub(super) struct QueryPacket {
    pub from: usize,
    pub to: usize,
    pub bytes: u64,
    pub timing: crate::wire::WireTiming,
    pub delivered: bool,
}
impl NetworkEngine {
    pub(super) fn query_detached(&self, request: u64) -> bool {
        self.state[request as usize].query_coordinator.is_some()
            && self
                .query_groups
                .get(&self.state[request as usize].root)
                .is_some_and(|group| group.finished.is_some() && !group.cancelled)
    }
    fn query_observation(
        &self,
        root: u64,
        branch: Option<u64>,
        peer: Option<usize>,
        packet: Option<usize>,
        success: Option<bool>,
        version: Option<u64>,
    ) -> QueryTrace {
        let group = &self.query_groups[&root];
        let timing = packet.map(|id| self.query_packets[id].timing);
        QueryTrace {
            branch,
            peer: peer.map(|station| self.model.stations[station].id.clone()),
            transmission_start_ms: timing.map(|timing| timing.start_ms),
            transmission_end_ms: timing.map(|timing| timing.end_ms),
            arrival_due_ms: timing.map(|timing| timing.arrival_ms),
            required_replies: group.required,
            successful_replies: group.successes,
            success,
            version,
        }
    }
    fn query_emit(
        &mut self,
        station: usize,
        request: u64,
        kind: TraceKind,
        observation: QueryTrace,
    ) {
        self.query_trace = Some(observation);
        self.emit(station, request, kind, None, None);
        self.query_trace = None;
    }
    fn query_packet(&mut self, from: usize, to: usize, bytes: u64) -> Option<usize> {
        let spec = self.link_specs.get(&(from, to));
        let timing = self.wire_clock.reserve(
            from,
            to,
            self.now.millis(),
            bytes,
            crate::wire::WireSpec {
                propagation_ms: spec.map_or(0, |spec| {
                    spec.latency_ms.saturating_add(spec.cross_region_ms)
                }),
                bandwidth_bytes_per_sec: spec.and_then(|spec| spec.bandwidth_bytes_per_sec),
            },
            MAX_SCHEDULABLE_MS,
        );
        let Some(timing) = timing else {
            self.stop = Some(StopReason::Bounded);
            return None;
        };
        let id = self.query_packets.len();
        self.query_packets.push(QueryPacket {
            from,
            to,
            bytes,
            timing,
            delivered: false,
        });
        Some(id)
    }
    pub(super) fn begin_physical_read(&mut self, caller: usize, request: u64) -> bool {
        let Some(index) = self.state[request as usize].workload else {
            return false;
        };
        let workload = &self.model.run.workloads[index];
        let Some(policy) = workload.physical_read_quorum.clone() else {
            return false;
        };
        if self.state[request as usize].hops as usize + 2 != workload.path.len() {
            return false;
        }
        let root = self.state[request as usize].root;
        let main = self.model.index_of(workload.path.last().unwrap()).unwrap();
        let primary = self.read_group(main).unwrap_or(main);
        let baseline = *self
            .keyed_versions
            .get(&(primary, self.storage_key(request)))
            .unwrap_or(&0);
        self.query_groups.insert(
            root,
            ReadGroup {
                coordinator: request,
                caller,
                required: policy.required_replies,
                total: policy.targets.len() as u32,
                received: 0,
                successes: 0,
                maximum: 0,
                baseline,
                finished: None,
                cancelled: false,
            },
        );
        let totals = &mut self.workload_accounting[index].physical_reads;
        totals.started += 1;
        totals.pending += 1;
        let observation = self.query_observation(root, None, None, None, None, Some(baseline));
        self.query_emit(caller, request, TraceKind::ReadQuorumStart, observation);
        for target in policy.targets {
            let target = self.model.index_of(&target).unwrap();
            let payload = self.model.run.workloads[index]
                .link_delays
                .iter()
                .find(|link| {
                    link.from == self.model.stations[caller].id
                        && link.to == self.model.stations[target].id
                })
                .map_or(0, |link| link.payload_bytes);
            let Some(packet) = self.query_packet(caller, target, payload) else {
                break;
            };
            let child = self.create_request(
                self.state[request as usize].created_ms,
                self.state[request as usize].hops + 1,
                false,
                false,
                Some(request),
            );
            self.state[child as usize].workload = Some(index);
            self.state[child as usize].query_coordinator = Some(request);
            let totals = &mut self.workload_accounting[index].physical_reads;
            totals.queries_sent += 1;
            totals.queries_pending += 1;
            let observation =
                self.query_observation(root, Some(child), Some(target), Some(packet), None, None);
            self.query_emit(caller, request, TraceKind::ReadQuerySend, observation);
            self.schedule(
                self.query_packets[packet].timing.arrival_ms,
                Scheduled::ReadQueryArrival {
                    station: target,
                    request: child,
                    packet,
                },
            );
        }
        true
    }
    pub(super) fn physical_query_arrival(&mut self, station: usize, request: u64, packet: usize) {
        self.query_packets[packet].delivered = true;
        let root = self.state[request as usize].root;
        let caller = self.query_groups[&root].caller;
        let observation =
            self.query_observation(root, Some(request), Some(caller), Some(packet), None, None);
        self.query_emit(station, request, TraceKind::ReadQueryReceived, observation);
        if !self.state[request as usize].query_cancelled {
            self.handle_arrival(station, request);
        }
    }
    pub(super) fn physical_query_reply(&mut self, station: usize, request: u64, success: bool) {
        if self.state[request as usize].query_reply_sent
            || self.state[request as usize].query_cancelled
        {
            return;
        }
        let root = self.state[request as usize].root;
        let index = self.state[request as usize].workload.unwrap();
        let caller = self.query_groups[&root].caller;
        let bytes = self.model.run.workloads[index]
            .physical_read_quorum
            .as_ref()
            .unwrap()
            .response_payload_bytes;
        let version = success.then(|| {
            let primary = self.read_group(station).unwrap_or(station);
            let key = self.storage_key(request);
            if primary == station {
                *self.keyed_versions.get(&(station, key)).unwrap_or(&0)
            } else {
                *self
                    .keyed_replica_versions
                    .get(&(station, key))
                    .unwrap_or(&0)
            }
        });
        let Some(packet) = self.query_packet(station, caller, bytes) else {
            return;
        };
        self.state[request as usize].query_reply_sent = true;
        let observation = self.query_observation(
            root,
            Some(request),
            Some(caller),
            Some(packet),
            Some(success),
            version,
        );
        self.query_emit(station, request, TraceKind::ReadReplySend, observation);
        self.schedule(
            self.query_packets[packet].timing.arrival_ms,
            Scheduled::ReadReplyArrival {
                request,
                packet,
                success,
                version,
            },
        );
    }
    pub(super) fn reject_physical_query(
        &mut self,
        station: usize,
        request: u64,
        bucket: usize,
        reason: RejectionReason,
    ) {
        if self.state[request as usize].query_reply_sent
            || self.state[request as usize].query_cancelled
        {
            return;
        }
        let rejected = !self.state[request as usize].visit_completed;
        self.state[request as usize].rejection_accounted = rejected;
        self.state[request as usize].rejection_reason = Some(reason);
        if rejected {
            self.rejections[station] += 1;
            self.station_rejection_counts[station].record(reason);
            self.bucket_rejections[station][bucket] += 1;
        }
        self.state[request as usize].visit_completed = true;
        self.emit(station, request, TraceKind::ReadQueryRejected, None, None);
        self.physical_query_reply(station, request, false);
    }
    pub(super) fn physical_reply_arrival(
        &mut self,
        request: u64,
        packet: usize,
        success: bool,
        version: Option<u64>,
    ) {
        self.query_packets[packet].delivered = true;
        let root = self.state[request as usize].root;
        let index = self.state[request as usize].workload.unwrap();
        let terminal = self.state[root as usize].terminal;
        let totals = &mut self.workload_accounting[index].physical_reads;
        totals.replies_received += 1;
        totals.queries_pending -= 1;
        if !success {
            totals.negative_replies += 1;
        }
        if terminal {
            totals.late_replies += 1;
        }
        let group = self.query_groups.get_mut(&root).unwrap();
        group.received += 1;
        if success {
            group.successes += 1;
            if !terminal {
                group.maximum = group.maximum.max(version.unwrap());
            }
        }
        let (caller, coordinator) = (group.caller, group.coordinator);
        let peer = self.state[request as usize].station;
        let observation = self.query_observation(
            root,
            Some(request),
            peer,
            Some(packet),
            Some(success),
            version,
        );
        self.query_emit(
            caller,
            coordinator,
            TraceKind::ReadReplyReceived,
            observation,
        );
        if terminal {
            return;
        }
        let group = &self.query_groups[&root];
        let outcome = if group.successes >= group.required {
            Some(true)
        } else if group.successes + group.total - group.received < group.required {
            Some(false)
        } else {
            None
        };
        if let Some(success) = outcome {
            let group = self.query_groups.get_mut(&root).unwrap();
            group.finished = Some(success);
            let (selected, stale) = (group.maximum, group.maximum < group.baseline);
            let totals = &mut self.workload_accounting[index].physical_reads;
            totals.pending -= 1;
            if success {
                totals.satisfied += 1;
                totals.stale_at_start += u64::from(stale);
            } else {
                totals.unavailable += 1;
            }
            let observation =
                self.query_observation(root, None, None, None, Some(success), Some(selected));
            self.query_emit(
                caller,
                coordinator,
                TraceKind::ReadQuorumComplete,
                observation,
            );
            if success {
                self.finish_journey(caller, coordinator, self.end_to_end_for(coordinator));
            } else {
                self.reject_request(
                    caller,
                    coordinator,
                    self.bucket_of(self.now.millis()),
                    RejectionReason::ReadQuorumUnavailable,
                );
            }
        }
    }
    pub(super) fn cancel_physical_read(&mut self, root: u64) {
        let Some(group) = self.query_groups.get_mut(&root) else {
            return;
        };
        if group.finished.is_some() || group.cancelled {
            return;
        }
        group.cancelled = true;
        let index = self.state[group.coordinator as usize].workload.unwrap();
        let totals = &mut self.workload_accounting[index].physical_reads;
        totals.pending -= 1;
        totals.deadline += 1;
        let branches: Vec<_> = self
            .state
            .iter()
            .enumerate()
            .filter_map(|(id, state)| {
                (state.root == root
                    && state.query_coordinator.is_some()
                    && !state.query_reply_sent
                    && !state.query_cancelled)
                    .then_some(id as u64)
            })
            .collect();
        let mut stations = BTreeSet::new();
        for request in branches {
            self.state[request as usize].query_cancelled = true;
            let totals = &mut self.workload_accounting[index].physical_reads;
            totals.queries_cancelled += 1;
            totals.queries_pending -= 1;
            let Some(station) = self.state[request as usize].station.filter(|_| {
                self.state[request as usize].arrived
                    && !self.state[request as usize].visit_completed
            }) else {
                continue;
            };
            if let Some(position) = self.waiting[station].iter().position(|&id| id == request) {
                self.account_queue(station);
                self.waiting[station].remove(position);
            }
            if let Some((owner, server)) = self.state[request as usize].reservation.take()
                && let Some(start) = self.release_worker(owner, server, request)
            {
                self.account_busy(owner, start.millis(), self.now.millis());
                if let Some(slot) = self.state[request as usize].service_slot.as_mut() {
                    slot.3 = self.now.millis();
                }
            }
            self.state[request as usize].visit_completed = true;
            self.state[request as usize].rejection_accounted = true;
            self.state[request as usize].rejection_reason = Some(RejectionReason::Deadline);
            self.rejections[station] += 1;
            self.station_rejection_counts[station].record(RejectionReason::Deadline);
            let bucket = self.bucket_of(self.now.millis());
            self.bucket_rejections[station][bucket] += 1;
            self.emit(station, request, TraceKind::ReadQueryRejected, None, None);
            stations.insert(station);
        }
        for station in stations {
            self.dispatch(station);
        }
    }
}

//! Storage keys, shards and the read quorums that decide freshness.

use super::*;

impl NetworkEngine {
    pub(super) fn observe_storage(&mut self, station: usize, request: u64) {
        let Some(index) = self.state[request as usize].workload else {
            return;
        };
        if self.model.run.workloads[index].operation == crate::RequestOperation::Write {
            let targets: Vec<_> = self
                .replication
                .iter()
                .filter(|((primary, _), _)| *primary == station)
                .map(|(&(primary, replica), &lag)| (primary, replica, lag))
                .collect();
            if targets.is_empty() {
                return;
            }
            let version = self.versions.entry(station).or_default();
            *version += 1;
            let version = *version;
            if let Some(required) = self.model.run.workloads[index].write_ack_copies {
                self.state[request as usize].write_ack = Some((station, version, required));
            }
            self.keyed_versions
                .insert((station, self.storage_key(request)), version);
            for (primary, replica, lag) in targets {
                self.schedule(
                    self.now.millis().saturating_add(lag),
                    Scheduled::Replicate {
                        source_request: request,
                        primary,
                        replica,
                        version,
                    },
                );
            }
        } else if let Some(&(primary, _)) = self
            .replication
            .keys()
            .find(|(_, replica)| *replica == station)
        {
            let key = self.storage_key(request);
            let latest = *self
                .keyed_versions
                .get(&(primary, key.clone()))
                .unwrap_or(&0);
            let observed = *self
                .keyed_replica_versions
                .get(&(station, key.clone()))
                .unwrap_or(&0);
            let keyed = self.keyed_replica_reads.entry((station, key)).or_default();
            keyed.0 += 1;
            keyed.1 += u64::from(observed < latest);
            let counts = self.replica_reads.entry(station).or_default();
            counts.0 += 1;
            counts.1 += u64::from(observed < latest);
        }
    }

    pub(super) fn shard_metrics(&self, covered: u64) -> Vec<ShardMetrics> {
        if !self
            .model
            .run
            .workloads
            .iter()
            .any(|workload| workload.uses_shards())
        {
            return vec![];
        }
        let mut lanes: BTreeMap<(usize, usize), ShardMetrics> = BTreeMap::new();
        for (station, model) in self
            .model
            .stations
            .iter()
            .enumerate()
            .filter(|(_, model)| model.kind == "database")
        {
            for lane in 0..model.servers as usize {
                lanes.insert(
                    (station, lane),
                    ShardMetrics {
                        station_id: model.id.clone(),
                        shard: lane as u32,
                        busy_ms: 0,
                        completed: 0,
                        capacity_waiting: 0,
                        keyed_waiting: 0,
                        utilisation_permille: None,
                    },
                );
            }
            for &request in &self.waiting[station] {
                if let Some(lane) = self.partition_for(station, request) {
                    lanes.get_mut(&(station, lane)).unwrap().keyed_waiting += 1;
                    let outage = self.outage_windows.get(&station).is_some_and(|windows| {
                        windows
                            .iter()
                            .any(|&(start, end)| start <= covered && covered < end)
                    });
                    if !outage
                        && self.freshness_ready(station, request)
                        && self.busy_since[station][lane].is_some()
                    {
                        lanes.get_mut(&(station, lane)).unwrap().capacity_waiting += 1;
                    }
                }
            }
        }
        for state in &self.state {
            if let Some((station, lane, start, end, completed)) = state.service_slot
                && let Some(metric) = lanes.get_mut(&(station, lane))
            {
                metric.busy_ms += end.min(covered).saturating_sub(start.min(covered));
                metric.completed += u64::from(completed);
            }
        }
        lanes
            .into_values()
            .map(|mut metric| {
                metric.utilisation_permille = permille(metric.busy_ms, covered);
                metric
            })
            .collect()
    }

    pub(super) fn storage_key(&self, request: u64) -> Option<String> {
        let state = &self.state[request as usize];
        let workload = &self.model.run.workloads[state.workload?];
        if let Some(key) = &workload.partition_key {
            return Some(key.clone());
        }
        let size = workload.partition_key_space?;
        let mut value = workload
            .id
            .bytes()
            .fold(self.model.run.seed ^ state.created_ms, |hash, byte| {
                (hash ^ u64::from(byte)).wrapping_mul(1099511628211)
            });
        value = (value ^ (value >> 30)).wrapping_mul(0xbf58476d1ce4e5b9);
        value = (value ^ (value >> 27)).wrapping_mul(0x94d049bb133111eb);
        value ^= value >> 31;
        let key = match workload.partition_hot_key_permille {
            Some(share) if value % 1000 < u64::from(share) => 0,
            Some(_) => 1 + (value / 1000) % u64::from(size - 1),
            None => value % u64::from(size),
        };
        Some(format!("key-{key}"))
    }

    pub(super) fn partition_for(&self, station: usize, request: u64) -> Option<usize> {
        if self.model.stations[station].kind != "database" {
            return None;
        }
        let key = self.storage_key(request)?;
        let hash = key.bytes().fold(14695981039346656037u64, |hash, byte| {
            (hash ^ u64::from(byte)).wrapping_mul(1099511628211)
        });
        Some((hash % self.model.stations[station].servers as u64) as usize)
    }

    pub(super) fn dispatch_read_quorums(&mut self) {
        let stations: BTreeSet<_> = self
            .model
            .run
            .workloads
            .iter()
            .filter(|workload| workload.read_quorum_copies.is_some())
            .flat_map(|workload| {
                workload
                    .path
                    .iter()
                    .chain(workload.failover.iter().map(|rule| &rule.backup))
            })
            .filter_map(|id| self.model.index_of(id))
            .collect();
        for station in stations {
            self.dispatch(station);
        }
    }

    pub(super) fn read_group(&self, station: usize) -> Option<usize> {
        self.replication
            .keys()
            .find(|(_, replica)| *replica == station)
            .map(|(primary, _)| *primary)
            .or_else(|| {
                self.replication
                    .keys()
                    .any(|(primary, _)| *primary == station)
                    .then_some(station)
            })
    }

    pub(super) fn freshness_ready(&self, station: usize, request: u64) -> bool {
        let Some(target) = self.state[request as usize].freshness_target else {
            return true;
        };
        let key = self.storage_key(request);
        let current = if self.read_group(station) == Some(station) {
            self.keyed_versions.get(&(station, key))
        } else {
            self.keyed_replica_versions.get(&(station, key))
        };
        if target > *current.unwrap_or(&0) {
            return false;
        }
        self.read_copy_visibility(station, request)
            .is_none_or(|(required, visible)| visible >= required)
    }

    pub(super) fn read_copy_visibility(&self, station: usize, request: u64) -> Option<(u32, u32)> {
        let target = self.state[request as usize].freshness_target?;
        let key = self.storage_key(request);
        let required = self.state[request as usize]
            .workload
            .and_then(|index| self.model.run.workloads[index].read_quorum_copies)?;
        let primary = self.read_group(station)?;
        let mut visible = u32::from(
            !self.unavailable(primary)
                && *self
                    .keyed_versions
                    .get(&(primary, key.clone()))
                    .unwrap_or(&0)
                    >= target,
        );
        for &(owner, replica) in self.replication.keys() {
            if owner == primary
                && !self.unavailable(replica)
                && *self
                    .keyed_replica_versions
                    .get(&(replica, key.clone()))
                    .unwrap_or(&0)
                    >= target
            {
                visible += 1;
            }
        }
        Some((required, visible))
    }
}

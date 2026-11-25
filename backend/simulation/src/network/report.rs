//! The run report, link metrics, truncation and the time buckets.

use super::*;

impl NetworkEngine {
    /// Builds the report from the events processed so far.
    pub fn report(&self) -> SimulationReport {
        let mut report = self.report_without_trace();
        report.trace = self.trace.iter().cloned().collect();
        report
    }

    /// Runs until a stop condition is reached and reports the result, moving the trace into the
    /// report instead of copying it. The report equals what [`Self::run`] returns.
    pub fn finish(mut self) -> SimulationReport {
        while self.advance() && !self.trace.is_empty() {}
        let mut report = self.report_without_trace();
        report.trace = Vec::from(std::mem::take(&mut self.trace));
        report
    }

    /// Every part of the report except the retained trace, which is left empty.
    fn report_without_trace(&self) -> SimulationReport {
        let covered_ms = self.observation_ms();
        let bucket_count = self
            .model
            .run
            .duration_ms
            .min(self.model.run.max_sim_time_ms)
            .div_ceil(self.model.run.bucket_ms);
        let mut retained_by_station = vec![0u64; self.model.stations.len()];
        let mut retained_by_workload = vec![0u64; self.model.run.workloads.len()];
        for message in self.retained_messages.values() {
            retained_by_station[message.broker] += 1;
            retained_by_workload[message.workload] += 1;
        }
        let broker_stations: BTreeSet<_> = self
            .model
            .run
            .workloads
            .iter()
            .filter_map(|workload| {
                workload
                    .async_handoff
                    .as_ref()
                    .and_then(|node| self.model.index_of(node))
            })
            .filter(|&station| self.model.stations[station].kind == "queue")
            .collect();
        let mut pending_cache_counts = vec![0u64; self.model.stations.len()];
        let mut pending_cache_writes = vec![0u64; self.model.stations.len()];
        for fill in self.pending_cache_fills.values().flatten() {
            if fill.write {
                pending_cache_writes[fill.station] += 1;
            } else {
                pending_cache_counts[fill.station] += 1;
            }
        }
        let mut stations = Vec::with_capacity(self.model.stations.len());
        let mut series = Vec::with_capacity(self.model.stations.len());
        let mut network_busy = 0_u64;
        let mut network_capacity = 0_u64;
        for (index, station) in self.model.stations.iter().enumerate() {
            let busy_ms = self.busy_ms_covered(index, covered_ms);
            // A pass-through station owns no server, so it has no capacity to be utilised.
            let capacity_ms = self.capacity_between(index, 0, covered_ms);
            let in_system = self.arrivals[index]
                .saturating_sub(self.completions[index])
                .saturating_sub(self.rejections[index])
                .saturating_sub(self.hop_limited_visits[index]);
            stations.push(StationMetrics {
                broker_retained: broker_stations
                    .contains(&index)
                    .then_some(retained_by_station[index]),
                broker_restarts: self.broker_restarts.get(&index).cloned(),
                station: index,
                station_id: station.id.clone(),
                kind: station.kind,
                servers: station.servers,
                pass_through: station.is_pass_through(),
                admission_waiting: self
                    .model
                    .run
                    .workloads
                    .iter()
                    .any(|workload| !workload.backpressure.is_empty())
                    .then(|| {
                        self.blocked_admissions
                            .get(&index)
                            .map_or(0, |blocked| blocked.len() as u64)
                    }),
                cache: self.cache_contents.get(&index).map(|cache| {
                    cache.report(
                        pending_cache_counts[index],
                        pending_cache_writes[index],
                        covered_ms,
                    )
                }),
                hop_limited: self.hop_limited_visits[index],
                arrivals: self.arrivals[index],
                completed: self.completions[index],
                rejected: self.rejections[index],
                rejection_counts: self.station_rejection_counts[index].clone(),
                retries_scheduled: self.station_retries_scheduled[index],
                call_timeouts: self.station_call_timeouts[index],
                call_retries: self.station_call_retries[index],
                abandoned_arrivals: self.station_abandoned_arrivals[index],
                in_system,
                busy_ms,
                capacity_ms,
                utilisation_permille: permille(busy_ms, capacity_ms),
                latency: LatencyStats::from_samples(self.latency_samples[index].clone()),
                autoscaling: self.autoscale_metrics(index, covered_ms),
            });
            series.push(StationSeries {
                station: index,
                station_id: station.id.clone(),
                buckets: self.build_buckets(index, covered_ms, bucket_count),
            });
            network_busy = network_busy.saturating_add(busy_ms);
            network_capacity = network_capacity.saturating_add(capacity_ms);
        }

        let arrivals: u64 = self.arrivals.iter().sum();
        let capacity_ms = network_capacity;
        let network = NetworkMetrics {
            ingress_arrivals: self.ingress_arrivals,
            arrivals,
            completed: self.completed,
            rejected: self.rejected,
            in_system: self
                .ingress_arrivals
                .saturating_sub(self.completed)
                .saturating_sub(self.rejected),
            truncated_journeys: self.truncated_journeys,
            busy_ms: network_busy,
            capacity_ms,
            utilisation_permille: permille(network_busy, capacity_ms),
            end_to_end_latency: LatencyStats::from_samples(self.end_to_end_samples.clone()),
        };

        SimulationReport {
            model: self.model.clone(),
            stations,
            network,
            links: self.link_metrics(covered_ms),
            shards: self.shard_metrics(covered_ms),
            circuits: self
                .circuits
                .iter()
                .map(|(&(caller, dependency), state)| {
                    state.metrics(
                        covered_ms,
                        self.model.stations[caller].id.clone(),
                        self.model.stations[dependency].id.clone(),
                    )
                })
                .collect(),
            replication: self
                .replication
                .iter()
                .map(|(&(primary, replica), &lag_ms)| {
                    let primary_version = *self.versions.get(&primary).unwrap_or(&0);
                    let replica_version = *self.replica_versions.get(&replica).unwrap_or(&0);
                    let (reads, stale_reads) = self
                        .replica_reads
                        .get(&replica)
                        .copied()
                        .unwrap_or_default();
                    let keyed = self.model.run.workloads.iter().any(|workload| {
                        (workload.partition_key.is_some() || workload.partition_key_space.is_some())
                            && workload
                                .path
                                .iter()
                                .chain(workload.failover.iter().map(|rule| &rule.backup))
                                .any(|node| {
                                    *node == self.model.stations[primary].id
                                        || *node == self.model.stations[replica].id
                                })
                    });
                    let known_keys: std::collections::BTreeSet<_> = self
                        .keyed_versions
                        .keys()
                        .filter(|(station, _)| *station == primary)
                        .map(|(_, key)| key)
                        .chain(
                            self.keyed_replica_reads
                                .keys()
                                .filter(|(station, _)| *station == replica)
                                .map(|(_, key)| key),
                        )
                        .collect();
                    let keys = if keyed {
                        known_keys
                            .iter()
                            .take(20)
                            .map(|key| {
                                let (reads, stale_reads) = self
                                    .keyed_replica_reads
                                    .get(&(replica, (*key).clone()))
                                    .copied()
                                    .unwrap_or_default();
                                KeyVisibility {
                                    key: (*key).clone(),
                                    primary_version: *self
                                        .keyed_versions
                                        .get(&(primary, (*key).clone()))
                                        .unwrap_or(&0),
                                    replica_version: *self
                                        .keyed_replica_versions
                                        .get(&(replica, (*key).clone()))
                                        .unwrap_or(&0),
                                    reads,
                                    stale_reads,
                                }
                            })
                            .collect()
                    } else {
                        Vec::new()
                    };
                    ReplicationMetrics {
                        keys_total: keyed.then_some(known_keys.len() as u64),
                        keys,
                        primary: self.model.stations[primary].id.clone(),
                        replica: self.model.stations[replica].id.clone(),
                        lag_ms,
                        primary_version,
                        replica_version,
                        reads,
                        stale_reads,
                        applied_updates: *self.replica_applied.get(&replica).unwrap_or(&0),
                    }
                })
                .collect(),
            workloads: self
                .workload_accounting
                .iter()
                .enumerate()
                .map(|(index, totals)| WorkloadMetrics {
                    physical_reads: self.model.run.workloads[index]
                        .physical_read_quorum
                        .as_ref()
                        .map(|_| totals.physical_reads.clone()),
                    consumer_visibility: self.model.run.workloads[index]
                        .consumer_visibility_ms
                        .map(|_| totals.consumer_visibility.clone()),
                    async_handoff: self.model.run.workloads[index].async_handoff.as_ref().map(
                        |station| AsyncHandoffMetrics {
                            broker_restarts: self
                                .model
                                .index_of(station)
                                .and_then(|station| self.broker_restarts.get(&station).cloned()),
                            broker_retained: self
                                .model
                                .index_of(station)
                                .filter(|&station| self.model.stations[station].kind == "queue")
                                .map(|_| retained_by_workload[index]),
                            consumer_ack: self.model.run.workloads[index]
                                .consumer_ack_delay_ms
                                .map(|_| totals.consumer_ack.clone()),
                            accepted: totals.producer_ack_samples.len() as u64,
                            completed: totals.async_completed,
                            rejected: totals.async_rejected,
                            in_system: (totals.producer_ack_samples.len() as u64)
                                .saturating_sub(totals.async_completed)
                                .saturating_sub(totals.async_rejected),
                            producer_ack_latency: LatencyStats::from_samples(
                                totals.producer_ack_samples.clone(),
                            ),
                        },
                    ),
                    write_acks_pending: totals.write_acks_pending,
                    write_acks_satisfied: totals.write_acks_satisfied,
                    write_acks_expired: totals.write_acks_expired,
                    write_acks_cancelled: totals.write_acks_cancelled,
                    id: self.model.run.workloads[index].id.clone(),
                    retries_scheduled: totals.retries_scheduled,
                    call_timeouts: totals.call_timeouts,
                    call_retries: totals.call_retries,
                    failovers: totals.failovers,
                    ingress_arrivals: totals.arrivals,
                    completed: totals.completed,
                    rejected: totals.rejected,
                    rejection_counts: totals.rejection_counts.clone(),
                    in_system: totals
                        .arrivals
                        .saturating_sub(totals.completed)
                        .saturating_sub(totals.rejected),
                    end_to_end_latency: LatencyStats::from_samples(totals.latencies.clone()),
                })
                .collect(),
            series,
            bucket_width_ms: self.model.run.bucket_ms,
            bucket_count,
            trace: Vec::new(),
            truncation: self.truncation(),
            stop: self.stop,
            covered_ms,
            events_processed: self.events_processed,
        }
    }

    pub(super) fn link_metrics(&self, covered: u64) -> Vec<LinkMetrics> {
        let mut links: BTreeMap<_, _> = self
            .link_specs
            .iter()
            .map(|(&(from, to), spec)| {
                (
                    (from, to),
                    LinkMetrics {
                        reply: self.query_reply_wires.contains(&(from, to)).then_some(true),
                        from: self.model.stations[from].id.clone(),
                        to: self.model.stations[to].id.clone(),
                        bandwidth_bytes_per_sec: spec.bandwidth_bytes_per_sec,
                        departures: 0,
                        deliveries: 0,
                        arrival_pending: 0,
                        transmissions_completed: 0,
                        completed_payload_bytes: 0,
                        waiting: 0,
                        transmitting: 0,
                        propagating: 0,
                        busy_ms: 0,
                        utilisation_permille: None,
                    },
                )
            })
            .collect();
        for state in &self.state {
            let (Some(from), Some((to, due)), Some((start, end))) =
                (state.route_from, state.route_plan, state.transmission)
            else {
                continue;
            };
            let Some(link) = links.get_mut(&(from, to)) else {
                continue;
            };
            link.departures += 1;
            let delivered = state
                .routed_child
                .is_some_and(|child| self.state[child as usize].arrived);
            if delivered {
                link.deliveries += 1;
            }
            link.busy_ms += end.min(covered).saturating_sub(start.min(covered));
            if covered < start {
                link.waiting += 1;
            } else if covered < end {
                link.transmitting += 1;
            } else {
                link.transmissions_completed += 1;
                link.completed_payload_bytes += state.payload_bytes;
                if covered < due {
                    link.propagating += 1;
                } else if !delivered {
                    link.arrival_pending += 1;
                }
            }
        }
        for packet in &self.query_packets {
            let Some(link) = links.get_mut(&(packet.from, packet.to)) else {
                continue;
            };
            link.departures += 1;
            link.deliveries += u64::from(packet.delivered);
            link.busy_ms += packet
                .timing
                .end_ms
                .min(covered)
                .saturating_sub(packet.timing.start_ms.min(covered));
            if covered < packet.timing.start_ms {
                link.waiting += 1;
            } else if covered < packet.timing.end_ms {
                link.transmitting += 1;
            } else {
                link.transmissions_completed += 1;
                link.completed_payload_bytes += packet.bytes;
                if covered < packet.timing.arrival_ms {
                    link.propagating += 1;
                } else if !packet.delivered {
                    link.arrival_pending += 1;
                }
            }
        }
        for link in links.values_mut() {
            link.utilisation_permille = if link.bandwidth_bytes_per_sec.is_some() {
                permille(link.busy_ms, covered)
            } else {
                None
            };
        }
        links.into_values().collect()
    }

    /// Kept and dropped trace counts.
    pub fn truncation(&self) -> Truncation {
        Truncation {
            truncated: self.trace_dropped > 0,
            kept: self.trace.len() as u64,
            dropped: self.trace_dropped,
            total: self.trace_total,
            first_retained_sequence: self.trace.front().map(|event| event.sequence),
            last_retained_sequence: self.trace.back().map(|event| event.sequence),
        }
    }

    /// Builds one station's declared buckets.
    ///
    /// Counts, busy time and queue depth are accumulated as the events happen, so truncating the
    /// trace never changes a bucket. A service still running at the observation boundary contributes
    /// its clipped occupied time here as well as to the aggregate, so the buckets always sum to the
    /// aggregate they reduce. Queue depth at a bucket boundary is `enqueued - started`, both
    /// accumulated per bucket, and the bucket's value is the declared time-weighted reduction of the
    /// boundary samples. A pass-through station enqueues nothing and starts nothing, so its depth is
    /// zero and its capacity is zero.
    pub(super) fn build_buckets(
        &self,
        station: usize,
        covered_ms: u64,
        bucket_count: u64,
    ) -> Vec<Bucket> {
        let width = self.model.run.bucket_ms;
        let mut busy_by_bucket = self.bucket_busy_ms[station].clone();
        for (slot, started) in self.busy_since[station].iter().enumerate() {
            let Some(started) = started else {
                continue;
            };
            let end = self.servers_free_at[station][slot].millis().min(covered_ms);
            split_busy(&mut busy_by_bucket, width.max(1), started.millis(), end);
        }

        let mut queue_ms = self.bucket_queue_ms[station].clone();
        let mut queue_max = self.bucket_max_queue[station].clone();
        split_queue(
            &mut queue_ms,
            &mut queue_max,
            width,
            self.queue_accounted_at[station],
            covered_ms,
            self.waiting[station].len() as u64,
        );
        let mut buckets = Vec::with_capacity(bucket_count as usize);
        for index in 0..bucket_count {
            let start_ms = index.saturating_mul(width);
            let end_ms = start_ms.saturating_add(width).min(covered_ms.max(start_ms));
            let span = end_ms.saturating_sub(start_ms);
            let mean = if span == 0 {
                0
            } else {
                queue_ms[index as usize] / span
            };
            let busy_ms = busy_by_bucket[index as usize];
            let capacity_ms = self.capacity_between(station, start_ms, end_ms);
            buckets.push(Bucket {
                index,
                start_ms,
                end_ms,
                mean_queue_depth: mean,
                max_queue_depth: queue_max[index as usize],
                busy_ms,
                capacity_ms,
                utilisation_permille: permille(busy_ms, capacity_ms),
                arrivals: self.bucket_arrivals[station][index as usize],
                completions: self.bucket_completions[station][index as usize],
                rejections: self.bucket_rejections[station][index as usize],
            });
        }
        buckets
    }
}

//! Building an engine from a mapped network.

use super::*;

impl NetworkEngine {
    /// Creates an engine and schedules every ingress arrival.
    ///
    /// # Errors
    ///
    /// Returns a message when the model is structurally unusable or when the scheduler cannot hold
    /// the run. A run whose budget is smaller than its schedule is not refused: the budget stops it
    /// early and is reported as [`StopReason::EventBudgetExhausted`].
    pub fn new(model: Network) -> Result<Self, String> {
        model.audited()?;
        if model.run.arrival_interval_ms == 0 {
            return Err("arrival_interval_ms must be at least 1".to_owned());
        }
        if model.run.bucket_ms == 0 {
            return Err("bucket_ms must be at least 1".to_owned());
        }
        if model.ingress.is_empty() {
            return Err("model has no ingress".to_owned());
        }
        if model.run.duration_ms > MAX_SCHEDULABLE_MS {
            return Err(format!(
                "run window exceeds the schedulable range of {MAX_SCHEDULABLE_MS}ms"
            ));
        }
        if model.run.max_sim_time_ms > MAX_SCHEDULABLE_MS {
            return Err(format!(
                "simulated-time budget exceeds the schedulable range of {MAX_SCHEDULABLE_MS}ms"
            ));
        }
        let scheduled = model.scheduled_arrivals();
        // `max_events` is a runtime budget, not a construction bound: when the run reaches it the
        // engine stops and reports `EventBudgetExhausted`, exactly as the single-station path does.
        // The hard construction guard is the scheduler's sequence space, which bounds how many
        // arrivals can be scheduled at all; the transport layer caps arrivals per run separately.
        if scheduled > MAX_SCHEDULER_SEQUENCE {
            return Err(format!(
                "run schedules {scheduled} arrivals, more than the scheduler's sequence space of {MAX_SCHEDULER_SEQUENCE}"
            ));
        }

        let station_count = model.stations.len();
        let bucket_count = model
            .run
            .duration_ms
            .min(model.run.max_sim_time_ms)
            .div_ceil(model.run.bucket_ms) as usize;
        let mut servers_free_at = Vec::with_capacity(station_count);
        let mut busy_since = Vec::with_capacity(station_count);
        let mut server_owners = Vec::with_capacity(station_count);
        let mut waiting = Vec::with_capacity(station_count);
        for station in &model.stations {
            // A pass-through station never queues and never occupies a server, so it is sized as zero
            // servers and its requests dispatch immediately. Its `servers` value stays one in the
            // model because the document declares no capacity for it.
            let capacity = if station.is_pass_through() {
                0
            } else {
                let ceiling = model
                    .run
                    .autoscaling
                    .iter()
                    .find(|policy| policy.node_id == station.id)
                    .map_or(0, |policy| policy.max_servers);
                station.servers.max(ceiling) as usize
            };
            servers_free_at.push(vec![SimTime::ZERO; capacity]);
            busy_since.push(vec![None; capacity]);
            server_owners.push(vec![None; capacity]);
            waiting.push(VecDeque::new());
        }

        let mut link_specs = BTreeMap::new();
        for workload in &model.run.workloads {
            for link in &workload.link_delays {
                link_specs
                    .entry((
                        model.index_of(&link.from).expect("audited link"),
                        model.index_of(&link.to).expect("audited link"),
                    ))
                    .or_insert_with(|| link.clone());
            }
        }
        let mut query_reply_wires = BTreeSet::new();
        for workload in &model.run.workloads {
            if let Some(policy) = &workload.physical_read_quorum {
                let caller = model
                    .index_of(&workload.path[workload.path.len() - 2])
                    .unwrap();
                for target in &policy.targets {
                    let target = model.index_of(target).unwrap();
                    let forward = link_specs
                        .entry((caller, target))
                        .or_insert_with(|| crate::LinkDelay {
                            from: model.stations[caller].id.clone(),
                            to: model.stations[target].id.clone(),
                            latency_ms: 0,
                            cross_region_ms: 0,
                            payload_bytes: 0,
                            bandwidth_bytes_per_sec: None,
                        })
                        .clone();
                    link_specs
                        .entry((target, caller))
                        .or_insert_with(|| crate::LinkDelay {
                            from: model.stations[target].id.clone(),
                            to: model.stations[caller].id.clone(),
                            ..forward
                        });
                    query_reply_wires.insert((target, caller));
                }
            }
        }
        let mut outage_windows: BTreeMap<usize, Vec<(u64, u64)>> = BTreeMap::new();
        for workload in &model.run.workloads {
            for (node, start, end) in workload
                .outages
                .iter()
                .map(|window| (&window.node_id, window.start_ms, window.end_ms))
                .chain(
                    workload
                        .broker_restarts
                        .iter()
                        .map(|window| (&window.node_id, window.start_ms, window.end_ms)),
                )
            {
                outage_windows
                    .entry(model.index_of(node).expect("audited outage"))
                    .or_default()
                    .push((start, end));
            }
        }
        let replication = model
            .run
            .workloads
            .iter()
            .flat_map(|workload| workload.replication.iter())
            .map(|rule| {
                (
                    (
                        model.index_of(&rule.primary).unwrap(),
                        model.index_of(&rule.replica).unwrap(),
                    ),
                    rule.lag_ms,
                )
            })
            .collect();
        let mut engine = Self {
            query_groups: BTreeMap::new(),
            query_packets: Vec::new(),
            query_reply_wires,
            query_trace: None,
            station_ids: model
                .stations
                .iter()
                .map(|station| Id::from(&station.id))
                .collect(),
            workload_ids: model
                .run
                .workloads
                .iter()
                .map(|workload| Id::from(&workload.id))
                .collect(),
            broker_ids: model
                .run
                .workloads
                .iter()
                .map(|workload| workload.async_handoff.as_deref().map(Id::from))
                .collect(),
            circuits: BTreeMap::new(),
            replication,
            versions: BTreeMap::new(),
            pending_write_acks: BTreeMap::new(),
            keyed_versions: BTreeMap::new(),
            keyed_replica_versions: BTreeMap::new(),
            keyed_replica_reads: BTreeMap::new(),
            replica_versions: BTreeMap::new(),
            replica_reads: BTreeMap::new(),
            replica_applied: BTreeMap::new(),
            rng: SplitMix64::new(model.run.seed),
            arrival_rng: SplitMix64::new(model.run.seed ^ 0xa771_7a15_0000_0002),
            tail_rng: SplitMix64::new(model.run.seed ^ 0x5157_7a11_0000_0001),
            active_servers: model
                .stations
                .iter()
                .map(|station| station.servers)
                .collect(),
            scaling: BTreeMap::new(),
            queue: BTreeMap::new(),
            next_sequence: 0,
            now: SimTime::ZERO,
            servers_free_at,
            busy_since,
            server_owners,
            waiting,
            state: Vec::new(),
            outage_windows,
            wire_clock: crate::wire::WireClock::default(),
            link_specs,
            arrivals: vec![0; station_count],
            completions: vec![0; station_count],
            hop_limited_visits: vec![0; station_count],
            cache_contents: model
                .run
                .workloads
                .iter()
                .flat_map(|workload| &workload.cache_rules)
                .filter_map(|rule| {
                    rule.capacity_entries.map(|capacity| {
                        (
                            model.index_of(&rule.node_id).unwrap(),
                            crate::cache::Contents::new(
                                capacity,
                                rule.ttl_ms,
                                rule.write_policy == crate::model::CacheWritePolicy::WriteThrough,
                            )
                            .with_write_back(
                                rule.write_policy == crate::model::CacheWritePolicy::WriteBack,
                            ),
                        )
                    })
                })
                .collect(),
            pending_cache_fills: BTreeMap::new(),
            pending_write_backs: BTreeMap::new(),
            rejections: vec![0; station_count],
            station_rejection_counts: vec![RejectionCounts::default(); station_count],
            station_retries_scheduled: vec![0; station_count],
            edge_calls: model
                .routes
                .iter()
                .filter(|route| !matches!(route.relationship, "replicates_to" | "shards_to"))
                .filter_map(|route| {
                    route.timeout_ms.map(|timeout| {
                        (
                            (route.from, route.to),
                            (
                                u64::from(timeout),
                                route.retries.unwrap_or(0),
                                u64::from(route.backoff_ms.unwrap_or(0)),
                            ),
                        )
                    })
                })
                .collect(),
            calls: BTreeMap::new(),
            call_stacks: BTreeMap::new(),
            next_call: 0,
            call_trace: None,
            station_call_timeouts: vec![0; station_count],
            station_call_retries: vec![0; station_count],
            station_abandoned_arrivals: vec![0; station_count],
            held_callers: BTreeMap::new(),
            admission_holds: BTreeSet::new(),
            blocked_admissions: BTreeMap::new(),
            retained_messages: BTreeMap::new(),
            broker_restarts: BTreeMap::new(),
            busy_servers: vec![0; station_count],
            bucket_arrivals: vec![vec![0; bucket_count]; station_count],
            bucket_completions: vec![vec![0; bucket_count]; station_count],
            bucket_rejections: vec![vec![0; bucket_count]; station_count],
            bucket_queue_ms: vec![vec![0; bucket_count]; station_count],
            queue_accounted_at: vec![0; station_count],
            bucket_busy_ms: vec![vec![0; bucket_count]; station_count],
            bucket_max_queue: vec![vec![0; bucket_count]; station_count],
            latency_samples: vec![Vec::new(); station_count],
            busy_done_ms: vec![0; station_count],
            workload_accounting: vec![WorkloadAccounting::default(); model.run.workloads.len()],
            ingress_arrivals: 0,
            completed: 0,
            rejected: 0,
            truncated_journeys: 0,
            end_to_end_samples: Vec::new(),
            routed_from: vec![0; station_count],
            trace: VecDeque::new(),
            trace_sequence: 0,
            trace_dropped: 0,
            trace_total: 0,
            events_processed: 0,
            cancelled: false,
            stop: None,
            model,
        };
        engine.rng = SplitMix64::new(engine.model.run.seed);
        engine.arrival_rng = SplitMix64::new(engine.model.run.seed ^ 0xa771_7a15_0000_0002);
        engine.tail_rng = SplitMix64::new(engine.model.run.seed ^ 0x5157_7a11_0000_0001);
        engine.scaling.clear();
        for policy in engine.model.run.autoscaling.clone() {
            let Some(station) = engine.model.index_of(&policy.node_id) else {
                continue;
            };
            let start = engine.model.stations[station]
                .servers
                .clamp(policy.min_servers, policy.max_servers);
            engine.active_servers[station] = start;
            let first_check = policy.interval_ms;
            engine.scaling.insert(
                station,
                ScaleState {
                    policy,
                    active: start,
                    pending: None,
                    last_check_ms: 0,
                    last_busy_ms: 0,
                    scale_ups: 0,
                    scale_downs: 0,
                    timeline: vec![ScalePoint {
                        at_ms: 0,
                        servers: start,
                    }],
                },
            );
            if first_check <= engine.cutoff_ms() {
                engine.schedule(first_check, Scheduled::ScaleCheck { station });
            }
        }
        let recoveries: std::collections::BTreeSet<_> = engine
            .outage_windows
            .iter()
            .flat_map(|(&station, windows)| windows.iter().map(move |&(_, end)| (end, station)))
            .collect();
        for (end, station) in recoveries {
            engine.schedule(end, Scheduled::Recovery { station });
        }
        let restarts: BTreeSet<_> = engine
            .model
            .run
            .workloads
            .iter()
            .flat_map(|workload| &workload.broker_restarts)
            .map(|restart| {
                (
                    restart.start_ms,
                    restart.end_ms,
                    engine.model.index_of(&restart.node_id).unwrap(),
                    restart.durable,
                )
            })
            .collect();
        for (start, end, station, durable) in restarts {
            engine.broker_restarts.entry(station).or_default();
            engine.schedule(start, Scheduled::BrokerCrash { station, durable });
            engine.schedule(end, Scheduled::BrokerRecovered { station });
        }
        engine.schedule_ingress();
        Ok(engine)
    }
}

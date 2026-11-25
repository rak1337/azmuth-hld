//! Ingress: requests created at the ingress stations, and the deterministic gaps between them.

use super::*;

/// Deterministic natural logarithm built only from IEEE add, multiply and divide, so the native and
/// browser builds draw identical random gaps. Defined for `0 < x`.
pub(super) fn ln_exact(x: f64) -> f64 {
    const LN_2: f64 = core::f64::consts::LN_2;
    let bits = x.to_bits();
    let mut exponent = ((bits >> 52) & 0x7ff) as i64 - 1023;
    let mut mantissa = f64::from_bits((bits & 0x000f_ffff_ffff_ffff) | 0x3ff0_0000_0000_0000);
    if mantissa > core::f64::consts::SQRT_2 {
        mantissa /= 2.0;
        exponent += 1;
    }
    let t = (mantissa - 1.0) / (mantissa + 1.0);
    let t2 = t * t;
    let mut term = t;
    let mut sum = 0.0;
    let mut k = 1.0;
    for _ in 0..16 {
        sum += term / k;
        term *= t2;
        k += 2.0;
    }
    2.0 * sum + exponent as f64 * LN_2
}

/// Orders arrivals by time. Where several workloads arrive in the same millisecond, which goes first is
/// drawn from the seed and that millisecond, so the first-listed workload does not win every tie for a
/// free worker or a queue slot. A plain rotation would not do: it lines up with any service time that
/// is a multiple of the arrival spacing and hands the same workload every freed slot.
pub(super) fn take_turns_on_ties(arrivals: &mut [(u64, usize)], workloads: usize, seed: u64) {
    arrivals.sort_by_key(|&(time, _)| time);
    let count = workloads.max(1);
    let mut start = 0;
    while start < arrivals.len() {
        let time = arrivals[start].0;
        let end = start + arrivals[start..].partition_point(|&(other, _)| other == time);
        if arrivals[start..end]
            .iter()
            .any(|&(_, index)| index != arrivals[start].1)
        {
            let first =
                (mix(seed ^ time.wrapping_mul(0x9E37_79B9_7F4A_7C15)) % count as u64) as usize;
            arrivals[start..end].sort_by_key(|&(_, index)| (index + count - first) % count);
        }
        start = end;
    }
}

/// SplitMix64's finaliser: a fixed, well-spread hash of one word.
pub(super) fn mix(mut value: u64) -> u64 {
    value = (value ^ (value >> 30)).wrapping_mul(0xBF58_476D_1CE4_E5B9);
    value = (value ^ (value >> 27)).wrapping_mul(0x94D0_49BB_1331_11EB);
    value ^ (value >> 31)
}

/// One exponential gap with the given mean, in whole milliseconds.
pub(super) fn exponential_gap(rng: &mut SplitMix64, mean_ms: u64) -> u64 {
    // 53 random bits give a uniform draw in (0, 1]; zero is excluded so the logarithm is finite.
    let uniform = ((rng.next_u64() >> 11) + 1) as f64 / (1u64 << 53) as f64;
    let gap = -ln_exact(uniform) * mean_ms as f64;
    // Rounding half away from zero, done by hand so no platform rounding mode is involved.
    (gap + 0.5) as u64
}

impl NetworkEngine {
    /// Allocates one request identity and its state.
    ///
    /// Every request — ingress or routed — takes its identity from this single counter, which is what
    /// keeps an ingress stream's pre-scheduled identity from colliding with a routed request's.
    pub(super) fn create_request(
        &mut self,
        created_ms: u64,
        hops: u32,
        end_on_arrival: bool,
        origin_ingress: bool,
        parent_request: Option<u64>,
    ) -> u64 {
        let request = self.state.len() as u64;
        let root = parent_request.map_or(request, |parent| self.state[parent as usize].root);
        self.state.push(RequestState {
            abandoned_by: None,
            call_attempt: 0,
            call_target: None,
            circuit_caller: None,
            circuit_epoch: None,
            circuit_token: None,
            recovery_probe: false,
            failover_from: None,
            retries: 0,
            retry_plan: None,
            root,
            terminal: false,
            current_visit: request,
            station: None,
            visit_completed: false,
            queued: false,
            reservation: None,
            rejection_accounted: true,
            async_accepted: false,
            consumer_ack_pending: false,
            consumer_lease_active: false,
            consumer_lease_deadline: None,
            consumer_detached: false,
            consumer_orphaned: false,
            query_coordinator: None,
            query_reply_sent: false,
            query_cancelled: false,
            consumer_redeliveries: 0,
            write_ack: None,
            freshness_target: None,
            service_slot: None,
            created_ms,
            hops,
            end_on_arrival,
            origin_ingress,
            parent_request,
            workload: None,
            cache_outcome: None,
            route_plan: None,
            route_from: None,
            routed_child: None,
            arrived: false,
            payload_bytes: 0,
            transmission: None,
            rejection_reason: None,
        });
        request
    }

    /// Schedules every ingress arrival: at each ingress, one stream starting at time zero.
    pub(super) fn schedule_ingress(&mut self) {
        if !self.model.run.workloads.is_empty() {
            let workloads = self.model.run.workloads.clone();
            let stations: Vec<usize> = workloads
                .iter()
                .map(|workload| {
                    self.model
                        .index_of(&workload.path[0])
                        .expect("audited workload")
                })
                .collect();
            // Times are drawn workload by workload, so the random streams stay what they were.
            let mut arrivals: Vec<(u64, usize)> = Vec::new();
            for (index, workload) in workloads.iter().enumerate() {
                for (start, end, interval) in workload.traffic_segments() {
                    let times = self.arrival_times(start, end, interval);
                    arrivals.extend(times.into_iter().map(|time| (time, index)));
                }
            }
            take_turns_on_ties(&mut arrivals, workloads.len(), self.model.run.seed);
            for (time, index) in arrivals {
                let request = self.create_request(time, 0, false, true, None);
                self.state[request as usize].workload = Some(index);
                self.schedule(
                    time,
                    Scheduled::Arrival {
                        station: stations[index],
                        request,
                    },
                );
            }
            return;
        }

        let interval = self.model.run.arrival_interval_ms;
        let ingress = self.model.ingress.clone();
        let mut streams: Vec<(u64, usize)> = Vec::new();
        if self.model.run.arrival_process.is_even() {
            let count = self.model.run.duration_ms.div_ceil(interval);
            for tick in 0..count {
                let time = tick.saturating_mul(interval);
                streams.extend(ingress.iter().map(|station| (time, *station)));
            }
        } else {
            // Each ingress draws its own stream, so adding an ingress does not reshuffle the others.
            for station in &ingress {
                let times = self.arrival_times(0, self.model.run.duration_ms, interval);
                streams.extend(times.into_iter().map(|time| (time, *station)));
            }
            streams.sort_by_key(|&(time, station)| (time, station));
        }
        for (time, station) in streams {
            let request = self.create_request(time, 0, false, true, None);
            self.schedule(time, Scheduled::Arrival { station, request });
        }
    }

    /// Arrival times in `[start, end)`: every `interval` when arrivals are even, otherwise exponential
    /// gaps with `interval` as their mean, starting one gap after `start`.
    pub(super) fn arrival_times(&mut self, start: u64, end: u64, interval: u64) -> Vec<u64> {
        if self.model.run.arrival_process.is_even() {
            return (0..(end - start).div_ceil(interval))
                .map(|tick| start + tick * interval)
                .collect();
        }
        let mut times = Vec::new();
        let mut time = start;
        loop {
            time = time.saturating_add(exponential_gap(&mut self.arrival_rng, interval));
            if time >= end {
                return times;
            }
            times.push(time);
        }
    }
}

#[cfg(test)]
mod tie_order_tests {
    use super::take_turns_on_ties;

    #[test]
    fn ties_are_ordered_by_time_and_shared_between_workloads() {
        let mut arrivals: Vec<(u64, usize)> = (0..1_000)
            .flat_map(|tick| [(tick * 10, 0), (tick * 10, 1)])
            .collect();
        arrivals.push((5, 1));
        take_turns_on_ties(&mut arrivals, 2, 7);
        assert!(arrivals.windows(2).all(|pair| pair[0].0 <= pair[1].0));
        assert_eq!(arrivals[2], (5, 1));
        // The first arrival of each tied millisecond: one before it is earlier.
        let firsts = arrivals
            .iter()
            .enumerate()
            .filter(|&(at, &(time, index))| {
                time % 10 == 0 && index == 1 && (at == 0 || arrivals[at - 1].0 != time)
            })
            .count();
        assert!(
            (400..=600).contains(&firsts),
            "workload 1 went first {firsts} times in 1000"
        );
        // The same seed orders the same ties the same way.
        let mut again: Vec<(u64, usize)> = (0..1_000)
            .flat_map(|tick| [(tick * 10, 0), (tick * 10, 1)])
            .collect();
        again.push((5, 1));
        take_turns_on_ties(&mut again, 2, 7);
        assert_eq!(arrivals, again);
    }
}

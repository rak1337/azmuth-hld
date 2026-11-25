//! Workers, queue accounting, autoscaling and dispatching the next queued request.

use super::*;

impl NetworkEngine {
    pub(super) fn free_server_for(&self, station: usize, request: u64) -> Option<usize> {
        if !self.freshness_ready(station, request) {
            return None;
        }
        let affinity = self.partition_for(station, request);
        self.servers_free_at[station]
            .iter()
            .enumerate()
            .find_map(|(server, free_at)| {
                (affinity.is_none_or(|lane| lane == server)
                    && (server as u32) < self.active_servers[station]
                    && self.busy_since[station][server].is_none()
                    && free_at.millis() <= self.now.millis())
                .then_some(server)
            })
    }

    pub(super) fn reserve_start(&mut self, station: usize, request: u64, server: usize) {
        self.state[request as usize].reservation = Some((station, server));
        self.servers_free_at[station][server] = SimTime::from_millis(u64::MAX);
        // Starting a reserved worker is atomic with removing it from the queue.
        // Otherwise same-time arrivals can expose a vanished queued request before
        // its service-start event exists, producing inconsistent pressure snapshots.
        self.handle_service_start(station, request, server);
    }

    pub(super) fn account_queue(&mut self, station: usize) {
        split_queue(
            &mut self.bucket_queue_ms[station],
            &mut self.bucket_max_queue[station],
            self.model.run.bucket_ms,
            self.queue_accounted_at[station],
            self.now.millis(),
            self.waiting[station].len() as u64,
        );
        self.queue_accounted_at[station] = self.now.millis();
    }

    /// Measures the last interval's utilisation and asks for the instance count the target implies.
    pub(super) fn scale_check(&mut self, station: usize) {
        let now = self.now.millis();
        let busy = self.busy_ms_covered(station, now);
        let Some(state) = self.scaling.get(&station) else {
            return;
        };
        let policy = state.policy.clone();
        let window = now.saturating_sub(state.last_check_ms).max(1);
        let worked = busy.saturating_sub(state.last_busy_ms);
        // Instances needed to do the measured work at the target utilisation.
        let wanted = (worked.saturating_mul(1000))
            .div_ceil(u64::from(policy.target_utilisation_permille).saturating_mul(window));
        let wanted = u32::try_from(wanted)
            .unwrap_or(u32::MAX)
            .clamp(policy.min_servers, policy.max_servers);
        let active = state.active;
        let pending = state.pending;
        if let Some(state) = self.scaling.get_mut(&station) {
            state.last_check_ms = now;
            state.last_busy_ms = busy;
        }
        if wanted > active && pending.is_none_or(|target| target < wanted) {
            if let Some(state) = self.scaling.get_mut(&station) {
                state.pending = Some(wanted);
            }
            self.schedule(
                now.saturating_add(policy.warmup_ms),
                Scheduled::ScaleReady {
                    station,
                    target: wanted,
                },
            );
        } else if wanted < active && pending.is_none() {
            self.retire_idle(station, wanted);
        }
        let next = now.saturating_add(policy.interval_ms);
        if next <= self.cutoff_ms() {
            self.schedule(next, Scheduled::ScaleCheck { station });
        }
    }

    /// Brings warmed-up instances into service and hands them waiting work.
    pub(super) fn scale_ready(&mut self, station: usize, target: u32) {
        let now = self.now.millis();
        let Some(state) = self.scaling.get_mut(&station) else {
            return;
        };
        if state.pending == Some(target) {
            state.pending = None;
        }
        if target <= state.active {
            return;
        }
        state.active = target;
        state.scale_ups += 1;
        state.timeline.push(ScalePoint {
            at_ms: now,
            servers: target,
        });
        self.active_servers[station] = target;
        self.dispatch(station);
    }

    /// Retires idle instances from the top down until `target` remain or a busy one is reached.
    pub(super) fn retire_idle(&mut self, station: usize, target: u32) {
        let now = self.now.millis();
        let mut active = self.active_servers[station];
        while active > target {
            let slot = (active - 1) as usize;
            let idle = self.server_owners[station][slot].is_none()
                && self.busy_since[station][slot].is_none()
                && self.servers_free_at[station][slot].millis() <= now;
            if !idle {
                break;
            }
            active -= 1;
        }
        if active == self.active_servers[station] {
            return;
        }
        self.active_servers[station] = active;
        if let Some(state) = self.scaling.get_mut(&station) {
            state.active = active;
            state.scale_downs += 1;
            state.timeline.push(ScalePoint {
                at_ms: now,
                servers: active,
            });
        }
    }

    /// Server time available at `station` over `[start_ms, end_ms)`, following any instance changes.
    pub(super) fn capacity_between(&self, station: usize, start_ms: u64, end_ms: u64) -> u64 {
        if self.model.stations[station].is_pass_through() || end_ms <= start_ms {
            return 0;
        }
        let Some(state) = self.scaling.get(&station) else {
            return u64::from(self.model.stations[station].servers)
                .saturating_mul(end_ms - start_ms);
        };
        let mut total = 0_u64;
        for (index, point) in state.timeline.iter().enumerate() {
            let until = state
                .timeline
                .get(index + 1)
                .map_or(u64::MAX, |next| next.at_ms);
            let from = point.at_ms.max(start_ms);
            let to = until.min(end_ms);
            if to > from {
                total = total.saturating_add(u64::from(point.servers).saturating_mul(to - from));
            }
        }
        total
    }

    pub(super) fn autoscale_metrics(
        &self,
        station: usize,
        covered_ms: u64,
    ) -> Option<AutoscaleMetrics> {
        let state = self.scaling.get(&station)?;
        let capacity = self.capacity_between(station, 0, covered_ms);
        Some(AutoscaleMetrics {
            min_servers: state.policy.min_servers,
            max_servers: state.policy.max_servers,
            start_servers: state.timeline[0].servers,
            final_servers: state.active,
            peak_servers: state
                .timeline
                .iter()
                .map(|point| point.servers)
                .max()
                .unwrap_or(state.active),
            scale_ups: state.scale_ups,
            scale_downs: state.scale_downs,
            mean_servers_milli: capacity
                .saturating_mul(1000)
                .checked_div(covered_ms)
                .unwrap_or(u64::from(state.active) * 1000),
            timeline: state.timeline.clone(),
        })
    }

    pub(super) fn enqueue_waiting(&mut self, station: usize, request: u64) {
        self.state[request as usize].queued = true;
        self.waiting[station].push_back(request);
    }

    /// Position of a request in a station's waiting queue; requests that are not queued skip the search.
    pub(super) fn waiting_position(&self, station: usize, request: u64) -> Option<usize> {
        if !self.state[request as usize].queued {
            return None;
        }
        self.waiting[station].iter().position(|&id| id == request)
    }

    pub(super) fn remove_waiting(&mut self, station: usize, position: usize) {
        if let Some(request) = self.waiting[station].remove(position) {
            self.state[request as usize].queued = false;
        }
    }

    pub(super) fn dispatch(&mut self, station: usize) {
        if self.unavailable(station) {
            return;
        }
        loop {
            // Affinity and freshness only narrow the free servers, so with none free nothing starts.
            let now = self.now.millis();
            let any_free = self.servers_free_at[station]
                .iter()
                .zip(&self.busy_since[station])
                .any(|(free_at, busy)| busy.is_none() && free_at.millis() <= now);
            if !any_free {
                break;
            }
            let next = self.waiting[station]
                .iter()
                .enumerate()
                .find_map(|(position, &request)| {
                    self.free_server_for(station, request)
                        .map(|server| (position, request, server))
                });
            let Some((position, request, server)) = next else {
                break;
            };
            self.account_queue(station);
            self.remove_waiting(station, position);
            self.reserve_start(station, request, server);
        }
        loop {
            let Some(request) = self
                .blocked_admissions
                .get(&station)
                .and_then(|blocked| blocked.front())
                .copied()
            else {
                break;
            };
            if self.state[self.state[request as usize].root as usize].terminal {
                self.blocked_admissions
                    .get_mut(&station)
                    .unwrap()
                    .pop_front();
                continue;
            }
            let server = self.free_server_for(station, request);
            if server.is_none()
                && self
                    .model
                    .run
                    .queue_capacity
                    .is_some_and(|limit| self.waiting[station].len() as u32 >= limit)
            {
                break;
            }
            self.blocked_admissions
                .get_mut(&station)
                .unwrap()
                .pop_front();
            if let Some(server) = server {
                self.reserve_start(station, request, server);
            } else {
                self.account_queue(station);
                self.enqueue_waiting(station, request);
                self.emit(station, request, TraceKind::Enqueue, None, None);
            }
            self.release_admission(request);
        }
    }
}

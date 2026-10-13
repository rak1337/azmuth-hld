//! The deterministic discrete-event engine and its snapshot.
//!
//! Design decisions, all of which a reviewer should be able to check from the code:
//!
//! - Events run in `(time, sequence)` order. Sequence numbers are assigned when an event is scheduled;
//!   arrivals are scheduled when the engine is created, so at an equal timestamp an arrival outruns a
//!   completion scheduled later during the run.
//! - All arrivals are scheduled up front, which bounds the event queue by the scenario window and makes
//!   the tie rule easy to reason about. A scenario whose arrivals exceed the event budget is rejected.
//! - A server is dispatched to a waiting request only through [`Engine::dispatch`], which never lets a
//!   newly arrived request overtake a request that is already waiting.
//! - One observation cutoff, `min(planned window, simulated-time budget)`, bounds both event processing
//!   and utilisation. Ties go to the time budget, because an explicit resource bound is the tighter
//!   statement of intent. Busy time is measured through that cutoff, so a service still running when
//!   the window ends still counts as occupied.
//! - Nothing is sampled from the clock, the file system or the network. The only entropy is the seed.

use std::cmp::Reverse;
use std::collections::{BinaryHeap, VecDeque};

use crate::event::{Event, EventKind, SimTime};
use crate::metrics::{LatencyStats, Metrics, StopReason};
use crate::rng::SplitMix64;
use crate::scenario::{MODEL_VERSION, Scenario, ScenarioError};

/// A request waiting for a server.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
struct WaitingRequest {
    request: u64,
}

/// Complete engine state, including the scheduler and the generator.
///
/// Restoring a snapshot resumes the run exactly, because every input to a decision is inside it.
#[derive(Debug, Clone)]
pub struct EngineSnapshot {
    engine: Engine,
}

impl EngineSnapshot {
    /// Rebuilds an engine at the snapshotted point.
    pub fn restore(&self) -> Engine {
        self.engine.clone()
    }

    /// Simulated time captured by the snapshot.
    pub fn captured_at(&self) -> SimTime {
        self.engine.now
    }
}

/// A seeded, single-service-queue discrete-event engine.
#[derive(Debug, Clone)]
pub struct Engine {
    scenario: Scenario,
    seed: u64,
    graph_revision: String,
    rng: SplitMix64,
    queue: BinaryHeap<Reverse<Event>>,
    next_sequence: u64,
    now: SimTime,
    servers_free_at: Vec<SimTime>,
    busy_since: Vec<Option<SimTime>>,
    waiting: VecDeque<WaitingRequest>,
    arrival_of: Vec<SimTime>,
    arrivals: u64,
    completed: u64,
    rejected: u64,
    busy_ms: u64,
    latency_samples: Vec<u64>,
    events_processed: u64,
    cancelled: bool,
    stop: Option<StopReason>,
}

impl Engine {
    /// Creates an engine for one scenario and schedules every arrival.
    ///
    /// # Errors
    ///
    /// Returns [`ScenarioError`] when an input is invalid or schedules more arrivals than the event
    /// budget allows.
    pub fn new(
        graph_revision: impl Into<String>,
        scenario: Scenario,
    ) -> Result<Self, ScenarioError> {
        scenario.validate()?;
        let arrival_count = scenario.arrivals.count_within(scenario.duration_ms);
        let seed = scenario.seed;
        let mut engine = Self {
            rng: SplitMix64::new(seed),
            seed,
            queue: BinaryHeap::new(),
            next_sequence: 0,
            now: SimTime::ZERO,
            servers_free_at: vec![SimTime::ZERO; scenario.service.servers as usize],
            busy_since: vec![None; scenario.service.servers as usize],
            waiting: VecDeque::new(),
            arrival_of: vec![SimTime::ZERO; arrival_count as usize],
            arrivals: 0,
            completed: 0,
            rejected: 0,
            busy_ms: 0,
            latency_samples: Vec::new(),
            events_processed: 0,
            cancelled: false,
            stop: None,
            graph_revision: graph_revision.into(),
            scenario,
        };
        engine.rng = SplitMix64::new(seed);
        for index in 0..arrival_count {
            let time =
                SimTime::from_millis(index.saturating_mul(engine.scenario.arrivals.interval_ms));
            engine.schedule(time, EventKind::Arrival { request: index });
        }
        Ok(engine)
    }

    /// Seed every random draw in this run uses.
    pub fn seed(&self) -> u64 {
        self.seed
    }

    /// The scenario this run executes.
    pub fn scenario(&self) -> &Scenario {
        &self.scenario
    }

    /// Graph revision this run reports against, echoed for provenance only.
    pub fn graph_revision(&self) -> &str {
        &self.graph_revision
    }

    /// Simulated time reached so far.
    pub fn now(&self) -> SimTime {
        self.now
    }

    /// Number of events processed.
    pub fn events_processed(&self) -> u64 {
        self.events_processed
    }

    /// Requests still waiting or in service.
    pub fn in_system(&self) -> u64 {
        self.arrivals
            .saturating_sub(self.completed)
            .saturating_sub(self.rejected)
    }

    /// Requests queued but not yet started.
    pub fn waiting_count(&self) -> usize {
        self.waiting.len()
    }

    /// Asks the run to stop at the next step boundary.
    pub fn cancel(&mut self) {
        self.cancelled = true;
    }

    /// Reports whether cancellation was requested.
    pub fn is_cancelled(&self) -> bool {
        self.cancelled
    }

    /// Captures the full engine state for replay.
    pub fn snapshot(&self) -> EngineSnapshot {
        EngineSnapshot {
            engine: self.clone(),
        }
    }

    /// Processes exactly one event, returning it.
    ///
    /// Returns `None` once a budget, the planned window, cancellation or an empty queue stops the run;
    /// [`Engine::metrics`] then reports why.
    pub fn step(&mut self) -> Option<Event> {
        if self.stop.is_some() {
            return None;
        }
        if self.cancelled {
            self.stop = Some(StopReason::Cancelled);
            return None;
        }
        if self.events_processed >= self.scenario.limits.max_events {
            self.stop = Some(StopReason::EventBudgetExhausted);
            return None;
        }

        let Some(Reverse(event)) = self.queue.pop() else {
            self.stop = Some(StopReason::Drained);
            return None;
        };

        if event.time.millis() > self.cutoff_ms() {
            self.queue.push(Reverse(event));
            self.stop = Some(self.cutoff_stop());
            return None;
        }

        self.now = event.time;
        self.events_processed += 1;
        self.handle(event.kind);
        Some(event)
    }

    /// Runs until a stop condition is reached and reports the result.
    pub fn run(&mut self) -> Metrics {
        while self.step().is_some() {}
        self.metrics()
    }

    /// The observation cutoff: the earliest applicable boundary.
    ///
    /// The planned window and the simulated-time budget both bound observation.
    fn cutoff_ms(&self) -> u64 {
        self.scenario
            .duration_ms
            .min(self.scenario.limits.max_sim_time_ms)
    }

    /// The stop reason implied by reaching the cutoff.
    ///
    /// Ties go to [`StopReason::TimeBudgetExhausted`]: an explicit resource budget is the tighter
    /// statement of intent and must not be masked by the planned window.
    fn cutoff_stop(&self) -> StopReason {
        if self.scenario.limits.max_sim_time_ms <= self.scenario.duration_ms {
            StopReason::TimeBudgetExhausted
        } else {
            StopReason::DurationReached
        }
    }

    /// The boundary this report observes.
    ///
    /// Reaching the cutoff, exhausting the events or draining the queue all observe the whole cutoff
    /// window, because nothing further happens inside it. An event budget or a cancellation that stops
    /// the run early observes only up to the last processed event, and a running engine observes its
    /// last processed event too, so its report is partial by construction.
    fn observation_ms(&self) -> u64 {
        match self.stop {
            Some(
                StopReason::DurationReached | StopReason::TimeBudgetExhausted | StopReason::Drained,
            ) => self.cutoff_ms(),
            // `Bounded` is raised by the network engine only; the single-station engine never
            // produces it, and grouping it with the early stops keeps the two engines' observation
            // rule identical where they overlap.
            Some(
                StopReason::EventBudgetExhausted | StopReason::Cancelled | StopReason::Bounded,
            )
            | None => self.now.millis(),
        }
    }

    /// Time spent by services still in progress at `boundary_ms`, clipped to that boundary.
    ///
    /// Derived from the record of started services instead of being accumulated, so reading metrics
    /// repeatedly, or resuming from a snapshot, cannot double count.
    fn active_busy_ms(&self, boundary_ms: u64) -> u64 {
        let mut total = 0_u64;
        for (index, started) in self.busy_since.iter().enumerate() {
            let Some(started) = started else {
                continue;
            };
            let end = self.servers_free_at[index].millis().min(boundary_ms);
            total = total.saturating_add(end.saturating_sub(started.millis()));
        }
        total
    }

    /// Reports the metrics accumulated so far.
    pub fn metrics(&self) -> Metrics {
        let in_system = self.in_system();
        let covered_ms = self.observation_ms();
        let busy_ms = self.busy_ms.saturating_add(self.active_busy_ms(covered_ms));
        let capacity_ms = (self.scenario.service.servers as u64).saturating_mul(covered_ms);
        let utilisation_permille = if capacity_ms == 0 {
            None
        } else {
            let permille = (u128::from(busy_ms) * 1_000) / u128::from(capacity_ms);
            Some(u32::try_from(permille).unwrap_or(u32::MAX))
        };
        let mut samples = self.latency_samples.clone();
        samples.sort_unstable();

        Metrics {
            scenario_id: self.scenario.id.clone(),
            graph_revision: self.graph_revision.clone(),
            model_version: MODEL_VERSION,
            seed: self.seed,
            planned_duration_ms: self.scenario.duration_ms,
            covered_ms,
            arrivals: self.arrivals,
            completed: self.completed,
            rejected: self.rejected,
            in_system,
            events_processed: self.events_processed,
            busy_ms,
            capacity_ms,
            utilisation_permille,
            latency: LatencyStats::from_samples(samples),
            stop: self.stop,
        }
    }

    fn schedule(&mut self, time: SimTime, kind: EventKind) {
        let event = Event {
            time,
            sequence: self.next_sequence,
            kind,
        };
        self.next_sequence = self.next_sequence.saturating_add(1);
        self.queue.push(Reverse(event));
    }

    fn dispatch(&mut self) {
        loop {
            let Some(server) =
                self.servers_free_at
                    .iter()
                    .enumerate()
                    .position(|(server, free_at)| {
                        self.busy_since[server].is_none() && free_at.millis() <= self.now.millis()
                    })
            else {
                return;
            };
            let Some(queued) = self.waiting.pop_front() else {
                return;
            };
            // Reserve the server until the start event is processed.
            self.servers_free_at[server] = SimTime::from_millis(u64::MAX);
            self.schedule(
                self.now,
                EventKind::ServiceStart {
                    request: queued.request,
                    server,
                },
            );
        }
    }

    fn handle(&mut self, kind: EventKind) {
        match kind {
            EventKind::Arrival { request } => {
                self.arrivals = self.arrivals.saturating_add(1);
                if let Some(slot) = self.arrival_of.get_mut(request as usize) {
                    *slot = self.now;
                }
                let accepted = match self.scenario.queue.capacity {
                    Some(capacity) => (self.waiting.len() as u32) < capacity,
                    None => true,
                };
                if accepted {
                    self.waiting.push_back(WaitingRequest { request });
                } else {
                    self.rejected = self.rejected.saturating_add(1);
                }
                self.dispatch();
            }
            EventKind::ServiceStart { request, server } => {
                let jitter = self.rng.range_inclusive(0, self.scenario.service.jitter_ms);
                let duration = self.scenario.service.service_ms.saturating_add(jitter);
                let end = self.now.saturating_add(duration);
                if let Some(slot) = self.servers_free_at.get_mut(server) {
                    *slot = end;
                }
                if let Some(slot) = self.busy_since.get_mut(server) {
                    *slot = Some(self.now);
                }
                self.schedule(end, EventKind::ServiceEnd { request, server });
            }
            EventKind::ServiceEnd { request, server } => {
                if let Some(start) = self.busy_since.get_mut(server).and_then(Option::take) {
                    self.busy_ms = self.busy_ms.saturating_add(self.now.since(start));
                }
                self.completed = self.completed.saturating_add(1);
                if let Some(arrived) = self.arrival_of.get(request as usize) {
                    self.latency_samples.push(self.now.since(*arrived));
                }
                self.dispatch();
            }
        }
    }
}

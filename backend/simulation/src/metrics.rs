//! Metrics derived from processed events.
//!
//! Every number here comes from an event the engine actually processed. Denominators are explicit, and an
//! empty sample set is reported as unavailable rather than as zero.

use serde::Serialize;

/// Latency statistics over completed requests.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, schemars::JsonSchema)]
#[serde(tag = "status", rename_all = "snake_case")]
pub enum LatencyStats {
    /// No request completed inside the covered window, so no sample exists.
    Unavailable,
    /// Nearest-rank statistics over the completed requests.
    Available {
        /// Number of samples.
        count: u64,
        /// Smallest observed latency.
        min_ms: u64,
        /// Nearest-rank median.
        median_ms: u64,
        /// Nearest-rank 95th percentile.
        p95_ms: u64,
        /// Nearest-rank 99th percentile: one request in a hundred is slower.
        #[serde(default)]
        p99_ms: u64,
        /// Nearest-rank 99.9th percentile: one request in a thousand is slower.
        #[serde(default)]
        p999_ms: u64,
        /// Largest observed latency.
        max_ms: u64,
    },
}

/// Returns the nearest-rank value for `numerator / denominator` of a sorted, non-empty slice.
fn nearest_rank(sorted: &[u64], numerator: u64, denominator: u64) -> u64 {
    let count = sorted.len() as u64;
    let index = (numerator * count).div_ceil(denominator).saturating_sub(1);
    let index = usize::try_from(index).unwrap_or(0).min(sorted.len() - 1);
    sorted[index]
}

impl LatencyStats {
    /// Builds statistics from raw latency samples.
    pub fn from_samples(mut samples: Vec<u64>) -> Self {
        if samples.is_empty() {
            return Self::Unavailable;
        }
        samples.sort_unstable();
        Self::Available {
            count: samples.len() as u64,
            min_ms: samples[0],
            median_ms: nearest_rank(&samples, 1, 2),
            p95_ms: nearest_rank(&samples, 95, 100),
            p99_ms: nearest_rank(&samples, 99, 100),
            p999_ms: nearest_rank(&samples, 999, 1000),
            max_ms: samples[samples.len() - 1],
        }
    }

    /// Number of samples, which is zero when unavailable.
    pub fn count(&self) -> u64 {
        match self {
            Self::Unavailable => 0,
            Self::Available { count, .. } => *count,
        }
    }
}

/// Why a run stopped.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, schemars::JsonSchema)]
#[serde(rename_all = "snake_case")]
pub enum StopReason {
    /// The next scheduled event lies beyond the planned window.
    DurationReached,
    /// Every scheduled event was processed before the window ended.
    Drained,
    /// `limits.max_events` was reached.
    EventBudgetExhausted,
    /// `limits.max_sim_time_ms` was reached.
    TimeBudgetExhausted,
    /// The caller cancelled the run.
    Cancelled,
    /// A network run stopped at a declared work bound instead of at a time bound.
    ///
    /// The network engine raises this when the scheduler's sequence space or the modelled routing
    /// depth would otherwise be exceeded, so the bound is reported rather than silently clamped. The
    /// single-station engine never raises it.
    Bounded,
}

/// Everything a run reports. All values derive from processed events.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Metrics {
    /// Scenario identifier echoed from the inputs.
    pub scenario_id: String,
    /// Graph revision the run was executed against, echoed for provenance.
    pub graph_revision: String,
    /// Engine model version.
    pub model_version: &'static str,
    /// Seed that produced the run.
    pub seed: u64,
    /// Planned window in milliseconds.
    pub planned_duration_ms: u64,
    /// Window actually covered: the planned window when it was reached, otherwise the elapsed simulated
    /// time at the stop. Utilisation and any rate use this denominator.
    pub covered_ms: u64,
    /// Requests that entered the system.
    pub arrivals: u64,
    /// Requests that finished service.
    pub completed: u64,
    /// Requests refused because the queue was full.
    pub rejected: u64,
    /// Requests still in the system when the run stopped.
    pub in_system: u64,
    /// Events processed.
    pub events_processed: u64,
    /// Total server time occupied by requests, in milliseconds, **including any service still in
    /// progress at the observation boundary**, clipped to that boundary.
    ///
    /// Completed-request latency excludes unfinished requests; utilisation does not, because an
    /// occupied server is occupied whether or not the request finished inside the window.
    pub busy_ms: u64,
    /// Server time available over the covered window: `servers * covered_ms`.
    pub capacity_ms: u64,
    /// Busy time over capacity in whole per-mille, truncated. `None` when capacity is zero.
    pub utilisation_permille: Option<u32>,
    /// Latency over completed requests.
    pub latency: LatencyStats,
    /// Why the run stopped, or `None` while it is still running.
    ///
    /// A running report observes only up to its last processed event, so its numbers are partial by
    /// construction. Use [`Metrics::is_final`] before presenting a result as a completed run.
    pub stop: Option<StopReason>,
}

impl Metrics {
    /// Reports whether this is a final report rather than a running snapshot.
    pub fn is_final(&self) -> bool {
        self.stop.is_some()
    }

    /// Reports whether every request is accounted for.
    ///
    /// The identity is `arrivals == completed + rejected + in_system`. A run that violates it has lost or
    /// invented requests and must not be trusted.
    pub fn conservation_holds(&self) -> bool {
        self.arrivals == self.completed + self.rejected + self.in_system
    }
}

#[cfg(test)]
mod tests {
    use super::{LatencyStats, nearest_rank};

    #[test]
    fn empty_samples_are_unavailable_not_zero() {
        assert_eq!(
            LatencyStats::from_samples(Vec::new()),
            LatencyStats::Unavailable
        );
        assert_eq!(LatencyStats::from_samples(Vec::new()).count(), 0);
    }

    #[test]
    fn uses_nearest_rank_percentiles() {
        let stats = LatencyStats::from_samples(vec![580, 260, 420]);
        assert_eq!(
            stats,
            LatencyStats::Available {
                count: 3,
                min_ms: 260,
                median_ms: 420,
                p95_ms: 580,
                p99_ms: 580,
                p999_ms: 580,
                max_ms: 580,
            }
        );
    }

    #[test]
    fn nearest_rank_edges() {
        let sorted = [10, 20, 30, 40, 50, 60, 70];
        assert_eq!(nearest_rank(&sorted, 1, 2), 40);
        assert_eq!(nearest_rank(&sorted, 95, 100), 70);
        assert_eq!(nearest_rank(&sorted, 1, 100), 10);
        assert_eq!(nearest_rank(&sorted, 100, 100), 70);
        assert_eq!(nearest_rank(&[7], 95, 100), 7);
    }
}

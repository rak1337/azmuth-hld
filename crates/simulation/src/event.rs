//! Simulated time and scheduler events.
//!
//! Simulated time is whole milliseconds in an integer newtype. No floating-point value ever enters event
//! generation, ordering or scheduling, so a replay cannot drift between platforms.

use std::cmp::Ordering;
use std::fmt;

/// Simulated time in whole milliseconds since the start of the run.
#[derive(Debug, Clone, Copy, PartialEq, Eq, PartialOrd, Ord, Hash, Default)]
pub struct SimTime(u64);

impl SimTime {
    /// The start of a run.
    pub const ZERO: Self = Self(0);

    /// Builds a time from whole milliseconds.
    pub const fn from_millis(millis: u64) -> Self {
        Self(millis)
    }

    /// Returns whole milliseconds.
    pub const fn millis(self) -> u64 {
        self.0
    }

    /// Adds milliseconds, saturating instead of wrapping.
    pub const fn saturating_add(self, millis: u64) -> Self {
        Self(self.0.saturating_add(millis))
    }

    /// Returns the elapsed milliseconds since `earlier`, or zero if `earlier` is later.
    pub const fn since(self, earlier: Self) -> u64 {
        self.0.saturating_sub(earlier.0)
    }
}

impl fmt::Display for SimTime {
    fn fmt(&self, formatter: &mut fmt::Formatter<'_>) -> fmt::Result {
        write!(formatter, "{}ms", self.0)
    }
}

/// What a scheduled event represents.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum EventKind {
    /// A request enters the system.
    Arrival {
        /// Zero-based request identifier, in arrival order.
        request: u64,
    },
    /// A request begins service.
    ServiceStart {
        /// Request identifier.
        request: u64,
        /// Index of the server handling the request.
        server: usize,
    },
    /// A request finishes service.
    ServiceEnd {
        /// Request identifier.
        request: u64,
        /// Index of the server that handled the request.
        server: usize,
    },
}

/// A scheduled event.
///
/// Ordering is strictly `(time, sequence)`. `sequence` is assigned when the event is scheduled, which
/// makes ties deterministic: arrivals are scheduled when the engine is created, so at an equal timestamp
/// an arrival outruns a completion that was scheduled later.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct Event {
    /// Simulated time at which the event occurs.
    pub time: SimTime,
    /// Monotonic scheduling order, used only to break ties at the same time.
    pub sequence: u64,
    /// What happens.
    pub kind: EventKind,
}

impl Ord for Event {
    fn cmp(&self, other: &Self) -> Ordering {
        (self.time, self.sequence).cmp(&(other.time, other.sequence))
    }
}

impl PartialOrd for Event {
    fn partial_cmp(&self, other: &Self) -> Option<Ordering> {
        Some(self.cmp(other))
    }
}

#[cfg(test)]
mod tests {
    use super::{Event, EventKind, SimTime};

    #[test]
    fn orders_by_time_then_sequence() {
        let early = Event {
            time: SimTime::from_millis(10),
            sequence: 9,
            kind: EventKind::Arrival { request: 0 },
        };
        let late_same_time = Event {
            time: SimTime::from_millis(10),
            sequence: 10,
            kind: EventKind::Arrival { request: 1 },
        };
        let later = Event {
            time: SimTime::from_millis(11),
            sequence: 0,
            kind: EventKind::Arrival { request: 2 },
        };
        assert!(early < late_same_time);
        assert!(late_same_time < later);
    }

    #[test]
    fn elapsed_time_never_goes_backwards() {
        let start = SimTime::from_millis(5);
        let end = SimTime::from_millis(12);
        assert_eq!(end.since(start), 7);
        assert_eq!(start.since(end), 0);
    }
}

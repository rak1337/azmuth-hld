//! Caller-boundary circuit state. No clock or scheduler is owned here.
use schemars::JsonSchema;
use serde::Serialize;

/// Circuit state at the observation boundary.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, JsonSchema)]
#[serde(rename_all = "snake_case")]
pub enum CircuitPhase {
    /// Calls are admitted normally.
    Closed,
    /// Calls are skipped until cooldown ends.
    Open,
    /// One recovery probe is allowed or already in flight.
    HalfOpen,
}
/// Full-state evidence for one participating caller/dependency boundary.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, JsonSchema)]
pub struct CircuitMetrics {
    /// Calling component.
    pub caller: String,
    /// Guarded dependency.
    pub dependency: String,
    /// State at the observation boundary.
    pub phase: CircuitPhase,
    /// Observed consecutive failures retained by the circuit.
    pub consecutive_failures: u32,
    /// Calls actually skipped by the guard.
    pub blocked_calls: u64,
    /// Recovery probes actually admitted.
    pub probe_calls: u64,
    /// Whether a probe still owns the half-open slot.
    pub probe_in_flight: bool,
    /// Remaining cooldown; absent for closed or half-open circuits.
    pub retry_after_ms: Option<u64>,
}
#[derive(Debug, Clone)]
pub(crate) struct Breaker {
    epoch: u64,
    threshold: u16,
    cooldown: u64,
    failures: u32,
    until: Option<u64>,
    pub(crate) probe: Option<u64>,
    blocked: u64,
    probes: u64,
}
impl Breaker {
    pub(crate) fn new(threshold: u16, cooldown: u64) -> Self {
        Self {
            epoch: 0,
            threshold,
            cooldown,
            failures: 0,
            until: None,
            probe: None,
            blocked: 0,
            probes: 0,
        }
    }
    pub(crate) fn allows(&mut self, now: u64, token: u64) -> bool {
        if self.until.is_some_and(|until| now < until) || self.probe.is_some() {
            self.blocked += 1;
            return false;
        }
        if self.until.is_some() {
            self.probe = Some(token);
            self.probes += 1;
        }
        true
    }
    pub(crate) fn epoch(&self) -> u64 {
        self.epoch
    }
    pub(crate) fn failure(&mut self, now: u64, token: u64, epoch: u64) {
        if epoch != self.epoch {
            return;
        }
        if self.until.is_some() && self.probe != Some(token) {
            return;
        }
        self.failures = self.failures.saturating_add(1);
        if self.probe == Some(token) || self.failures >= u32::from(self.threshold) {
            self.until = Some(now.saturating_add(self.cooldown));
            self.probe = None;
            self.epoch += 1;
        }
    }
    pub(crate) fn success(&mut self, token: u64, epoch: u64) {
        if epoch != self.epoch {
            return;
        }
        if self.until.is_none() || self.probe == Some(token) {
            if self.probe == Some(token) {
                self.epoch += 1;
            }
            self.failures = 0;
            self.until = None;
            self.probe = None;
        }
    }
    pub(crate) fn metrics(&self, now: u64, caller: String, dependency: String) -> CircuitMetrics {
        CircuitMetrics {
            caller,
            dependency,
            phase: match self.until {
                None => CircuitPhase::Closed,
                Some(until) if now < until => CircuitPhase::Open,
                Some(_) => CircuitPhase::HalfOpen,
            },
            consecutive_failures: self.failures,
            blocked_calls: self.blocked,
            probe_calls: self.probes,
            probe_in_flight: self.probe.is_some(),
            retry_after_ms: self
                .until
                .filter(|&until| now < until)
                .map(|until| until - now),
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn cooldown_admits_one_probe_and_only_that_probe_can_close() {
        let mut breaker = Breaker::new(2, 10);
        assert!(breaker.allows(0, 1));
        breaker.failure(1, 1, 0);
        assert!(breaker.allows(1, 2));
        breaker.failure(2, 2, 0);
        assert!(!breaker.allows(3, 3));
        assert!(breaker.allows(12, 4));
        assert!(!breaker.allows(12, 5));
        breaker.success(2, 0);
        assert_eq!(breaker.probe, Some(4));
        breaker.success(4, 1);
        breaker.failure(13, 2, 0);
        assert!(breaker.allows(13, 6));
        let metrics = breaker.metrics(13, "a".into(), "b".into());
        assert_eq!(metrics.phase, CircuitPhase::Closed);
        assert_eq!(metrics.blocked_calls, 2);
        assert_eq!(metrics.probe_calls, 1);
    }
}

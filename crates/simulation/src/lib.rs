//! VisuLog deterministic discrete-event simulation semantics.
//!
//! BOOT-001 creates the crate skeleton only. The event scheduler, model definitions and metrics are
//! owned by SIM-001 / M0.5 and must be reviewed before implementation (ADR-0004).
//!
//! This crate must stay pure: no wall clock, network, storage or UI dependency.

/// Reports the domain contract version this crate was compiled against.
///
/// Bootstrap wiring only: it proves the crate dependency edge compiles. It is not a model, a metric
/// or a simulated quantity, and must not be used as a result.
pub fn domain_contract_version() -> &'static str {
    visulog_domain::CONTRACT_VERSION
}

#[cfg(test)]
mod tests {
    #[test]
    fn simulation_builds_against_the_domain_contract() {
        assert_eq!(super::domain_contract_version(), "0.0.0-draft");
    }
}

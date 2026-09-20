//! VisuLog domain semantics: System Graph types, validation and simulation-independent rules.
//!
//! BOOT-001 creates the crate skeleton only. The versioned System Graph contract, its validation
//! rules and serialization are owned by GRAPH-001 / M0.2 and must be reviewed before implementation.
//! Do not add graph types, wire formats or validation rules here without that review.
//!
//! This crate must stay free of framework, transport and storage dependencies (ADR-0003).

/// Bootstrap marker for the semantic contract this crate is prepared to implement.
///
/// This is **not** an approved wire-contract version. It identifies that no graph contract exists
/// yet and must remain `-draft` until GRAPH-001 is reviewed and accepted.
pub const CONTRACT_VERSION: &str = "0.0.0-draft";

#[cfg(test)]
mod tests {
    use super::CONTRACT_VERSION;

    #[test]
    fn no_approved_graph_contract_exists_yet() {
        assert_eq!(
            CONTRACT_VERSION, "0.0.0-draft",
            "a real contract version requires the reviewed GRAPH-001 decision"
        );
    }
}

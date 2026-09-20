//! The versioned report returned by the semantic validation boundary.
//!
//! This is a **transport contract**, not part of the System Graph document contract. It carries its own
//! `report_version`, so changing the report shape never forces a graph `schema_version` change, and a
//! document's `schema_version` can never be confused with the version of the response carrying it.
//!
//! It lives in the domain crate for one reason: so it goes through the same generator chain as the graph
//! contract (`schemars` → committed JSON Schema → generated TypeScript → drift checks). A report shape
//! handwritten in the API and again in the browser is exactly the divergence ADR-0003 forbids.

use schemars::JsonSchema;
use serde::{Deserialize, Serialize};

use crate::error::{ErrorCode, GraphError};

/// Version of the validation report contract.
pub const REPORT_VERSION: &str = "0.1.0";

/// What the boundary decided about a submitted document.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
#[serde(rename_all = "snake_case")]
pub enum ValidationOutcome {
    /// The document parsed and satisfied every rule.
    Valid,
    /// The document parsed but failed at least one rule; `errors` explains each failure.
    Invalid,
    /// The body could not be read as a System Graph document, so no rule could run.
    ///
    /// This is deliberately distinct from `Invalid`: "we rejected your graph" and "we could not read
    /// your request" are different answers, and collapsing them would hide a client-side defect.
    Unparseable,
}

/// The result of validating one document.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
#[serde(deny_unknown_fields)]
pub struct ValidationReport {
    /// Version of this report contract.
    pub report_version: String,
    /// `schema_version` read from the submitted document, or `None` when it could not be read.
    pub contract_version_seen: Option<String>,
    /// What the boundary decided.
    pub outcome: ValidationOutcome,
    /// Every failure in deterministic order. Empty exactly when the outcome is `Valid`.
    ///
    /// Messages name a rule, a document path and, where safe, an identifier. They never carry field
    /// values, imported text or secrets.
    pub errors: Vec<GraphError>,
}

impl ValidationReport {
    /// Reports a document that satisfied every rule.
    pub fn valid(contract_version_seen: impl Into<String>) -> Self {
        Self {
            report_version: REPORT_VERSION.to_owned(),
            contract_version_seen: Some(contract_version_seen.into()),
            outcome: ValidationOutcome::Valid,
            errors: Vec::new(),
        }
    }

    /// Reports a document that parsed but failed validation.
    pub fn invalid(contract_version_seen: impl Into<String>, errors: Vec<GraphError>) -> Self {
        Self {
            report_version: REPORT_VERSION.to_owned(),
            contract_version_seen: Some(contract_version_seen.into()),
            outcome: ValidationOutcome::Invalid,
            errors,
        }
    }

    /// Reports a body that could not be read as a document.
    ///
    /// The message states where reading stopped. It never repeats the body, because a parse failure can
    /// occur anywhere in untrusted input.
    pub fn unparseable(message: impl Into<String>) -> Self {
        Self {
            report_version: REPORT_VERSION.to_owned(),
            contract_version_seen: None,
            outcome: ValidationOutcome::Unparseable,
            errors: vec![GraphError::new(ErrorCode::MalformedDocument, "/", message)],
        }
    }

    /// Reports whether the document satisfied every rule.
    pub fn is_valid(&self) -> bool {
        matches!(self.outcome, ValidationOutcome::Valid)
    }
}

#[cfg(test)]
mod tests {
    use super::{REPORT_VERSION, ValidationOutcome, ValidationReport};
    use crate::error::{ErrorCode, GraphError};

    #[test]
    fn a_valid_report_carries_no_errors() {
        let report = ValidationReport::valid("0.1.0");

        assert!(report.is_valid());
        assert_eq!(report.outcome, ValidationOutcome::Valid);
        assert!(report.errors.is_empty());
        assert_eq!(report.report_version, REPORT_VERSION);
        assert_eq!(report.contract_version_seen.as_deref(), Some("0.1.0"));
    }

    #[test]
    fn an_invalid_report_carries_every_error() {
        let report = ValidationReport::invalid(
            "0.1.0",
            vec![GraphError::new(
                ErrorCode::DuplicateId,
                "/nodes/1/id",
                "duplicate",
            )],
        );

        assert!(!report.is_valid());
        assert_eq!(report.outcome, ValidationOutcome::Invalid);
        assert_eq!(report.errors.len(), 1);
    }

    #[test]
    fn an_unparseable_report_has_no_seen_version_and_a_malformed_code() {
        let report = ValidationReport::unparseable("could not be read (line 3, column 1)");

        assert!(!report.is_valid());
        assert_eq!(report.outcome, ValidationOutcome::Unparseable);
        assert_eq!(report.contract_version_seen, None);
        assert_eq!(report.errors.len(), 1);
        assert_eq!(report.errors[0].code, ErrorCode::MalformedDocument);
    }

    #[test]
    fn reports_round_trip_through_json() {
        let report = ValidationReport::invalid(
            "0.1.0",
            vec![GraphError::with_id(
                ErrorCode::DanglingEdge,
                "/edges/0/target",
                "target does not name a node",
                "db-missing",
            )],
        );

        let encoded = serde_json::to_string(&report).expect("serializes");
        let decoded: ValidationReport = serde_json::from_str(&encoded).expect("deserializes");
        assert_eq!(decoded, report);
    }
}

//! Validation error shape. Read by no validator logic that could leak source content.

use std::fmt;

use schemars::JsonSchema;
use serde::{Deserialize, Serialize};

/// Closed set of validation failure codes.
///
/// The set is deliberately closed: adding a code is a contract change, because browsers may switch on
/// it. Codes are stable identifiers; messages are not.
#[derive(
    Debug, Clone, Copy, PartialEq, Eq, PartialOrd, Ord, Hash, Serialize, Deserialize, JsonSchema,
)]
#[serde(rename_all = "SCREAMING_SNAKE_CASE")]
pub enum ErrorCode {
    /// An identifier is empty, too long, or not printable ASCII.
    InvalidId,
    /// `schema_version` is not `major.minor.patch`.
    InvalidSchemaVersion,
    /// The document's major version is not implemented by this crate.
    UnknownMajorVersion,
    /// A node or edge identifier appears twice in its collection.
    DuplicateId,
    /// An edge endpoint does not name an existing node.
    DanglingEdge,
    /// A `parent_id` does not name an existing node.
    MissingParent,
    /// Containment (`parent_id`) references form a cycle.
    ContainmentCycle,
    /// Containment nesting exceeds [`crate::MAX_NESTING_DEPTH`].
    NestingTooDeep,
    /// The document has more nodes than [`crate::MAX_NODES`].
    TooManyNodes,
    /// The document has more edges than [`crate::MAX_EDGES`].
    TooManyEdges,
    /// A relationship is not permitted between those node kinds.
    InvalidRelationshipMatrix,
    /// A configuration field is not valid for the node's kind.
    ConfigKindMismatch,
    /// A numeric value is outside its declared bound or unit.
    InvalidUnitOrRange,
    /// A label is empty, too long, or only whitespace.
    InvalidLabel,
    /// A provenance or source reference is empty or too long.
    InvalidReference,
    /// The request body could not be read as a System Graph document.
    ///
    /// Produced only by the validation boundary, never by [`crate::validate`], which is handed an
    /// already-parsed graph and therefore cannot fail for this reason.
    MalformedDocument,
}

/// A single actionable validation failure.
///
/// Messages never contain source content, credentials or imported text; they name the rule and the
/// document location only.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
#[serde(deny_unknown_fields)]
pub struct GraphError {
    /// Stable failure code.
    pub code: ErrorCode,
    /// Document location, for example `/nodes/3/parent_id`.
    pub path: String,
    /// Human-readable explanation of the rule that failed.
    pub message: String,
    /// Offending identifier when it is safe to echo.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub offending_id: Option<String>,
}

impl GraphError {
    /// Builds an error without an identifier.
    pub fn new(code: ErrorCode, path: impl Into<String>, message: impl Into<String>) -> Self {
        Self {
            code,
            path: path.into(),
            message: message.into(),
            offending_id: None,
        }
    }

    /// Builds an error that echoes the offending identifier.
    pub fn with_id(
        code: ErrorCode,
        path: impl Into<String>,
        message: impl Into<String>,
        offending_id: impl Into<String>,
    ) -> Self {
        Self {
            code,
            path: path.into(),
            message: message.into(),
            offending_id: Some(offending_id.into()),
        }
    }
}

/// Reason an identifier was rejected before it could reach a document.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct IdError {
    /// Explanation of the rejected identifier.
    pub reason: &'static str,
}

impl fmt::Display for IdError {
    fn fmt(&self, formatter: &mut fmt::Formatter<'_>) -> fmt::Result {
        formatter.write_str(self.reason)
    }
}

impl std::error::Error for IdError {}

/// Orders errors deterministically so tests and browser messages stay stable.
pub(crate) fn sort_errors(errors: &mut Vec<GraphError>) {
    errors.sort_by(|left, right| {
        (left.path.as_str(), left.code, left.offending_id.as_deref()).cmp(&(
            right.path.as_str(),
            right.code,
            right.offending_id.as_deref(),
        ))
    });
    errors.dedup();
}

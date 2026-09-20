//! Provenance records. DESIGN, SIMULATED and LIVE sources stay distinguishable.

use schemars::JsonSchema;
use serde::{Deserialize, Serialize};

/// Maximum length of a source reference in bytes.
pub const MAX_REFERENCE_BYTES: usize = 2048;

/// How a source record was obtained.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
#[serde(rename_all = "snake_case")]
pub enum SourceKind {
    /// Stated by a person.
    Human,
    /// Taken from a document.
    Document,
    /// Imported from a file or system.
    Import,
    /// Produced by a simulation run.
    Simulation,
    /// Observed from a running system.
    Measured,
}

/// Pointer to one source record.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
#[serde(deny_unknown_fields)]
pub struct SourceRef {
    /// How the source was obtained.
    pub kind: SourceKind,
    /// URL, path or identifier. Never contains secrets.
    pub reference: String,
    /// Optional human title.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub title: Option<String>,
    /// Optional access date. Absent means unknown, not today.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub accessed: Option<String>,
}

/// Provenance attached to a graph or a node.
#[derive(Debug, Clone, PartialEq, Eq, Default, Serialize, Deserialize, JsonSchema)]
#[serde(deny_unknown_fields)]
pub struct Provenance {
    /// Source records backing this document.
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub sources: Vec<SourceRef>,
    /// Optional free-text note.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub note: Option<String>,
    /// Optional recording date. Absent means unknown.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub recorded_at: Option<String>,
}

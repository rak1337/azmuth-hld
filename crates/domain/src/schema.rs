//! JSON Schema emission for the committed contract artifact.

use schemars::schema_for;

use crate::graph::Graph;

/// Generates the JSON Schema that describes the v0 System Graph contract.
///
/// The committed artifact lives at
/// `packages/contracts/schema/system-graph-0.1.0.schema.json` and is regenerated with
/// `cargo run -p visulog-domain --example export_schema`.
pub fn json_schema() -> serde_json::Value {
    serde_json::to_value(schema_for!(Graph)).expect("schema serializes to JSON")
}

//! JSON Schema emission for the committed contract artifact.
//!
//! The structural schema is derived from the Rust types by `schemars`. Constraints that `schemars`
//! cannot infer from the types, but the validator does enforce, are injected here **from the same
//! constants and rule functions the validator uses** — identifier shape and length, the version
//! pattern, collection maxima, numeric bounds, text lengths and the per-kind configuration key sets.
//! Nothing is transcribed by hand, so the artifact cannot drift from the Rust rules it describes.
//!
//! What deliberately cannot be expressed here, and is therefore enforced only by [`crate::validate`]:
//! duplicate identifiers, dangling edge endpoints, missing parents, containment cycles, and the
//! relationship matrix — which depends on the kinds of the *referenced* nodes and is referential rather
//! than local. A consumer must never treat schema acceptance as semantic validity.
//!
//! Regenerate with `cargo run -p azmuth-hld-domain --example export_schema`.

use schemars::schema_for;
use serde_json::{Map, Value, json};

use crate::config::{
    MAX_BACKOFF_MS, MAX_CONCURRENCY, MAX_REPLICAS, MAX_RETRIES, MAX_TIMEOUT_MS, NodeConfiguration,
};
use crate::graph::{Graph, MAX_EDGES, MAX_LABEL_BYTES, MAX_NODES, SUPPORTED_MAJOR};
use crate::ids::MAX_ID_BYTES;
use crate::kinds::NodeKind;
use crate::provenance::MAX_REFERENCE_BYTES;

/// Every configuration key the flat configuration struct can carry.
const CONFIGURATION_KEYS: [&str; 6] = [
    "replicas",
    "concurrency",
    "engine",
    "eviction",
    "ordering",
    "algorithm",
];

/// Generates the JSON Schema that describes the v0 System Graph contract.
pub fn json_schema() -> Value {
    let mut schema = serde_json::to_value(schema_for!(Graph)).expect("schema serializes to JSON");
    inject_identifier_constraints(&mut schema);
    inject_version_constraint(&mut schema);
    inject_collection_limits(&mut schema);
    inject_text_constraints(&mut schema);
    inject_numeric_bounds(&mut schema);
    inject_configuration_kind_rules(&mut schema);
    schema
}

/// Generates the JSON Schema for the validation report contract.
///
/// The report carries no identifiers, labels or bounds of its own, so it needs no derived constraint
/// injection. Its embedded `GraphError` and `ErrorCode` definitions come from the same Rust types the
/// graph contract uses, so the two artifacts cannot disagree about the error shape.
pub fn validation_report_schema() -> Value {
    serde_json::to_value(schema_for!(crate::report::ValidationReport))
        .expect("report schema serializes to JSON")
}

/// Printable ASCII without spaces or control characters, bounded in length.
fn identifier_pattern() -> String {
    format!("^[!-~]{{1,{MAX_ID_BYTES}}}$")
}

fn expect_object<'a>(value: &'a mut Value, what: &str) -> &'a mut Map<String, Value> {
    value
        .as_object_mut()
        .unwrap_or_else(|| panic!("{what} must be an object in the generated schema"))
}

fn definition<'a>(schema: &'a mut Value, name: &str) -> &'a mut Map<String, Value> {
    let value = &mut schema["$defs"][name];
    expect_object(value, &format!("$defs.{name}"))
}

fn property<'a>(schema: &'a mut Value, name: &str) -> &'a mut Map<String, Value> {
    let value = &mut schema["properties"][name];
    expect_object(value, &format!("properties.{name}"))
}

fn definition_property<'a>(
    schema: &'a mut Value,
    definition_name: &str,
    property_name: &str,
) -> &'a mut Map<String, Value> {
    let value = &mut schema["$defs"][definition_name]["properties"][property_name];
    expect_object(
        value,
        &format!("$defs.{definition_name}.properties.{property_name}"),
    )
}

fn apply_identifier(object: &mut Map<String, Value>) {
    object.insert("pattern".to_owned(), Value::String(identifier_pattern()));
    object.insert("minLength".to_owned(), json!(1));
    object.insert("maxLength".to_owned(), json!(MAX_ID_BYTES));
}

fn inject_identifier_constraints(schema: &mut Value) {
    for name in ["GraphId", "NodeId", "EdgeId"] {
        apply_identifier(definition(schema, name));
    }
    apply_identifier(property(schema, "revision"));
}

fn inject_version_constraint(schema: &mut Value) {
    let version = property(schema, "schema_version");
    version.insert(
        "pattern".to_owned(),
        Value::String(format!("^{SUPPORTED_MAJOR}\\.[0-9]+\\.[0-9]+$")),
    );
}

fn inject_collection_limits(schema: &mut Value) {
    property(schema, "nodes").insert("maxItems".to_owned(), json!(MAX_NODES));
    property(schema, "edges").insert("maxItems".to_owned(), json!(MAX_EDGES));
}

/// Requires at least one non-whitespace character, matching the validator's `trim().is_empty()` rule.
fn apply_text(object: &mut Map<String, Value>, max_length: usize) {
    object.insert("minLength".to_owned(), json!(1));
    object.insert("maxLength".to_owned(), json!(max_length));
    object.insert("pattern".to_owned(), Value::String("\\S".to_owned()));
}

fn inject_text_constraints(schema: &mut Value) {
    apply_text(
        definition_property(schema, "Node", "label"),
        MAX_LABEL_BYTES,
    );
    apply_text(
        definition_property(schema, "SourceRef", "reference"),
        MAX_REFERENCE_BYTES,
    );
}

fn apply_bounds(object: &mut Map<String, Value>, minimum: Option<u64>, maximum: Option<u64>) {
    if let Some(minimum) = minimum {
        object.insert("minimum".to_owned(), json!(minimum));
    }
    if let Some(maximum) = maximum {
        object.insert("maximum".to_owned(), json!(maximum));
    }
}

fn inject_numeric_bounds(schema: &mut Value) {
    let replicas = definition_property(schema, "NodeConfiguration", "replicas");
    apply_bounds(replicas, Some(1), Some(u64::from(MAX_REPLICAS)));

    let node_concurrency = definition_property(schema, "NodeConfiguration", "concurrency");
    apply_bounds(node_concurrency, Some(1), Some(u64::from(MAX_CONCURRENCY)));

    let timeout = definition_property(schema, "EdgeBehavior", "timeout_ms");
    apply_bounds(timeout, Some(1), Some(u64::from(MAX_TIMEOUT_MS)));

    let retries = definition_property(schema, "EdgeBehavior", "retries");
    apply_bounds(retries, None, Some(u64::from(MAX_RETRIES)));

    let backoff = definition_property(schema, "EdgeBehavior", "backoff_ms");
    apply_bounds(backoff, None, Some(u64::from(MAX_BACKOFF_MS)));

    let edge_concurrency = definition_property(schema, "EdgeBehavior", "concurrency");
    apply_bounds(edge_concurrency, Some(1), Some(u64::from(MAX_CONCURRENCY)));
}

/// Constrains each node kind to its permitted configuration keys.
///
/// A key that is not permitted for the kind must be absent or explicitly `null`, which matches the
/// validator's rule that `null` means absent. The rule set is built from
/// [`NodeConfiguration::permitted_keys`], so adding a kind or a key updates the schema automatically.
fn inject_configuration_kind_rules(schema: &mut Value) {
    let mut rules = Vec::new();
    for kind in NodeKind::ALL {
        let permitted = NodeConfiguration::permitted_keys(kind);
        let mut properties = Map::new();
        for key in CONFIGURATION_KEYS {
            if !permitted.contains(&key) {
                properties.insert(key.to_owned(), json!({ "type": "null" }));
            }
        }
        if properties.is_empty() {
            continue;
        }
        rules.push(json!({
            "if": {
                "properties": { "kind": { "const": kind.as_str() } },
                "required": ["kind"]
            },
            "then": {
                "properties": {
                    "configuration": { "properties": Value::Object(properties) }
                }
            }
        }));
    }
    definition(schema, "Node").insert("allOf".to_owned(), Value::Array(rules));
}

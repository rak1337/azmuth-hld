//! Export the simulate and capacity response schemas used to generate the browser's response types.
//!
//! The schemas describe what the engine serializes, so a field it skips when empty is optional and an
//! `Option` it always writes is required and nullable. An optional field is only ever skipped, never
//! written as `null`, so its `null` alternative is dropped. `--check` compares instead of writing, for CI.
use std::path::PathBuf;

use schemars::{Schema, SchemaGenerator, generate::SchemaSettings};
use serde_json::Value;

/// Drop `null` from every property its object does not require: serde skips that field rather than
/// writing `null`, so a reader of this response never sees one there.
fn skipped_is_absent(value: &mut Value) {
    match value {
        Value::Object(object) => {
            let required: Vec<String> = object
                .get("required")
                .and_then(Value::as_array)
                .map(|names| {
                    names
                        .iter()
                        .filter_map(|name| name.as_str().map(str::to_owned))
                        .collect()
                })
                .unwrap_or_default();
            if let Some(Value::Object(properties)) = object.get_mut("properties") {
                for (name, property) in properties.iter_mut() {
                    if !required.contains(name) {
                        drop_null(property);
                    }
                }
            }
            object.values_mut().for_each(skipped_is_absent);
        }
        Value::Array(items) => items.iter_mut().for_each(skipped_is_absent),
        _ => {}
    }
}

fn drop_null(property: &mut Value) {
    let Value::Object(object) = property else {
        return;
    };
    if let Some(Value::Array(types)) = object.get_mut("type") {
        types.retain(|kind| kind != "null");
        if types.len() == 1 {
            let only = types.remove(0);
            object.insert("type".into(), only);
        }
    }
    for key in ["anyOf", "oneOf"] {
        if let Some(Value::Array(variants)) = object.get_mut(key) {
            variants.retain(|variant| variant.get("type").and_then(Value::as_str) != Some("null"));
            if variants.len() == 1 {
                let only = variants.remove(0);
                object.remove(key);
                if let Value::Object(inner) = only {
                    object.extend(inner);
                }
            }
        }
    }
}

fn main() {
    let generator = || SchemaGenerator::new(SchemaSettings::draft2020_12().for_serialize());
    let schemas: [(&str, Schema); 2] = [
        (
            "simulation-response-0.1.0.schema.json",
            generator().into_root_schema_for::<azmuth_hld_engine::simulate::SimulationResponse>(),
        ),
        (
            "capacity-response-0.1.0.schema.json",
            generator().into_root_schema_for::<azmuth_hld_engine::capacity::CapacityResponse>(),
        ),
    ];
    let check = std::env::args().any(|arg| arg == "--check");
    for (name, schema) in schemas {
        let mut value = schema.to_value();
        skipped_is_absent(&mut value);
        let contents = format!(
            "{}\n",
            serde_json::to_string_pretty(&value).expect("schema JSON")
        );
        let path = PathBuf::from(env!("CARGO_MANIFEST_DIR"))
            .join("../../shared/contracts/schema")
            .join(name);
        if check {
            assert_eq!(
                std::fs::read_to_string(&path).expect("committed schema"),
                contents,
                "{name} is stale; regenerate it with `cargo run -p azmuth-hld-engine --example export_response_schema`"
            );
        } else {
            std::fs::write(&path, contents).expect("write schema");
        }
    }
}

//! Browser entry points for the canonical Rust engine.
use azmuth_hld_domain::{Graph, MAX_DOCUMENT_BYTES, ValidationReport, validate};
use wasm_bindgen::prelude::*;

/// Execute a bounded JSON request using the same semantics as the native API.
#[wasm_bindgen]
pub fn execute(operation: &str, body: &str) -> Result<String, JsValue> {
    if body.len() > MAX_DOCUMENT_BYTES {
        return Err(JsValue::from_str("Request exceeds the document byte limit"));
    }
    let result = match operation {
        "simulate" => serde_json::to_string(&azmuth_hld_engine::simulate::execute(body.as_bytes())),
        "capacity" => serde_json::to_string(&azmuth_hld_engine::capacity::execute(body.as_bytes())),
        "validate" => {
            let report = match serde_json::from_str::<Graph>(body) {
                Ok(graph) => {
                    let version = graph.schema_version.clone();
                    match validate(graph) {
                        Ok(_) => ValidationReport::valid(version),
                        Err(errors) => ValidationReport::invalid(version, errors),
                    }
                }
                Err(_) => ValidationReport::unparseable("Document is not a System Graph"),
            };
            serde_json::to_string(&report)
        }
        _ => return Err(JsValue::from_str("Unknown engine operation")),
    };
    result.map_err(|_| JsValue::from_str("Engine response could not be encoded"))
}

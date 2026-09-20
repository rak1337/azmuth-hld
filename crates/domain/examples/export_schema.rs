//! Writes the committed JSON Schema artifact for the v0 System Graph contract.
//!
//! Regenerate with `cargo run -p visulog-domain --example export_schema`.

use std::fs;
use std::path::PathBuf;

fn main() -> Result<(), Box<dyn std::error::Error>> {
    let root = PathBuf::from(env!("CARGO_MANIFEST_DIR"))
        .join("..")
        .join("..");
    let path = root
        .join("packages")
        .join("contracts")
        .join("schema")
        .join("system-graph-0.1.0.schema.json");
    if let Some(parent) = path.parent() {
        fs::create_dir_all(parent)?;
    }
    let mut encoded = serde_json::to_string_pretty(&visulog_domain::json_schema())?;
    encoded.push('\n');
    fs::write(&path, encoded)?;
    println!("wrote {}", path.display());
    Ok(())
}

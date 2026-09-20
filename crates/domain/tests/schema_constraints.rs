//! Verifies that the committed schema actually carries the constraints derived from the Rust rules.
//!
//! The schema is generated, so a silently dropped injection would otherwise leave the browser-side
//! checks weaker than the Rust validator without any test failing.

use azmuth_hld_domain::{
    MAX_BACKOFF_MS, MAX_CONCURRENCY, MAX_DIMENSIONS, MAX_EDGES, MAX_LABEL_BYTES, MAX_NODES,
    MAX_REFERENCE_BYTES, MAX_REPLICAS, MAX_RETRIES, MAX_SHARDS, MAX_TIMEOUT_MS,
    MAX_TOKENS_PER_SECOND_LIMIT, MIN_MEMORY_MB, NodeKind, Relationship, json_schema,
};
use serde_json::json;

#[test]
fn schema_encodes_version_identifier_and_collection_constraints() {
    let schema = json_schema();

    assert_eq!(
        schema["properties"]["schema_version"]["pattern"],
        "^0\\.[0-9]+\\.[0-9]+$"
    );
    assert_eq!(schema["properties"]["nodes"]["maxItems"], json!(MAX_NODES));
    assert_eq!(schema["properties"]["edges"]["maxItems"], json!(MAX_EDGES));
    assert_eq!(schema["properties"]["revision"]["minLength"], json!(1));
    assert_eq!(schema["properties"]["revision"]["maxLength"], json!(128));
    for name in ["GraphId", "NodeId", "EdgeId"] {
        assert_eq!(
            schema["$defs"][name]["pattern"], "^[!-~]{1,128}$",
            "{name} must carry the identifier pattern"
        );
    }
}

#[test]
fn schema_encodes_text_and_numeric_bounds() {
    let schema = json_schema();

    let label = &schema["$defs"]["Node"]["properties"]["label"];
    assert_eq!(label["minLength"], json!(1));
    assert_eq!(label["maxLength"], json!(MAX_LABEL_BYTES));
    assert_eq!(label["pattern"], "\\S");

    let reference = &schema["$defs"]["SourceRef"]["properties"]["reference"];
    assert_eq!(reference["maxLength"], json!(MAX_REFERENCE_BYTES));

    let replicas = &schema["$defs"]["NodeConfiguration"]["properties"]["replicas"];
    assert_eq!(replicas["minimum"], json!(1));
    assert_eq!(replicas["maximum"], json!(MAX_REPLICAS));

    let node_concurrency = &schema["$defs"]["NodeConfiguration"]["properties"]["concurrency"];
    assert_eq!(node_concurrency["maximum"], json!(MAX_CONCURRENCY));

    let timeout = &schema["$defs"]["EdgeBehavior"]["properties"]["timeout_ms"];
    assert_eq!(timeout["minimum"], json!(1));
    assert_eq!(timeout["maximum"], json!(MAX_TIMEOUT_MS));

    assert_eq!(
        schema["$defs"]["EdgeBehavior"]["properties"]["retries"]["maximum"],
        json!(MAX_RETRIES)
    );
    assert_eq!(
        schema["$defs"]["EdgeBehavior"]["properties"]["backoff_ms"]["maximum"],
        json!(MAX_BACKOFF_MS)
    );
    assert_eq!(
        schema["$defs"]["EdgeBehavior"]["properties"]["concurrency"]["minimum"],
        json!(1)
    );
}

#[test]
fn schema_encodes_a_configuration_rule_for_every_node_kind() {
    let schema = json_schema();
    let rules = schema["$defs"]["Node"]["allOf"]
        .as_array()
        .expect("the node definition must carry kind rules");
    assert_eq!(rules.len(), NodeKind::ALL.len());

    for kind in NodeKind::ALL {
        assert!(
            rules
                .iter()
                .any(|rule| rule["if"]["properties"]["kind"]["const"] == kind.as_str()),
            "no configuration rule for kind {}",
            kind.as_str()
        );
    }

    let service = rules
        .iter()
        .find(|rule| rule["if"]["properties"]["kind"]["const"] == "service")
        .expect("service rule exists");
    // A service may not carry a non-null database engine, but null still means absent.
    assert_eq!(
        service["then"]["properties"]["configuration"]["properties"]["engine"]["type"],
        "null"
    );
    assert_eq!(
        service["then"]["properties"]["configuration"]["properties"]["replicas"],
        serde_json::Value::Null,
        "replicas is permitted for a service and must not be constrained"
    );
}

#[test]
fn schema_encodes_the_0_2_0_vocabulary_and_bounds() {
    let schema = json_schema();

    let configuration = &schema["$defs"]["NodeConfiguration"]["properties"];
    assert_eq!(configuration["shards"]["minimum"], json!(1));
    assert_eq!(configuration["shards"]["maximum"], json!(MAX_SHARDS));
    assert_eq!(configuration["memory_mb"]["minimum"], json!(MIN_MEMORY_MB));
    assert_eq!(
        configuration["dimensions"]["maximum"],
        json!(MAX_DIMENSIONS)
    );
    assert_eq!(
        configuration["tokens_per_second_limit"]["maximum"],
        json!(MAX_TOKENS_PER_SECOND_LIMIT)
    );

    let kind_names = |definition: &str| -> Vec<String> {
        schema["$defs"][definition]["oneOf"]
            .as_array()
            .unwrap_or_else(|| panic!("$defs.{definition} must be an enum"))
            .iter()
            .filter_map(|variant| variant["const"].as_str().map(str::to_owned))
            .collect()
    };

    let kinds = kind_names("NodeKind");
    assert_eq!(kinds.len(), NodeKind::ALL.len());
    for kind in [
        "application_load_balancer",
        "vector_store",
        "region",
        "mobile_client",
    ] {
        assert!(kinds.iter().any(|name| name == kind), "missing kind {kind}");
    }

    let relationships = kind_names("Relationship");
    assert_eq!(relationships.len(), Relationship::ALL.len());
    for relationship in ["resolves_to", "indexes", "embeds_into", "serves_from"] {
        assert!(
            relationships.iter().any(|name| name == relationship),
            "missing relationship {relationship}"
        );
    }
}

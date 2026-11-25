//! Export the canonical trace schema used to generate browser transport types.
use std::path::PathBuf;

/// The traffic and scaling run inputs, exported together so the browser types come from Rust.
#[derive(schemars::JsonSchema)]
#[allow(dead_code)]
struct RunTraffic {
    arrival_process: azmuth_hld_simulation::ArrivalProcess,
    slow_tail: Option<azmuth_hld_simulation::SlowTail>,
    autoscaling: Vec<azmuth_hld_simulation::AutoscalePolicy>,
}

fn main() {
    for (filename, reverse) in [
        ("simulation-reversed-flow.json", true),
        ("simulation-non-request-relationships.json", false),
    ] {
        let relationships: Vec<_> = azmuth_hld_domain::Relationship::ALL
            .into_iter()
            .filter(|relationship| {
                if reverse {
                    azmuth_hld_simulation::model::reverses_request_flow(*relationship)
                } else {
                    !azmuth_hld_simulation::model::is_request_relationship(*relationship)
                }
            })
            .map(|relationship| relationship.as_str())
            .collect();
        let path = PathBuf::from(env!("CARGO_MANIFEST_DIR"))
            .join("../../shared/contracts/schema")
            .join(filename);
        let contents = format!(
            "{}\n",
            serde_json::to_string_pretty(&relationships).expect("flow JSON")
        );
        if std::env::args().any(|arg| arg == "--check") {
            assert_eq!(
                std::fs::read_to_string(path).expect("committed flow mapping"),
                contents,
                "Regenerate flow mapping from Rust"
            );
        } else {
            std::fs::write(path, contents).expect("write flow mapping");
        }
    }

    {
        let path = PathBuf::from(env!("CARGO_MANIFEST_DIR"))
            .join("../../shared/contracts/schema/simulation-not-modelled.json");
        let contents = format!(
            "{}\n",
            serde_json::to_string_pretty(&azmuth_hld_simulation::NOT_MODELLED)
                .expect("not-modelled JSON")
        );
        if std::env::args().any(|arg| arg == "--check") {
            assert_eq!(
                std::fs::read_to_string(&path).expect("committed not-modelled list"),
                contents,
                "Regenerate the not-modelled list from Rust"
            );
        } else {
            std::fs::write(path, contents).expect("write not-modelled list");
        }
    }

    for (name, schema) in [
        (
            "simulation-station-metrics-0.1.0.schema.json",
            schemars::schema_for!(azmuth_hld_simulation::StationMetrics),
        ),
        (
            "simulation-circuit-metrics-0.1.0.schema.json",
            schemars::schema_for!(azmuth_hld_simulation::CircuitMetrics),
        ),
        (
            "simulation-replication-metrics-0.1.0.schema.json",
            schemars::schema_for!(azmuth_hld_simulation::ReplicationMetrics),
        ),
        (
            "simulation-shard-metrics-0.1.0.schema.json",
            schemars::schema_for!(azmuth_hld_simulation::ShardMetrics),
        ),
        (
            "simulation-trace-0.1.0.schema.json",
            schemars::schema_for!(azmuth_hld_simulation::TraceEvent),
        ),
        (
            "simulation-workload-0.1.0.schema.json",
            schemars::schema_for!(azmuth_hld_simulation::Workload),
        ),
        (
            "simulation-workload-metrics-0.1.0.schema.json",
            schemars::schema_for!(azmuth_hld_simulation::WorkloadMetrics),
        ),
        (
            "simulation-run-traffic-0.1.0.schema.json",
            schemars::schema_for!(RunTraffic),
        ),
        (
            "simulation-run-inputs-0.1.0.schema.json",
            schemars::schema_for!(azmuth_hld_simulation::RunInputs),
        ),
        (
            "simulation-link-metrics-0.1.0.schema.json",
            schemars::schema_for!(azmuth_hld_simulation::LinkMetrics),
        ),
    ] {
        let contents = if name == "simulation-station-metrics-0.1.0.schema.json" {
            // Rust always emits this Option, including explicit null for pass-through stations.
            let mut value = serde_json::to_value(schema).expect("station schema value");
            value["required"]
                .as_array_mut()
                .expect("station required fields")
                .push(serde_json::json!("utilisation_permille"));
            format!(
                "{}\n",
                serde_json::to_string_pretty(&value).expect("station schema JSON")
            )
        } else if name == "simulation-run-inputs-0.1.0.schema.json" {
            // The engine always echoes the queue bound, as null when it is unbounded.
            let mut value = serde_json::to_value(schema).expect("run inputs schema value");
            value["required"]
                .as_array_mut()
                .expect("run inputs required fields")
                .push(serde_json::json!("queue_capacity"));
            format!(
                "{}\n",
                serde_json::to_string_pretty(&value).expect("run inputs schema JSON")
            )
        } else {
            format!(
                "{}\n",
                serde_json::to_string_pretty(&schema).expect("schema JSON")
            )
        };
        let path = PathBuf::from(env!("CARGO_MANIFEST_DIR"))
            .join("../../shared/contracts/schema")
            .join(name);
        if std::env::args().any(|arg| arg == "--check") {
            assert_eq!(
                std::fs::read_to_string(path).expect("committed schema"),
                contents,
                "Trace schema is stale; regenerate it from Rust"
            );
        } else {
            std::fs::write(path, contents).expect("write schema");
        }
    }
}

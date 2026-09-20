# apps/api

Rust HTTP composition root (BOOT-001). Axum 0.8 serves a liveness endpoint; domain semantics stay in `crates/domain` (ADR-0003).

Owns transport, composition and process concerns only. No graph, simulation, persistence or business route exists yet — those belong to GRAPH-001, SIM-001 and later reviewed tasks.

Commands: `cargo run -p visulog-api` (binds `127.0.0.1:8080`, override with `VISULOG_API_ADDR`), `cargo test -p visulog-api`.

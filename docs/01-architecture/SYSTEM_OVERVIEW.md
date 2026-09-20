# Intended system boundaries

**Status:** canonical. Architecture boundaries.

Browser workbench → versioned Rust HTTP boundary → Rust application/domain layer → later persistence adapter. The application invokes the pure simulation crate; CPU scheduling/cancellation must not block async request handling. Exact execution placement is deferred to the simulation spike.

`crates/domain` knows graph semantics, not Axum/SQL/React. `crates/simulation` depends on domain and pure model definitions, not network or wall clock. `apps/api` owns transport and composition. `apps/web` owns interactions and view state. `packages/contracts` will contain generated transport types. `packages/ui` owns reusable visual primitives; canvas-specific behavior belongs to the web app until reuse warrants extraction.

No application code exists. Knowledge is initially curated content; no graph database is justified. Repository parsing, AI provider adapters, accounts, billing and telemetry are later bounded capabilities rather than placeholder microservices.

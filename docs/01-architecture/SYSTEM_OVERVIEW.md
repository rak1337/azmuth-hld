# Intended system boundaries

**Status:** canonical. Architecture boundaries.

Browser workbench → versioned Rust HTTP boundary → Rust application/domain layer → later persistence adapter. The application invokes the pure simulation crate; CPU scheduling/cancellation must not block async request handling. Exact execution placement is deferred to the simulation spike.

`crates/domain` owns graph semantics without Axum, SQL or React. `crates/simulation` owns the pure model and trace; it has no network or wall-clock dependency. `apps/api` owns HTTP transport and composition. `apps/web` owns interactions and view state. `packages/contracts` contains the versioned JSON Schemas and generated TypeScript transport types. `packages/ui` owns reusable visual primitives; canvas-specific behavior remains in the web app.

The application currently implements graph validation, simulation and capacity routes behind a local HTTP API. It has no persistence adapter, account system or deployment target. Knowledge is curated content; repository parsing, AI provider adapters, billing and telemetry remain separate scoped work.

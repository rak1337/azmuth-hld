# Local HTTP boundary audit

**Status:** current audit at REPO-001; 2026-09-23. This is a code and test inspection, not a deployment review.

The local API exposes `GET /health` and `POST /graphs/validate`, `/graphs/simulate`, `/graphs/capacity`. The web dev server proxies API calls to it. Graph JSON is versioned; browser transport types are generated from `packages/contracts` and checked for drift. The domain crate validates graph semantics before a simulation model is derived. Layout is not part of a graph document.

| Boundary | Observed implementation and check | Limit |
|---|---|
| Framing | API router applies `MAX_DOCUMENT_BYTES`; route tests cover oversized 413 and non-JSON 415 for all three POST endpoints | This is local-only; there is no authentication or rate limiting |
| Outcome | Answered requests use a versioned outcome shape; the browser refuses to apply a graph if validation is unreachable | The liveness endpoint is not a dependency readiness check |
| Simulation | Inputs and outputs carry bounds, seed/model/contract versions and explicit refusals; Rust tests cover determinism and budget stops | `simulate_graph` and `capacity_graph` execute CPU work directly in async handlers; no `spawn_blocking` or task-level concurrency budget is present. This needs a scoped transport/performance task before serving untrusted concurrent traffic |
| Persistence | No server-side graph storage, mutation route or user account | Share links are local browser fragments and have their own size/compatibility limit |

`cargo clippy --workspace --all-targets -- -D warnings`, `cargo test --workspace` and generated contract drift passed at the REPO-001 candidate. This audit does not approve internet exposure. The earlier combined review's unauthenticated transport finding remains open.

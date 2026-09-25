# Local HTTP boundary audit

**Status:** updated by API-001 candidate, 2026-09-24. This is a code and test inspection, not a deployment review.

The local API exposes `GET /health` and `POST /graphs/validate`, `/graphs/simulate`, `/graphs/capacity`. The web dev server proxies API calls to it. Graph JSON is versioned; browser transport types are generated from `packages/contracts` and checked for drift. The domain crate validates graph semantics before a simulation model is derived. Layout is not part of a graph document.

| Boundary | Observed implementation and check | Limit |
|---|---|
| Framing | API router applies `MAX_DOCUMENT_BYTES`; route tests cover oversized 413 and non-JSON 415 for all three POST endpoints | This is local-only; there is no authentication or rate limiting |
| Outcome | Answered requests use a versioned outcome shape; the browser warns and offers an explicit unverified-load choice if validation is unreachable; saving requires validation | The liveness endpoint is not a dependency readiness check |
| CPU scheduling | Validation, simulation and capacity share a two-job semaphore; admitted work runs on Tokio's blocking pool and keeps the permit until the worker finishes. Full admission returns 503 with `Retry-After: 1`; health remains available | No waiting queue, durable job, cancellation of already-running work, per-client quota, authentication or public rate limit. The cap bounds concurrent CPU jobs but does not make this safe to expose publicly. The browser currently surfaces a 503 as an unreachable run and asks the user to run again; it does not automatically retry |
| Simulation | Inputs and outputs carry bounds, seed/model/contract versions and explicit refusals; Rust tests cover determinism and budget stops | Per-request model resource caps are unchanged; long admitted jobs still run to their engine stop condition |
| Persistence | No server-side graph storage, mutation route or user account | Share links are local browser fragments and have their own size/compatibility limit |

`cargo clippy --workspace --all-targets -- -D warnings` and `cargo test --workspace` passed at the API-001 worktree before post-code review. The API-001 tests cover shared overload, 415 precedence, health under a held permit and cancellation ownership. Generated contract types are unchanged. This audit does not approve internet exposure. The earlier combined review's unauthenticated transport finding remains open.

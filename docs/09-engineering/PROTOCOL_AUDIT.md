# Local HTTP boundary audit

**Status:** updated by API-002/current-stack review, 2026-09-28. This is a code and test inspection, not a deployment review.

The local API exposes `GET /health` and `POST /graphs/validate`, `/graphs/simulate`, `/graphs/capacity`. The web dev server proxies API calls to it. Graph JSON is versioned; browser transport types are generated from `packages/contracts` and checked for drift. The domain crate validates graph semantics before a simulation model is derived. Layout is not part of a graph document.

| Boundary | Observed implementation and check | Limit |
|---|---|
| Framing | API router applies `MAX_DOCUMENT_BYTES`; route tests cover oversized 413 and non-JSON 415 for all three POST endpoints | The 2 MiB body cap and node/edge maxima are independent limits; a graph at both collection maxima can exceed 2 MiB. This is local-only; there is no authentication or rate limiting |
| Outcome | Answered requests use a versioned outcome shape; the browser checks validation report schema, report version, submitted document version and outcome/error consistency. An unusable response is unknown; load requires an explicit unverified choice and save is refused | The liveness endpoint is not a dependency readiness check; unknown is not acceptance |
| CPU scheduling | Validation, simulation and capacity share a two-job semaphore; admitted work runs on Tokio's blocking pool and keeps the permit until the worker finishes. Full admission returns 503 with `Retry-After: 1`; health remains available | No waiting queue, durable job, cancellation of already-running work, per-client quota, authentication or public rate limit. The cap bounds concurrent CPU jobs but does not make this safe to expose publicly. The browser currently surfaces a 503 as an unreachable run and asks the user to run again; it does not automatically retry |
| Simulation | Inputs and outputs carry bounds, seed/model/contract versions and explicit refusals; Rust tests cover determinism and budget stops | Per-request model resource caps are unchanged; long admitted jobs still run to their engine stop condition |
| Persistence | No server-side graph storage, mutation route or user account | Share links are local browser fragments and have their own size/compatibility limit |

At main before API-002, `cargo fmt --all -- --check`, `cargo clippy --workspace --all-targets -- -D warnings`, `cargo test --workspace`, and all 101 Chromium journeys passed. API-002's exact candidate passed 359 web unit tests and four focused validation journeys, including a malformed HTTP-200 response that did not apply the graph. Generated contract types are unchanged. The [current-stack local review](../10-project/reviews/2026-09-28-current-stack-rereview.md) resolves historical R01–R09 triggers on main; it does not approve internet exposure. The API remains loopback-only pending authentication and rate-limit design.

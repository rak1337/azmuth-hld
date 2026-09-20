# apps/api

Rust HTTP composition root. Axum 0.8 serves three routes; domain semantics stay in `crates/domain`
and simulation semantics in `crates/simulation` (ADR-0003), and this crate must not grow either.

| Route | Purpose |
| --- | --- |
| `GET /health` | Liveness. Not a readiness or dependency check. |
| `POST /graphs/validate` | Runs the authoritative `azmuth_hld_domain::validate` over one submitted System Graph document and returns a versioned `ValidationReport`. |
| `POST /graphs/simulate` | Derives and executes the queueing network of one System Graph with explicit run inputs, and returns the derived model, per-station and network metrics, the bounded event trace, the declared bucket series and the truncation report. |

## The validation route

- **Stateless.** It holds no document, writes nothing and cannot partially apply anything; identical
  requests produce identical reports.
- **Bounded before parsing.** The declared body limit (`MAX_DOCUMENT_BYTES`, 2 MiB) is applied by the
  router, so an oversized body is refused with **413** without being read. A non-JSON content type is
  refused with **415**. Every other answered request carries a report, so a client has one shape to
  handle: `outcome` is `valid`, `invalid` or `unparseable`.
- **No leakage.** Errors name a rule, a document path and at most an identifier. Field values, imported
  text and secrets are never returned, and the log records only the outcome and the error count.
- **Unauthenticated.** It must not be exposed publicly before authentication and rate limiting are
  designed and reviewed. See `docs/10-project/decisions/ADR-0008-validation-boundary.md`.

The report type is owned by `crates/domain` and generated into `@azmuth-hld/contracts`, so the browser
cannot drift from the shape this route returns.

## The simulation route

- **Transport and composition only.** The handler reads one `{ "graph": …, "run": … }` body, applies
  the bounds below, calls `azmuth_hld_simulation::from_graph`, executes the derived model and echoes
  what the engine reported. It computes no station, route, ingress or service time of its own, so the
  numbers cannot drift from the domain's mapping rules.
- **One shape per outcome.** Every answered request carries `outcome` (`completed`, `refused` or
  `unparseable`), `model_version` (`sim-0.3.0`) and the domain `contract_version`, beside the echoed
  `contract_version_seen`. A `refused` or `unparseable` response carries a typed `refusal` with a
  stable `code` and **no** metrics; only `completed` carries a `result`.
- **Every run echoes its inputs.** The result carries the run inputs, the derived model (stations,
  servers, service times, routes, ingress, assumptions), the per-station and network metrics, the
  trace, the bucket width and count, the truncation report and the stop reason. Seed, covered window
  and assumptions sit beside the metrics they produced.
- **Bounds are refused, never clamped.** Duration, scheduled arrivals, retained trace events, bucket
  count and body size are capped; the declared caps are echoed in `bounds` and whichever cap bound the
  request is named in `refusal.cap` and `caps_applied`. Truncation is reported with kept and dropped
  counts, and bucketing is always declared by the echoed bucket width and count, so neither is silent.
- **Deterministic.** The same graph, run inputs and seed produce a byte-identical response across
  processes, because the engine is pure and clock-free.

Commands: `cargo run -p azmuth-hld-api` (binds `127.0.0.1:8080`, override with `AZMUTH_HLD_API_ADDR`),
`cargo test -p azmuth-hld-api`.

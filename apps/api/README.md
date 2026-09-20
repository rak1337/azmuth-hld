# apps/api

Rust HTTP composition root. Axum 0.8 serves two routes; domain semantics stay in `crates/domain`
(ADR-0003) and this crate must not grow domain rules.

| Route | Purpose |
| --- | --- |
| `GET /health` | Liveness. Not a readiness or dependency check. |
| `POST /graphs/validate` | Runs the authoritative `azmuth_hld_domain::validate` over one submitted System Graph document and returns a versioned `ValidationReport`. |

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

Commands: `cargo run -p azmuth-hld-api` (binds `127.0.0.1:8080`, override with `AZMUTH_HLD_API_ADDR`),
`cargo test -p azmuth-hld-api`.

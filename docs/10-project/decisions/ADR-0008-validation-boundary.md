# ADR-0008: Validation transport boundary and report contract

Status: Proposed, implemented. Current source received scoped review at4f3c148; original review deferral is historical, not retroactively approved. Formal decision acceptance is not inferred.
Current status evidence: [reconciliation](../reviews/2026-10-09-status-reconciliation.md).
Date: 2026-09-20

## Context

Finding R07b of the stacked review: the committed JSON Schema is derived from Rust and enforces the
version pattern, identifier shape, collection maxima, numeric bounds, text lengths and per-kind
configuration keys, but it **cannot** express six referential invariants — duplicate identifiers,
dangling edge endpoints, missing parents, containment cycles, containment nesting depth and the
relationship matrix, which depends on the kinds of the *referenced* nodes. Four of the ten committed
invalid fixtures are rejected structurally; six are not.

The consequence was that the editor could accept, store and announce a document the authoritative
validator would reject. A browser-side reimplementation of those rules was rejected: it would be exactly
the divergent second model ADR-0003 forbids, and it would drift.

## Decision

Add one stateless route, `POST /graphs/validate`, to `apps/api`. It runs `azmuth_hld_domain::validate` and
answers with a `ValidationReport` owned by `crates/domain` and emitted through the same generator chain
as the graph contract, so the browser type is generated rather than written.

- The report carries its own `report_version`, independent of a document's `schema_version`, so the two
  versions can never be confused and a report change never forces a graph schema change.
- `outcome` distinguishes `valid`, `invalid` and `unparseable`. "We rejected your graph" and "we could
  not read your request" are different answers.
- One new `ErrorCode`, `MALFORMED_DOCUMENT`, is produced only by this boundary; `validate` cannot emit it
  because it receives an already-parsed graph.
- The declared body limit is applied by the router, so an oversized body is refused with 413 before it
  can be read. Every answered request carries a report; only framing failures (413, 415) do not.
- The editor treats the verdict as three states and never collapses "unknown" into "accepted": an
  unreachable validator applies nothing, states which rules were not verified, and requires an explicit,
  clearly labelled override to proceed.
- Errors name a rule, a document path and, where safe, an identifier. Document content is never returned
  or logged.

## Alternatives and consequences

- **Generated WebAssembly validator.** Runs the same Rust rules with no network surface and no server
  round-trip, but adds a second build target, a larger browser bundle and a toolchain to maintain. Kept
  as the revisit option.
- **Stronger JSON Schema only.** Cannot express referential invariants, so it cannot close the finding.
- **Hand-written report shape.** Rejected for the same reason as a hand-written graph type.

Consequences accepted: a new transport surface exists and must stay generated and drift-checked; the
route is **unauthenticated** and must not be exposed publicly before authentication and rate limiting are
designed and reviewed; a stateless validator enforces nothing at write time for a future persistent
store, which remains a later decision.

## Evidence and review references

`docs/10-project/tasks/GRAPH-002.md`, the task candidate and the measurement record. No review verdict
exists: the user is reviewing later.

## Revisit conditions

Before any public exposure; if a WebAssembly validator would remove the network surface; when a
persistence layer needs validation at write time; or if the report contract needs a shape this design
cannot carry.

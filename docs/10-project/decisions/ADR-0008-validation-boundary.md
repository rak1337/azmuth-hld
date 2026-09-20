# ADR-0008: Semantic validation boundary

**Status:** Accepted, implemented at GRAPH-002. Reconstructed on 2026-09-20 from the GRAPH-002 packet
and handoff, because the decision was cited as `ADR-0008` in project state and assignments while no
file existed.

Date: 2026-09-20 (decision taken during GRAPH-002)

## Context

Review finding R07 identified that the browser was approximating contract validation with a local
JSON-Schema-shaped check. A structural schema cannot express the contract's referential rules:
dangling edge endpoints, containment cycles versus legitimate dependency cycles, the
source-kind/relationship/target-kind matrix, identifier uniqueness, and unit and range bounds.

A browser that reports "valid" using a weaker check is worse than one that reports nothing, because it
launders an unverified document as verified.

## Decision

1. `azmuth_hld_domain::validate` is the only authoritative validator.
2. `POST /graphs/validate` exposes it. The route is stateless: it holds no document, writes nothing and
   cannot partially apply anything.
3. The route answers with a single `ValidationReport` shape whose outcome is `valid`, `invalid` or
   `unparseable`. Only framing failures deviate in status code: `413` for an oversized body (applied by
   the router's declared body limit before the handler reads) and `415` for a non-JSON content type.
4. The client keeps a local structural check for convenience only. It has three outcomes, `valid`,
   `invalid` and `unreachable`, and **`unreachable` is never treated as accepted**: the user must
   explicitly accept running without semantic verification, and the result is labelled as unverified.
5. No new domain rules are added in transport. `apps/api` stays composition and bounds.

## Alternatives and consequences

**Browser-only validation** was rejected: it cannot express the referential rules, so it cannot be
authoritative.

**Trusting the client and validating later** was rejected: an invalid document could be persisted or
simulated first.

**Consequences.** The route is an unauthenticated transport surface. It must not be exposed beyond
local development before authentication and rate limiting are reviewed; this is a recorded
precondition, not a resolved item. The report is a transport type, not part of the frozen System Graph
contract. The declared collection maxima and the declared document byte limit are still unreconciled;
that measurement is recorded in `docs/10-project/handoffs/GRAPH-002-measurement.md`.

## Revisit conditions

Revisit when authentication and rate limiting are designed, when the document limit and collection
maxima are reconciled, or if a second validator implementation appears.

## Evidence and review references

- `docs/10-project/tasks/GRAPH-002.md`
- `docs/10-project/handoffs/GRAPH-002-handoff.md`
- `docs/10-project/tasks/GRAPH-002-measurement.md`
- `docs/10-project/reviews/GRAPH-002-authorization.md`

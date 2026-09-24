# GRAPH-004 — Vocabulary gaps found by drawing real systems

**Status:** candidate `1569aa2` reviewed with [scoped post-code approval](../reviews/2026-09-24-graph004-post-code.md) and integrated into main at `0d4173f`; no DONE claim.
**Owner and integrator:** Codex desktop, sole current owner.
**Branch:** `codex/graph-004` **Worktree:** `.worktrees/codex-graph-004` **Base:** `c686966ad0bdb61a2a49cc81b9ff9c18ccf36299`

## Why this exists

KNOW-002 drew six real architectures against contract 0.2.0 and could not express three things. These
are findings from use, not speculation, and each one is a place where the vocabulary stops a user from
describing a system they actually run.

## The gaps

1. **A WAF cannot be attached to what it protects.** `waf` is only reachable as an `observes` target, so
   it cannot route, serve, or be routed to. Every real definition of a web application firewall is
   relational — it protects a distribution, a load balancer or an origin — and that relation is not
   drawable today.
2. **A columnar warehouse cannot declare itself.** `data_warehouse` permits only `engine` and `replicas`,
   and the engine enumeration is `postgres | mysql | sqlite | other`, so an analytics warehouse has to
   say `other`. The enumeration and the kind disagree about what a warehouse is.
3. **Client to CDN is inexpressible.** No permitted triple connects a client kind to `cdn`, so every
   architecture that uses a CDN has to leave its most important first hop out of the graph.

## Scope

Fix these three in the contract, through the canonical chain (ADR-0007): Rust, the committed JSON
Schema, the generated browser types, and the drift gates. Add fixtures for each, and extend the
capability derivation rather than hand-listing rows, as GRAPH-003 did.

The additive contract change must advance the current version from 0.2.0 to 0.3.0, while retaining
acceptance of earlier 0.x documents. The warehouse value will be `clickhouse`, a concrete columnar
engine. The route chain will permit a client to call a CDN, a CDN to route to a WAF, and a WAF to
route to a protected component. This is a vocabulary declaration, not a performance claim.

While in there, review the rest of the matrix for the same class of defect: a kind with no incoming
route, a kind with no outgoing route, and a kind whose declared configuration contradicts what the kind
means. Report what you find rather than fixing silently.

## Non-goals

Redrawing all KNOW-002 architectures (a follow-on once the gaps close). Criterion 4 permits one minimal
document update to prove the missing hop. No new simulation metrics or special mapping for new edges.
No validation-semantic change beyond the required additive capabilities and engine value.

## Acceptance criteria

1. A WAF can be attached to the resource it protects, by at least one permitted triple, with a fixture.
2. A columnar or analytical warehouse is expressible with a declared engine value that is not `other`.
3. A client kind can reach a `cdn`, with a fixture.
4. The six KNOW-002 documents still validate, and the ones that were blocked by these gaps can now
   express the missing hop — demonstrated by updating at least one and showing the diff.
5. `cargo test --workspace`, the generator drift gates, `pnpm contracts:check`, `pnpm build` and
   `python3 scripts/check_repo.py` all pass.

## Authorization and review gates

Authorized by the user's direction. No integration or DONE without review at the recorded SHA.

## Candidate evidence

The exact product candidate is `1569aa27496ca9509e8c97387b075530f783c06f`. Verification and matrix audit are in [GRAPH-004 evidence](../evidence/graph-004/README.md). A separate UI-012 readability finding remains for the large video reference.

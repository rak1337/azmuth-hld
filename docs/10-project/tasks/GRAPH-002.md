# GRAPH-002 — Semantic validation boundary

**Status:** INTEGRATED historical implementation on main; original review/authorization context is historical. No retroactive approval of original candidates; current-stack R01–R09 review applies only to 4f3c148. Not whole-product DONE.

Current reconciliation2026-10-09: [status evidence audit](../reviews/2026-10-09-status-reconciliation.md).
Historical packet status: **PROPOSED — not authorized, not started, no code exists.** This packet needs two decisions
before any implementation: explicit user authorization for a new transport surface, and a Codex
pre-code review verdict. Preparing it is allowed while coding is blocked; building it is not.
Release: R0; milestone M0.2 (finishing it); priority P0.
Owner: unassigned. Integrator: DeepSeek session `session-aa07373d-fb85-413b-b445-5ce57a3b4930`.
Base SHA when written: `2e272b4da3f1bc364d9d6e4c16ada4f622eb03ef` (tip of the authorized stack).
Branch/worktree when authorized: `deepseek/graph-002` in `.worktrees/graph-002`.
Plan revision: the commit that adds this file.

## Why this exists

Finding **R07b** of `docs/10-project/reviews/2026-09-20-codex-stacked-review.md`. The committed JSON
Schema is derived from Rust and now enforces the version pattern, identifier shape, collection maxima,
numeric bounds, text lengths and per-kind configuration keys. It **cannot** express six referential
rules — duplicate identifiers, dangling edge endpoints, missing parents, containment cycles, containment
nesting depth and the relationship matrix — because the matrix depends on the kinds of the *referenced*
nodes. Of the ten committed invalid fixtures, four are rejected structurally and six are not.

The consequence today: the editor can accept, store and announce a document that the authoritative
validator would reject. The review's required fix is to make import and save enforce those invariants
before replacing the current document, and, because that needs a transport boundary the authorized scope
does not own, to propose this focused plan first. The plan below is that proposal.

Traceability: `docs/01-architecture/SYSTEM_OVERVIEW.md` already places a "versioned Rust HTTP boundary"
between the workbench and the domain; ADR-0003 requires transport types to be generated from a reviewed
versioned contract; `docs/09-engineering/SECURITY.md` requires bounded parsing of untrusted input and no
secrets or source content in errors or logs.

## Goal

Make the authoritative Rust validator reachable from the browser so an import is accepted or rejected by
the real rules — not by a schema approximation — with a generated, versioned report contract, bounded
resource use, honest degradation when the API is unavailable, and parity tests over the committed
invalid corpus.

## Scope

### In scope

1. **Report contract.** A `ValidationReport` type owned by `crates/domain` and emitted through the same
   generator chain as the graph contract (`schemars` → committed JSON Schema → generated TypeScript →
   drift checks), so the browser never hand-writes it.
2. **Endpoint.** `POST /graphs/validate` in `apps/api`: accepts one System Graph document as the request
   body, runs `azmuth_hld_domain::validate`, and returns a typed report. Stateless: no persistence, no
   mutation, no partial state.
3. **Bounds at the real parse boundary.** The declared document limit (2 MiB) is enforced before parsing;
   work is bounded by the domain's own node, edge and nesting limits; a measured worst-case in-limit
   document is recorded as a declared measurement, not a budget.
4. **Editor integration.** Load and save consult the endpoint: a schema-invalid document is still
   refused locally without a round-trip; a schema-valid document is only accepted when Rust accepts it;
   an unreachable API never yields a validity claim (see the degradation rule below).
5. **Parity evidence.** Every committed fixture is sent across the boundary and asserted against the
   expected verdict, including the six semantic-only invalid ones — this is also the cross-process
   round-trip the review said the current fixture pair does not provide.
6. **Docs and an ADR.** ADR-0008 for the new boundary and its contract; updates to `SYSTEM_GRAPH.md`,
   `LOCAL_DEVELOPMENT.md`, `TESTING.md`, the contracts README and `CHANGELOG.md`.

### Non-goals

Graph CRUD, persistence or a database; authentication, authorization or multi-tenancy; simulation routes;
repository ingestion; streaming or partial import; schema migration; container node kinds; the knowledge
graph; telemetry; 3D; deployment, hosting, TLS or public exposure. **No change to System Graph contract
semantics** — this task adds a boundary around the existing rules, not new rules. Rate limiting beyond a
bounded body size is explicitly out of scope and is called out below as a precondition for any exposure.

## Proposed decisions for the reviewer

Each of these is a proposal, not accepted architecture. The reviewer may overturn any of them.

| Decision | Proposal | Alternative and why it was not chosen |
|---|---|---|
| Endpoint shape | `POST /graphs/validate`, the document as the raw body, a typed report as the response | A wrapped `{ document }` envelope adds a second shape for one field; a `/validate` under a versioned path (`/v1/...`) is attractive but no other route is versioned yet, so the report carries its own version instead |
| Report type | `ValidationReport { report_version, contract_version_seen, outcome, errors }` with `outcome ∈ valid \| invalid \| unparseable` and `errors: GraphError[]` | Returning a bare error array loses the distinction between "rejected" and "could not be read" |
| Unparseable input | Add one code, `ErrorCode::MALFORMED_DOCUMENT`, to the closed set so a malformed body still yields a typed report (HTTP 200 or 400 with the report) | Without it the route needs a second, un-generated error shape; the closed set exists precisely so additions are reviewed |
| Report ownership | `crates/domain` (new `report.rs`), generated like the graph contract | Hand-writing it in `apps/api` plus `packages/contracts` re-creates the divergence ADR-0003 forbids |
| Report versioning | Its own `report_version`, independent of `schema_version` | Reusing `schema_version` would conflate the document's contract with the response's |
| Limits | Reject a body above `MAX_DOCUMENT_BYTES` before parsing (413); wrong content type 415; all other input produces a report | Letting the parser see an oversized body first is exactly the unbounded-parse risk `SECURITY.md` warns about |
| Authentication | None in this spike, and the endpoint must not be exposed publicly until auth and rate limiting are designed | Shipping an unauthenticated validator to the internet would be a denial-of-service surface |
| API unavailable | **Do not replace the document.** Show "structurally valid; semantic rules NOT verified (validator unreachable)" and require an explicit "load without semantic verification" choice | Silently loading on a network error would reintroduce exactly the R07 defect in a harder-to-notice form; refusing outright with no override would make the editor unusable offline |
| Validation timing | Save and load both validate before writing/replacing | Validating only on load leaves invalid documents in storage |

## Acceptance criteria

1. `POST /graphs/validate` returns `valid` for every committed valid fixture and `invalid`, with the
   expected `ErrorCode`, for every committed invalid fixture — including all six that the schema accepts.
2. A body above the declared limit is rejected before parsing with 413; a malformed body yields
   `unparseable`; responses and logs never contain document content, field values or secrets.
3. The endpoint is stateless and deterministic: identical requests produce identical reports, and no
   request changes server state.
4. Report types are generated from Rust with a drift check that fails on a stale artifact, mirroring the
   graph contract's gate.
5. The editor never announces validity it has not established: schema-invalid is refused locally;
   Rust-invalid is refused with the reported codes; an unreachable API is reported as unverified and
   does not replace the document without an explicit user choice.
6. Cross-process parity: a browser test sends the exact committed fixture bytes and asserts the Rust
   verdict, closing the round-trip gap the review identified.
7. A worst-case in-limit document is measured and recorded with the hardware and the exact command, with
   an explicit statement that it is one local measurement, not a budget.
8. ADR-0008 exists and `SYSTEM_GRAPH.md`, `LOCAL_DEVELOPMENT.md`, `TESTING.md`, the contracts README and
   `CHANGELOG.md` describe the boundary, its limits and its non-goals.
9. Codex pre-code review of this packet before coding, and post-code review of the exact candidate
   before integration.

## Required validation

| Check | Command | Expected |
|---|---|---|
| Rust format, lint, tests | `cargo fmt --all -- --check`; `cargo clippy --workspace --all-targets -- -D warnings`; `cargo test --workspace` | pass, including new route and report tests |
| Corpus parity | route tests over `packages/contracts/fixtures/**` | every fixture's verdict matches its expectation |
| Report drift | `cargo run -p azmuth-hld-domain --example export_schema` then `pnpm contracts:check` | committed artifacts current |
| Bounds | a request above the limit and a malformed request | 413 and `unparseable`, no document content echoed |
| Worst-case measurement | a scripted in-limit document | recorded numbers with hardware and non-claim wording |
| Web checks | `pnpm typecheck`; `pnpm lint`; `pnpm test` | pass |
| Browser journeys | `pnpm e2e` | existing journeys plus: invalid fixture rejected authoritatively, and API-down degradation without a validity claim |
| Repo integrity | `python3 scripts/check_repo.py` | pass |

## Dependencies and reserved paths

- Depends on the remediated stack (GRAPH-001 `35e3a53`, UI-001 `9a8fc230`, SIM-001 `2e272b4d`, all
  awaiting re-review) for the derived artifacts and the existing API app. **If the stack is approved and
  integrated into `main` first, retarget this task to `main` and re-record the base SHA.**
- Reserved paths: `crates/domain/src/report.rs`, `crates/domain/examples/`, `apps/api/src/`,
  `packages/contracts/**`, `apps/web/src/graph/persistence.ts`, `tests/e2e/`,
  `docs/10-project/decisions/ADR-0008-*`.
- Reserved contract: the validation report contract, a new versioned artifact — it must not be conflated
  with the System Graph contract version.

## Risks

| Risk | Mitigation |
|---|---|
| A new transport surface becomes a place to drift | Report types generated and drift-checked; one owner for the contract |
| Unauthenticated endpoint used as a denial-of-service surface | Not exposed; bounded body, bounded domain limits; auth and rate limiting are preconditions for exposure, recorded in ADR-0008 |
| Error messages leaking document content | Errors carry code, path and identifier only; tests assert no content is echoed; no payload logging |
| Scope creep into CRUD or persistence | Explicit non-goals; the endpoint stays stateless |
| Stacking more work on an unreviewed stack | Declared; this packet must not be implemented before the stack review is resolved unless the user explicitly directs otherwise |
| Offline or degraded operation silently claiming validity | Three-state handling with an explicit user choice, covered by a browser journey |
| Adding `MALFORMED_DOCUMENT` to a closed code set | Proposed as a decision for the reviewer, not applied silently |

## Authorization and review gates

- **User authorization: absent.** The recorded scope covers GRAPH-001, UI-001 and SIM-001. Adding a
  transport surface therefore needs an explicit user instruction before implementation, as
  `AGENTS.md` and the review response both state.
- **Codex pre-code review: not requested yet.** The reviewer specifically asked for this plan first.
- Integration and DONE remain blocked regardless: the stack this would sit on has no re-review verdict.

## Rollback and compatibility

The endpoint is additive: no existing route, contract or artifact changes shape except the proposed
`ErrorCode` addition, which is a reviewed contract change. Removing the route and the report artifacts
returns the repository to the current state, and the editor's degradation path already handles an absent
validator, so a rollback cannot leave the browser claiming validity.

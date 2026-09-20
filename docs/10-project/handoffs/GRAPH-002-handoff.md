# GRAPH-002 handoff — 2026-09-20

**Status:** record, immutable history. Never edit; add a new handoff.

## Identity

- Task: GRAPH-002 — Semantic validation boundary, `docs/10-project/tasks/GRAPH-002.md`.
- Owner: DeepSeek implementer/integrator, session `session-aa07373d-fb85-413b-b445-5ce57a3b4930`.
- Branch: `deepseek/graph-002`. Worktree: `.worktrees/graph-002`.
- Base SHA: `2e272b4da3f1bc364d9d6e4c16ada4f622eb03ef` (tip of the remediated BOOT/GRAPH/UI/SIM stack).
- Candidate SHA: `321cf04019bea10aadaf6e7c8079605a6ae5151d`. Working tree clean.
- Status: **implemented and verified locally; UNREVIEWED; not integrated.**

## Authorization

The user directed continuation on the next phase and is reviewing later, recorded verbatim in
`docs/10-project/reviews/GRAPH-002-authorization.md`. Scope is GRAPH-002 only. The stacked review's
CHANGES_REQUESTED verdict is still in force against the superseded SHAs, and no verdict of any kind
exists for this candidate.

## Completed work

- **Report contract** in `crates/domain`: versioned `ValidationReport` with its own `report_version`,
  independent of a document's `schema_version`, and `outcome ∈ valid | invalid | unparseable`. One new
  `ErrorCode`, `MALFORMED_DOCUMENT`, produced only by the boundary. Generated into the committed JSON
  Schema and browser TypeScript, with drift tests.
- **Route** `POST /graphs/validate` in `apps/api`: stateless, runs the authoritative validator, and
  answers with a report whenever it answers. The declared body limit is applied by the router so an
  oversized body is refused with 413 before it can be read; a non-JSON content type is refused with 415.
  Errors name a rule, a path and at most an identifier — never a field value — and the log carries only
  the outcome and the error count.
- **Editor integration**: load and save consult the boundary. Accepted applies the document and states
  the report version; rejected refuses with the codes and paths and changes nothing; **unreachable is
  never acceptance** — nothing is applied, the unchecked rules are named, and an explicit, clearly
  labelled override is required to proceed.
- **Evidence**: every committed fixture sent through the real route (including the six the schema accepts
  and only Rust can reject), plus oversized, wrong-content-type, unreadable, value-leak-canary and
  determinism tests.
- **Docs**: ADR-0008, `SYSTEM_GRAPH.md`, `LOCAL_DEVELOPMENT.md`, `TESTING.md`, the contracts README, the
  API README and `CHANGELOG.md`.
- **Measurement**: `crates/domain/examples/measure_worst_case.rs` and
  `docs/10-project/handoffs/GRAPH-002-measurement.md`.

## Checks (at candidate `321cf040`)

Passed: `cargo fmt --all -- --check`; `cargo clippy --workspace --all-targets -- -D warnings` (no
warnings); `cargo test --workspace` — **77 tests**, including 11 API tests of which 9 exercise the route
and the corpus; `pnpm typecheck`; `pnpm lint`; `pnpm test` — **94 tests** (9 contracts, 2 UI primitives,
83 web); `pnpm contracts:check`; `pnpm build`; `pnpm e2e` — **10 Chromium journeys**, three of them
sending committed fixture bytes to the real route; `python3 scripts/check_repo.py`. No servers left
running.

Not run: remote CI (no configured remote), a combined integration merge, cross-browser testing,
accessibility audit, concurrent-load measurement, or clean-machine installation.

## Decisions and deviations from the packet

- Unreadable input answers **HTTP 200 with a report** (the packet allowed 200 or 400): one client shape
  was preferred over a second error format.
- The body limit uses axum's `DefaultBodyLimit` rather than a `tower-http` limit layer — the same
  before-parsing refusal with no new dependency feature.
- The report lives in `crates/domain` as planned, so the browser type is generated rather than written.

## Known issues

- **The declared limits are inconsistent.** A document at the collection maxima (5 000 nodes,
  20 000 edges) serializes to 2 127 965 bytes, above the 2 MiB document limit, so it is refused with 413
  before validation. Three measurements are recorded, three reconciliation options are listed, and the
  choice is returned to review rather than patched — changing either constant is a contract change.
- The route is **unauthenticated**. ADR-0008 states that authentication and rate limiting must be
  designed and reviewed before any public exposure.
- The validator is stateless, so it enforces nothing at write time for a future persistent store.
- Everything sits on an unreviewed stack; this candidate compounds that, which is why nothing is
  integrated.

## Exact next action

The user reviews the stack (`2e272b4d`) and this candidate (`321cf040`). If approved, the integrator
merges in dependency order, reruns combined checks on the merged result and reconciles state to DONE. If
changes are requested, address them in the owning branch and request re-review. The limit inconsistency
and the unauthenticated surface need decisions from the user or the reviewer.

Receiving owner: the next session or human continuing Azmuth HLD; read `AGENTS.md`,
`PROJECT_STATE.yaml` and this handoff first.

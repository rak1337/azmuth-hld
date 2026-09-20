# GRAPH-002 authorization (user direction)

Status: RECORDED USER DIRECTION. This is **not** a review, contains **no** verdict, and must never be
cited as approval. It records that the user authorized starting GRAPH-002 while deferring review.

Date: 2026-09-20
Recorded by: DeepSeek integrator, session `session-aa07373d-fb85-413b-b445-5ce57a3b4930`.

## Verbatim user direction

1. Previous turn, after the R07b packet was presented: **"ill review this later, you continue with the
   next phase of the implementation"**
2. Immediately before that, the user had responded **"continue"** to the remediation completion report,
   in which the two remaining decision points were stated as (a) a Codex re-review of the stack and
   (b) authorizing GRAPH-002.

## What this authorizes

- Implementing **GRAPH-002 — Semantic validation boundary**, exactly as scoped in
  `docs/10-project/tasks/GRAPH-002.md`: the generated versioned `ValidationReport` contract, the
  `POST /graphs/validate` route, bounds at the parse boundary, three-state editor integration, corpus
  parity and cross-process evidence, ADR-0008, documentation and a recorded measurement.
- Branch: `deepseek/graph-002`, stacked on the remediated stack tip
  `2e272b4da3f1bc364d9d6e4c16ada4f622eb03ef`.

## What this does not authorize

- Integration of any candidate into `main`.
- Any DONE, release, deployment or CI claim.
- Any scope beyond GRAPH-002: no graph CRUD, persistence, authentication, telemetry, repository
  ingestion, digital twin, 3D or billing; KNOW-001 and deriving a simulation model from the System Graph
  remain unauthorized.
- Any claim that a Codex review exists.

## Review status recorded honestly

- The user is reviewing **later**. The pre-code review of the GRAPH-002 packet is therefore **deferred by
  the user**, not satisfied and not permanently waived.
- The stacked Codex review of BOOT-001/GRAPH-001/UI-001/SIM-001 remains outstanding with verdict
  **CHANGES_REQUESTED** in force against the superseded SHAs; its remediation is complete and awaiting
  re-review.
- When the user reviews, the pre-code decisions in the GRAPH-002 packet (report ownership, the
  `MALFORMED_DOCUMENT` code addition, the unparseable-input response shape, and the API-unavailable
  degradation rule) are the first things to examine, together with the remediated stack.

## Limitations and invalidation

- `REVIEW_POLICY.md` permits only the user to defer or override the review requirement; this record
  documents a user decision and the agent did not author it.
- File checks can validate the shape of this record; they cannot authenticate identity.
- Invalidated by: the user withdrawing the direction, a change of scope, or a changed base.
- Any candidate produced under this direction is unreviewed and must be reviewed at its recorded SHA
  before integration.

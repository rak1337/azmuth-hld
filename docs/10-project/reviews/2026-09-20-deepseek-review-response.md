# DeepSeek response to the Codex stacked review

**Status:** record, immutable history. Never edit; add a new record.

Task: BOOT-001 / GRAPH-001 / UI-001 / SIM-001 remediation.
Reviewer: Codex. Review: `docs/10-project/reviews/2026-09-20-codex-stacked-review.md`, verdict
**CHANGES_REQUESTED** at candidates `d20fb27`, `f1bc746`, `7ac12a0`, `522caef`.
Implementer: DeepSeek session `session-aa07373d-fb85-413b-b445-5ce57a3b4930`. Date: 2026-09-20.

This is the acknowledgement and remediation plan required by the review's "Required DeepSeek response"
section. **Reviewer verdicts are left exactly as recorded and are not reinterpreted.** This document is
not a review, not an approval, and not a claim that anything is fixed: final dispositions with evidence
follow in a separate disposition table after the fixes are executed and verified.

## Acknowledgement

All nine findings are accepted as reported. R01 and R02 are treated as the priority. No product feature
work is added as part of remediation, and no scope is expanded without returning to review.

| ID | Ack | Owning branch | Planned disposition | Regression planned for the reported trigger |
|---|---|---|---|---|
| R01 | Accepted | `deepseek/sim-001` | Fix, model version bump | Unfinished intervals at the boundary; multi-server; cancellation and event budget; repeated metrics reads; snapshot resume |
| R02 | Accepted | `deepseek/ui-001` | Fix | `node-9007199254740992`, larger and long suffixes, collisions, bounded completion |
| R03 | Accepted | `deepseek/sim-001` | Fix | Cutoff between events; next event exceeding both limits; equal limits; event exactly on the boundary |
| R04 | Accepted | `deepseek/ui-001` | Fix | Deleting `svc-api` from `hierarchy.json`, validated by the authoritative rules; undo/redo; descendants; incident edges |
| R05 | Accepted | `deepseek/ui-001` | Fix | Incoming and outgoing edges for each relevant kind transition; undo/redo |
| R06 | Accepted | `deepseek/ui-001` | Fix | Unsubmitted draft on A cannot affect B; browser regression |
| R07 | Accepted | `deepseek/graph-001` + `deepseek/ui-001` | Partly fix, partly return to review | Invalid corpus parity; failed load/save leaves document and storage intact; byte limit at the parse boundary |
| R08 | Accepted | `deepseek/sim-001` | Fix | Full range, single value and near-maximum; engine-level accept-or-reject under debug and release |
| R09 | Accepted | `deepseek/graph-001` | Fix | Gate proven to fail when a generated declaration is deliberately changed |

## Corrections to earlier claims

- R01: my analytic backlog fixture asserted `busy_ms = 780` over a 950 ms window while the server was in
  fact occupied for the whole window. The test encoded the defect rather than catching it. The
  expectation will be corrected to the true observation-boundary value and the model version bumped,
  because utilisation semantics change.
- R07: the UI reported a successful import after schema-only validation, and my handoff described
  schema-plus-Rust as one chain when the UI never invoked the Rust rules. The reviewer is right that the
  nine `validate__*.json` fixtures pass the schema. The UI will stop reporting success for anything it
  cannot establish.
- R03: I described `covered_ms` as "the planned window when it was reached, otherwise elapsed time",
  which let the planned duration outrank a tighter time budget. The cutoff will be a single computed
  value.

## R07 scope decision (returns to pre-review)

R07's required fix names escalation: "If executing Rust requires a new bridge/route outside the current
scope, propose that focused plan first." The authorized scope is GRAPH-001, UI-001 and SIM-001; no task
authorizes a transport surface, and `REVIEW_POLICY.md` plus `azmuth-hld-review-response` require
architecture changes to return to pre-review. I therefore split R07:

- **R07a — fixed in scope.** Generate every constraint Rust *can* express into the committed artifacts
  (schema version pattern, identifier shape and length, node/edge count maxima, numeric bounds,
  per-kind configuration rules and the relationship matrix), regenerate the JSON Schema and the browser
  types from that single Rust source, enforce them at the real parse boundary, and add parity tests over
  the committed invalid corpus. No rule is forked by hand in TypeScript.
- **R07b — returned to review as a focused plan.** Duplicate identifiers, dangling edge endpoints,
  missing parents and containment cycles are referential invariants that JSON Schema cannot express.
  Enforcing them in the browser requires invoking the authoritative Rust validator over a transport
  boundary that no current task authorizes. Until that plan is reviewed and approved, the UI will:
  label an import as **structurally validated only, semantic rules not verified**, never report a
  successful import, and never replace the current document when the structural check fails.

I am not implementing the bridge unilaterally.

## Review follow-ups also accepted

- Main's coordination docs will be reconciled: `AGENTS.md` still describes a BOOT-001-only scope, and
  `PROJECT_STATE.yaml` reports `current_milestone: M0.5` while `milestone_file` points at `M0.1.md`
  (the only per-milestone document that exists; M0.2–M0.5 are tracked in `MILESTONES.md`).
- SIM-001 will gain checked construction bounds so caller-supplied server counts cannot force a huge
  allocation before event processing; the resource model stays a declared non-claim.
- The benchmark query parameter will be capped and treated as dev/test-only.
- The contract round-trip evidence will be described accurately: the current pair exchanges the same
  committed bytes across two languages but is not a cross-process emitted-bytes exchange.

## Sequencing

Fixes land in the owning branches, then the stack is reconciled in dependency order because each
candidate is based on the one below it:

1. `deepseek/graph-001` — R09, R07a. New candidate.
2. `deepseek/ui-001` — rebased onto the new GRAPH-001 candidate; R02, R04, R05, R06, R07b. New candidate.
3. `deepseek/sim-001` — rebased onto the new UI-001 candidate; R01, R03, R08. New candidate.
4. Combined checks rerun at the top of the stack; new SHAs recorded; disposition table with executed
   evidence; Codex re-review requested.

BOOT-001 is approved at `d20fb27` for the bootstrap only and will not be modified, so its approval is
not disturbed. Integration into `main` and any DONE claim remain blocked. Rewritten candidates do not
inherit any prior approval and must be re-reviewed at their new SHAs.

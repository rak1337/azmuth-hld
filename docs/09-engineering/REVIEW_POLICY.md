# Codex review contract

**Status:** living policy.

This policy comes from the user's explicit request that other models refer to Codex input before and after coding. It applies to Cursor, Claude Code, DeepSeek and Codex implementation sessions. The initial documentation preparation is self-checked and is not an approval to implement.

## Before coding

1. Prepare a task using the task template: bounded scope, non-goals, dependencies, paths/contracts, acceptance criteria, test plan and risks.
2. Record base commit, task/plan revision (commit or content digest), implementing model/harness and branch/worktree.
3. Ask Codex to review that packet. Persist the actual response in a review record, including reviewer identity/session, date, reviewed base and plan revision, findings, disposition and explicit verdict: APPROVED, CHANGES_REQUESTED or BLOCKED. Never infer APPROVED from silence.
4. The implementing model reads the review and records an acknowledgement, with a response to each finding. A corrected plan needs Codex approval. Only approved scope may move from READY to IN_PROGRESS after the user pause is lifted.

Changed scope, domain contracts, architecture, dependencies or materially changed base invalidate pre-code approval. Return to plan review. An unchanged plan on an unchanged base does not need repeated permission.

## After coding

Commit the candidate on the task branch and provide Codex the base SHA, candidate SHA, full diff scope, acceptance evidence, commands/results, documentation updates and remaining risks. Candidate code must be clean; uncommitted product changes make the packet incomplete.

Codex reviews correctness, scope, contracts, regressions, security where relevant, tests, UX and evidence. Each finding has ID, severity P0–P3, affected file/line, impact, required resolution and validation expectation. Implementers respond with fixed/disputed/deferred plus evidence. Disputes return to Codex; they are not silently dismissed.

P0/P1/P2 findings block integration until fixed or explicitly accepted with rationale by Codex and, for a product/security tradeoff, the user. P3 follow-ups need an owner and task. Approval states which exact candidate SHA was reviewed and any limitations. Every subsequent code change invalidates post-code approval and needs scoped re-review. Review-fix work within approved scope does not need a new pre-code review.

## Integration and durable evidence

Only the designated integrator integrates an approved candidate. Record review documents in a follow-up metadata commit referencing the reviewed code SHA; this avoids the impossible requirement of a review commit containing its own SHA. Metadata-only review/handoff commits do not invalidate approval if they change no product, build, contract or test inputs. Verify that condition from the diff.

Rebase, merge conflict resolution or integration changes require review of the resulting candidate and relevant combined tests. Passing isolated branches is insufficient. Do not mark DONE until the integrated result is validated and Codex approves any changed candidate. No direct-to-main coding or self-approved implementation; a distinct Codex review pass must inspect the actual evidence even if Codex authored the change.

## Limitations

Files and CI can validate record shape and links; they cannot authenticate a model identity or force a harness to obey. No remote, branch protection or authenticated review service is configured. Future protected-branch required checks and human/Codex review attestation should enforce integration gates. Do not claim these controls exist already. Models must not forge attestations or edit another reviewer's verdict.

When review is unavailable, prepare the packet and record BLOCKED. Do not bypass the user's review requirement. Explicit user overrides must be recorded with exact scope and date; agents cannot create their own overrides.

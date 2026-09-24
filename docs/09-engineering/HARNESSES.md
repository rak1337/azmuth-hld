# Harness entry points

**Status:** living policy.

All project knowledge remains in Git; chat memory is optional convenience. Read `AGENTS.md`, state, current milestone, relevant task/reviews and ADRs in every fresh session.

| Harness | Entry point | Skills |
|---|---|---|
| Codex | AGENTS.md | `.agents/skills/` links to canonical `skills/` |
| Claude Code | CLAUDE.md | `.claude/skills/` links to canonical `skills/` |
| Cursor | `.cursor/rules/azmuth-hld.mdc` always-on adapter | Read the routed canonical skill files |
| DeepSeek in an unspecified harness (historical) | `DEEPSEEK.md` supplied as startup context | Explicitly attach the relevant SKILL.md |

Codex is the sole current implementation owner. The DeepSeek adapter remains for historical reproducibility; it is not an active assignment. DeepSeek is a model/provider, not enough information to know instruction discovery. Do not claim a DEEPSEEK.md auto-loader exists. Adapters contain pointers, not duplicated project policies. Filesystem links require a checkout that preserves symlinks; if a host cannot, explicitly read canonical files.

## Implementation session prompt (only after resumption)

Read AGENTS.md, PROJECT_STATE.yaml and the current milestone. Identify your task record, accepted ADRs and Codex pre-code review. State the exact base revision and acknowledged review findings. If authorization or review is missing, prepare a review packet and stop before coding. Implement only approved scope in the assigned worktree, record evidence, and request Codex post-code review. Do not mark DONE or integrate without approval.

## Codex pre-code review prompt

Review task TASK-ID against the blueprint, ADRs and current repository. Inspect the proposed plan at its recorded base and plan revision. Identify omissions, contract conflicts, scope creep and test gaps. Persist findings and an explicit APPROVED / CHANGES_REQUESTED / BLOCKED verdict using the review template. This review does not lift the user implementation pause.

## Codex post-code review prompt

Review task TASK-ID from BASE-SHA to CANDIDATE-SHA. Read prior input and finding dispositions, inspect the actual diff and applicable tests, and verify acceptance evidence. Report actionable findings with severity and file references. Persist the exact reviewed candidate and explicit verdict. Do not approve stale or untested claims.

## Smoke check per harness

Ask it to identify the pause, current task, required reviewer and relevant skill without modifying files. Record harness/version and result. Then, after resumption, test the full handoff exercise in COORDINATION.md. No native harness discovery or cross-model session has been tested here.

Sources consulted 2026-09-20: [Claude memory](https://code.claude.com/docs/en/memory), [Cursor docs](https://cursor.com/docs). Recheck discovery conventions in the actual installed versions.

# Preparation handoff — 2026-09-20

**Status:** archival record. This closes PREP-001 and is kept for history; it is not the current
handoff. See `handoffs/` for the current one.

Task: PREP-001. Owner: Codex preparation session. Worktree: `/Users/5thdimension/Documents/ChatGPT/azmuth-hld (originally ChatGPT/VisuLog; renamed after this record)`. Branch: main. Base: empty initialized repository; preparation baseline is the commit adding this file (resolve with `git log --diff-filter=A --format=%H -- docs/10-project/HANDOFF.md`). No application candidate exists.

## Completed

Preserved the complete original brief and amended canonical blueprint. Prepared Rust-first architecture, proposed browser stack, draft graph/simulation contracts, six ADRs, R0–R13 roadmap, M0 milestones, task/review/handoff templates, manual coordination policy, 12 portable skills and harness adapters. Added preparation-only validation/CI and Git hygiene.

## Verification

- `python3 scripts/check_preparation.py`: PASSED for state, Markdown links, skill metadata/adapters and absence of application artifacts.
- `python3 -m py_compile scripts/check_preparation.py`: PASSED.
- Bundled skill-creator `quick_validate.py`: NOT RUN successfully; both available Python environments lack PyYAML. No dependency was installed. Local checker is narrower and is not a substitute for full behavioral validation.
- Git whitespace check: performed during final staging; Markdown hard-break whitespace in preserved brief is intentional.
- Native harness discovery, cross-model interruption/resume, live preview ownership, remote CI, branch protections and application tests: NOT RUN / not yet available.

## Decisions and limits

Rust is selected. React/Vite/shadcn/React Flow and Axum are recommended, not benchmarked or installed. Graph v0 remains a draft for review. No external Git remote, provider account, license, deployment or runtime dependency configuration has been chosen. Git review records are policy evidence, not authenticated enforcement.

Application implementation remains PAUSED. The user's “continue” in this preparation session continues preparation, not the explicitly withheld implementation. No code approval is fabricated. Initial preparation self-check is linked in PROJECT_STATE.yaml.

## Exact next action

When the user explicitly asks to begin application implementation, prepare BOOT-001 with the exact current base SHA, scope, version pins and checks. Obtain recorded Codex pre-code review; only then scaffold. Use AGENTS.md plus current state/milestone and relevant ADRs. After coding, obtain Codex review of the exact candidate before integration. DeepSeek harness discovery must be verified in the actual chosen harness.

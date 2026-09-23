# REPO-001 integration and active UI rebuild

**Status:** current handoff, 2026-09-23.

Task REPO-001. Sole owner, reviewer and integrator: Codex desktop. Base `bf18859`; branch `codex/repo-audit` in `.worktrees/codex-repo-audit`; reviewed product candidate `71f58a5912ad5aad83ae96f94a60f21266d43bd2`; metadata tip and main integration `2fe05479050ce425b624e783a3c26919b7009ebf`. Main worktree `/Users/5thdimension/Documents/ChatGPT/azmuth-hld` preserves the pre-existing untracked `apps/web/src/styles 2.css`.

The user requested a full repository cleanup, clear backend/frontend ownership, protocol review and a running app. [REPO-001](../tasks/REPO-001.md) and its [pre-code](../reviews/2026-09-23-repo001-pre-code.md) and [post-code](../reviews/2026-09-23-repo001-post-code.md) passes scope the completed cleanup. The root README maps all executable layers and has current run/check commands. Architecture and local development docs no longer claim the stack is unimplemented. Three frontend files with no imports were removed; historical handoffs, reviews, ADRs and evidence were retained. The [local HTTP audit](../../09-engineering/PROTOCOL_AUDIT.md) documents route framing and the CPU-in-async-handler follow-up.

Passed at candidate: repository integrity, generated contract drift, pnpm typecheck, lint, 381 unit tests, web build, Rust format, clippy and workspace tests. Main repository integrity passed after fast-forward. Browser/deployment checks were not run for this cleanup; the active UI candidate is tested separately. Existing bundle-size warning and earlier combined-stack CHANGES_REQUESTED review remain. REPO-001 is scoped approved and integrated, not a whole-product DONE claim.

The UI-010 rebuild is active in `.worktrees/codex-ui-rebuild` on `codex/ui-rebuild`; it remains unintegrated. Its task-owned preview is web `127.0.0.1:5195` and API `127.0.0.1:8095`, both launched from that worktree and health-checked. Do not disturb the older UI-008 preview at 5187/8087 or historical dirty worktrees. The UI candidate has 19 targeted browser journeys passing and 381 unit tests, but the full historical browser suite requires rebaseline; no post-code verdict exists yet.

Next: finish UI-010 visual and browser evidence, review the exact candidate, then integrate against this updated main. After that, scope the CPU concurrency/auth boundary follow-up before any non-local API use. Codex remains the receiving owner.

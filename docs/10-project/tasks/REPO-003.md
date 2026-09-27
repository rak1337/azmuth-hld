# REPO-003 — Remove dead test scaffolding and make verification safe

**Status:** candidate `901180f` APPROVED by [scoped post-code review](../reviews/2026-09-27-repo003-post-code.md), integrated into main at `84fa117`; not DONE. **Owner/integrator:** Codex desktop, sole owner. **Branch/worktree:** `codex/repo-003`, `.worktrees/codex-repo-003`. **Base:** `34608dedc6fcbf7989e4b436f025ed6440ee0df3`. **Priority:** P1. **Authorization:** user's 2026-09-25 instruction to completely refactor the cluttered repository and remove unnecessary material.

## Goal and scope

Make the active frontend/backend/test layout legible and remove files that have no active path. Delete the six milestone-specific Playwright configs (`playwright.ui002.config.ts` through `playwright.ui007.config.ts`) and the two fully skipped, superseded UI-001 browser specs (`tests/e2e/workbench.spec.ts`, `tests/e2e/review-regressions.spec.ts`). Keep Git history for reproduction. Refactor `scripts/verify_candidate.sh` to use a unique script-owned scratch worktree, never remove a pre-existing worktree, use per-run logs and report the retained path on failure. Use only the active `playwright.config.ts` when `--e2e` is requested. Set the active suite to two workers, matching the local API's two-job admission cap, after two default five-worker runs each saw one HTTP 503 under parallel setup. Update `tests/README.md`, root `README.md`, two stale visible “system tree” strings, and inaccurate live transport/persistence comments. Index this packet and its review in living docs.

No Rust domain, contract, API behavior, schema, simulation, dependency, deployment or public exposure change. Preserve all immutable reviews/handoffs, ADRs, historical task packets, historical worktrees and the user-owned untracked `apps/web/src/styles 2.css`.

## Acceptance and evidence

1. No tracked legacy Playwright configs or fully skipped specs remain; `pnpm e2e` lists only active tests and runs zero skipped tests, with concurrency within the local API limit. The active browser config and benchmark config remain.
2. Running `scripts/verify_candidate.sh` cannot remove a pre-existing worktree. It creates a unique scratch checkout; success removes only that checkout, failure keeps it and prints its path. Exercise both paths without touching user previews.
3. Tests and root README identify active browser checks, frontend, backend and contract sources; visible empty-state copy names the current Commands path.
4. Live protocol wording accurately states the explicit unverified-load choice when the validator is unreachable; no product semantics change.
5. On exact candidate: `python3 scripts/check_repo.py`, shell syntax, `pnpm typecheck`, `pnpm lint`, `pnpm test`, `pnpm contracts:check`, `pnpm build`, Chromium E2E, Rust fmt/clippy/test as relevant, and `git diff --check`; post-code review inspects diff and actual evidence.

**Risks:** the old skipped specs may be referenced by historical text; keep that text unchanged. The verifier's end-to-end mode occupies default local ports only if free. Copy changes require a browser smoke check, while full design-state evidence remains tracked under UI-012.

**ADRs:** none changed. **Current handoff:** `docs/10-project/handoffs/2026-09-25-repo002-integration.md`. **Pre-code review:** `2026-09-25-repo003-pre-code.md`; owner acknowledges REPO003-P01. **Post-code review:** `2026-09-27-repo003-post-code.md` at `901180f`; REPO003-P01 fixed.

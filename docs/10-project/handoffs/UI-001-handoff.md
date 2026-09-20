# UI-001 handoff — 2026-09-20

**Status:** record, immutable history. Never edit; add a new handoff.

## Identity

- Task: UI-001 — Canvas and design spike, `docs/10-project/tasks/UI-001.md`.
- Owner: DeepSeek implementer/integrator, session `session-aa07373d-fb85-413b-b445-5ce57a3b4930`.
  Implementation was delegated to a DeepSeek subagent working only inside the task worktree; every claim
  below was re-run and verified by the integrator, not accepted from the subagent's summary.
- Branch: `deepseek/ui-001`. Worktree: `.worktrees/ui-001`.
- Base SHA (stacked on the unreviewed GRAPH-001 candidate): `f1bc74605b4c2d3f75cfa67f7f82472c5777e357`.
- Candidate SHA: `7ac12a0e37271dc0fc2ab979bb7926e3ada0b7b9`. Working tree clean.
- Plan revision: `eccddc760387062d0fd213ae68df9a6d6fbaa51d` on `main`, cherry-picked into the branch as
  `f3691e98d8fcd71615c6fd68da94c0b65f22821b` so the branch contains its own packet.
- Status: **implemented and verified locally; UNREVIEWED; not integrated. Not DONE.**

## Authorization

Covered by `docs/10-project/reviews/M0.2-M0.5-override-and-review-deferral.md`: UI-001 authorized,
pre-code review overridden, post-code review deferred by the user. No review exists and this handoff is
not an approval.

## Completed work

- `apps/web/src/graph/`: deterministic editor model and pure reducer (add, rename, kind change with
  configuration reset, configure, move, delete with edge cleanup, select, load, reset, undo, redo) plus
  Ajv-validated `localStorage` persistence against the committed JSON Schema.
- `apps/web/src/components/`: React Flow canvas, semantic `role="tree"` system tree with roving tabindex,
  inspector and toolbar.
- `apps/web/src/App.tsx` recomposed; the API health indicator and its text status are retained.
- `tests/e2e/workbench.spec.ts`: pointer-free journey (add, tree-select, rename, delete, focus check,
  undo, redo, save, reload, load) and a corrupt-document journey.
- `tests/benchmark/` + `playwright.benchmark.config.ts`: measured deterministic 500-node run writing
  `docs/10-project/handoffs/UI-001-benchmark.md`.
- Docs: `apps/web/README.md`, `tests/README.md`, `CHANGELOG.md`, benchmark record.

## Checks (re-run by the integrator at candidate `7ac12a0`)

Passed: `pnpm typecheck`; `pnpm lint` (0 problems); `pnpm test` — 7 contracts + 2 ui + 53 web = 62 tests;
`pnpm contracts:check`; `pnpm build`; `pnpm e2e` — 4 browser journeys; `pnpm --filter @azmuth-hld/web
benchmark` — 1 measured run; `cargo test --workspace` — 16 tests, unaffected; `python3
scripts/check_repo.py`. No servers left running.

Also audited: no `Math.random`, `Date.now`, `console`, `any`, or `eslint-disable` in app or test code;
no files outside `apps/`, `tests/`, the benchmark doc and the changelog were modified.

Not run: CI (no remote); combined integration tests on a merge; any deployment check; a second browser,
machine or repeated benchmark; WCAG conformance testing; memory and drag-latency measurement.

## Benchmark (single run)

Apple M4, 10 cores, 16.0 GiB RAM, Chromium 153.0.8010.12, 1280×720: 500 nodes / 499 edges, document
start → 500 rendered node elements **288.00 ms**; 12 zoom-interaction frame deltas min 16.60 / median
16.70 / max 16.70 ms. The record states it is one local measurement, not a budget, and that headless
frame deltas are not a display frame budget.

## Deviations and known issues

- `apps/web/tsconfig.json` gained `resolveJsonModule` to import the committed JSON Schema.
- `apps/web/src/test-setup.ts` stubs `ResizeObserver`/`DOMMatrixReadOnly`, which jsdom lacks, so the real
  canvas renders in unit tests instead of being mocked away.
- The "Causal timeline" region is kept as an explicit empty state; deleting a documented region would
  have been worse than stating it is empty.
- The production bundle grew from ~223 kB to ~557 kB (React Flow plus Ajv). No budget is claimed, but this
  should be examined when reviews resume.
- `localStorage` is a spike convenience, not a persistence design; the UI states that Rust remains the
  authoritative validator and that no HTTP import route exists yet.
- The canvas is not accessible on its own; the tree is the accessible path and no WCAG conformance is
  claimed.
- Everything stacks on two unreviewed candidates (`d20fb27`, `f1bc746`).

## Exact next action

Implement SIM-001 (deterministic engine spike) on a branch stacked on
`7ac12a0e37271dc0fc2ab979bb7926e3ada0b7b9` per ADR-0004, or, if the user resumes reviews first, review
BOOT-001, GRAPH-001 and UI-001 at their recorded SHAs in dependency order and integrate only what is
approved. KNOW-001 and all deferred areas remain unauthorized.

Receiving owner: the next session or human continuing Azmuth HLD; read `AGENTS.md`,
`PROJECT_STATE.yaml` and this handoff first.

# RENAME-001 handoff — 2026-09-20

**Status:** record, immutable history. Never edit; add a new handoff.

## Identity

- Task: RENAME-001 — project and repository rename to Azmuth. Decision: ADR-0009.
- Owner: DeepSeek implementer/integrator, session `session-aa07373d-fb85-413b-b445-5ce57a3b4930`.
- `main` change: `df91ccf` (docs, state, adapters, skills, checker, coordination).
- Branch: `deepseek/rename-azmuth`. Worktree: `.worktrees/rename-azmuth`.
- Base SHA: `321cf04019bea10aadaf6e7c8079605a6ae5151d` (GRAPH-002 tip, itself on the remediated stack).
- Candidate SHA: `8fd487c0fec313d01e5539752bb4f8e5dc1bddcb`. Working tree clean.
- Status: **implemented and verified locally; UNREVIEWED; not integrated.**

## Authorization

Recorded in `docs/10-project/decisions/ADR-0009-project-rename.md`: the user directed "change the
project/repo name to azmuth and refactor wherever necessary". The rename is authorized; no review verdict
exists and the user is reviewing the stack later.

## What changed

Display name **Azmuth**; machine identifiers **azmuth**.

- Crates `azmuth-domain`, `azmuth-simulation`, `azmuth-api`; Rust module paths `azmuth_domain`,
  `azmuth_simulation`, `azmuth_api`.
- npm packages `@azmuth/web`, `@azmuth/ui`, `@azmuth/contracts`, with every import and workspace
  reference updated.
- `AZMUTH_API_ADDR`, `AZMUTH_LOG`, service name `azmuth-api`, CSS prefix `azmuth-button`, browser storage
  key `azmuth.system-graph.0.1.0`.
- Twelve skill directories renamed to `azmuth-*`, with frontmatter, `skills/INDEX.md` and the
  `.agents/skills` and `.claude/skills` symlinks updated, plus `.cursor/rules/azmuth.mdc`.
- `Cargo.lock` and `pnpm-lock.yaml` regenerated (package names changed); the contract artifacts
  regenerated from Rust and the drift gate re-verified, so nothing generated was hand-edited.
- `cargo fmt` re-sorted imports because `azmuth_domain` now sorts before `serde`.
- Applied on `main` and on this stacked branch, deliberately **without** rewriting the recorded candidate
  SHAs, so the pending re-review of `2e272b4d` and `321cf040` is not invalidated.

## Deliberately unchanged

- The external Codex review record keeps its own sentence: "user-requested review in the VisuLog task".
  Another model's record is not rewritten for a cosmetic reason.
- The historical brief contains no occurrence of the old name, so nothing historical was touched.
- The on-disk checkout directory and the absolute worktree paths in `coordination/ASSIGNMENTS.json` are
  unchanged: Git does not track the directory name, and this session cannot rename its own workspace.

## Checks (at candidate `8fd487c0`)

Passed: `cargo fmt --all -- --check`; `cargo clippy --workspace --all-targets -- -D warnings` (no
warnings); `cargo test --workspace` — **77 tests**; `pnpm install`; `pnpm typecheck`; `pnpm lint`;
`pnpm test` — **94 tests**; `pnpm contracts:check`; `pnpm build`; `pnpm e2e` — **10 Chromium journeys**;
`python3 scripts/check_repo.py`. A grep for the old name outside the reviewer's record returns nothing,
and a grep for a mistyped variant returns nothing. No servers left running.

Not run: remote CI (no remote), a combined integration merge, cross-browser testing, accessibility audit,
clean-machine install.

## Known issues and consequences

- **Stored graphs are orphaned.** Anything saved under `visulog.system-graph.0.1.0` is no longer read.
  No migration shim was added: this is unreleased spike code with no users, and a permanent compatibility
  path for a pre-release rename is worse than a recorded consequence. The editor reports "No saved graph
  in local storage", which is accurate.
- **The directory is not renamed.** `/Users/5thdimension/Documents/ChatGPT/VisuLog` still carries the old
  name; renaming it is a user/host action. If it is renamed, the absolute worktree paths in
  `coordination/ASSIGNMENTS.json` must be updated in the same change.
- The runtime context of this session keeps the old workspace path, so tool output will continue to show
  it until the directory is renamed.
- Everything still sits on an unreviewed stack; the rename compounds that, which is why nothing is
  integrated.

## Exact next action

The user reviews the stack (`2e272b4d`, `321cf040`) and this rename (`8fd487c0`). If approved, the
integrator merges in dependency order, reruns combined checks on the merged result and reconciles state
to DONE. Renaming the on-disk directory is a separate user action that should be paired with the
`ASSIGNMENTS.json` path update.

Receiving owner: the next session or human continuing Azmuth; read `AGENTS.md`, `PROJECT_STATE.yaml` and
this handoff first.

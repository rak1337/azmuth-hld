# RENAME-002 handoff — 2026-09-20

**Status:** record, immutable history. Never edit; add a new handoff.

## Identity

- Task: RENAME-002 — corrected project name **Azmuth HLD** (`azmuth-hld`). Decision: ADR-0010, which
  supersedes ADR-0009.
- Owner: DeepSeek implementer/integrator, session `session-aa07373d-fb85-413b-b445-5ce57a3b4930`.
- `main` change: this handoff's commit, following `a2be12d`.
- Branch: `deepseek/rename-azmuth` (shared with RENAME-001; the branch name is a real ref and was left
  alone). Worktree: `.worktrees/rename-azmuth`.
- Base SHA: `8fd487c0fec313d01e5539752bb4f8e5dc1bddcb` (the RENAME-001 candidate).
- Candidate SHA: `3159597631ca1948b4fd4ad989dba38eaa9a4cfd`. Working tree clean.
- Checkout root after the user's rename: `/Users/5thdimension/Documents/ChatGPT/azmuth-hld`.
- Status: **implemented and verified locally; UNREVIEWED; not integrated.**

## Authorization

Explicit user direction: "name shall be azmuth-hld, please refactor accordingly wherver necessary". The
correction is authorized; no review verdict exists and the user is reviewing later.

## What changed

`Azmuth` → **`Azmuth HLD`** in prose; `azmuth` → **`azmuth-hld`** in identifiers.

- Crates `azmuth-hld-domain`, `azmuth-hld-simulation`, `azmuth-hld-api`; module paths `azmuth_hld_*`.
- npm packages `@azmuth-hld/web`, `@azmuth-hld/ui`, `@azmuth-hld/contracts` and every import.
- `AZMUTH_HLD_API_ADDR`, `AZMUTH_HLD_LOG`, service `azmuth-hld-api`, CSS prefix `azmuth-hld-button`,
  storage key `azmuth-hld.system-graph.0.1.0`.
- Skill directories `azmuth-hld-*`, their frontmatter and index, the `.agents`/`.claude` symlinks, and
  `.cursor/rules/azmuth-hld.mdc`.
- `Cargo.lock` and `pnpm-lock.yaml` regenerated; contract artifacts regenerated from Rust and the drift
  gate re-verified. Nothing generated was hand-edited.

## Defects found and fixed during this pass

- **The first correction pass double-applied on npm scopes.** Running the substitution rules in sequence
  meant `@azmuth/` became `@azmuth-hld/` and the next rule then matched the inserted text, producing
  `@azmuth-hld-hld/*` in five files. Collapsed, and the rule order fixed on the branch so it cannot
  recur. Recorded in ADR-0010 rather than hidden.
- **Two historical notes were misdescribed** by the same pass: the RENAME-001 state note and assignment
  dependency read as if that task had renamed the project to "Azmuth HLD". Both now say what actually
  happened and point at RENAME-002.
- Carried over from the earlier pass: the mechanical rename had rewritten real filesystem paths; those
  were restored in `a2be12d` and the directory remains `VisuLog`.

## Deliberately archival

ADR-0009 (marked superseded, content otherwise untouched), the RENAME-001 handoff and its backlog/state
rows, and the external Codex review record all keep the name they recorded. The only `@azmuth/`
occurrences left in the repository are inside ADR-0009 and the RENAME-001 handoff, where they are
historical fact.

## Checks (at candidate `31595976`)
Passed: `cargo fmt --all -- --check`; `cargo clippy --workspace --all-targets -- -D warnings` (no
warnings); `cargo test --workspace` — **77 tests**; `pnpm install`; `pnpm typecheck`; `pnpm lint`;
`pnpm test` — **94 tests**; `pnpm contracts:check`; `pnpm build`; `pnpm e2e` — **10 Chromium journeys**;
`python3 scripts/check_repo.py`. Greps confirm no leftover old shapes outside the archival records and no
`hld-hld` double application. No servers left running.

Re-verified after the directory rename (clean rebuild): all of the above passes from
`/Users/5thdimension/Documents/ChatGPT/azmuth-hld`.

Not run: remote CI (no remote), a combined integration merge, cross-browser testing, accessibility
audit, clean-machine install.

## Known issues and consequences

- **Stored graphs are orphaned again.** The key changed to `azmuth-hld.system-graph.0.1.0`, so documents
  saved under either previous key are not read. No migration shim is added — the code is unreleased and
  unreviewed, and two compatibility paths for pre-release renames would be worse. The editor reports
  "No saved graph in local storage", which is accurate.
- **The directory was renamed by the user** from `VisuLog` to `azmuth-hld`, so the checkout now matches
  the project name. The seven absolute worktree paths in `coordination/ASSIGNMENTS.json` were updated in
  the same change and the moved git worktrees were repaired. The branch ref `deepseek/rename-azmuth` is
  deliberately unchanged.
- Everything sits on an unreviewed stack; nothing is integrated and no verdict exists.

- **Renaming the directory invalidated the build caches.** Compiled test binaries embed
  `CARGO_MANIFEST_DIR`, so the API's fixture-path tests failed with `NotFound` referring to the old path
  until `cargo clean` forced a rebuild. The rename branch was cleaned and re-verified after the move:
  `fmt`, Clippy, **77 Rust tests**, `pnpm typecheck`, `lint`, **94 JS tests**, the contract drift gate,
  `pnpm build` and **10 Chromium journeys** all pass from the new root. **The other five worktrees still
  hold caches baked with the old path** and need `cargo clean` before their checks are runnable; their
  recorded evidence at their own SHAs remains valid because no content changed.

## Exact next action

The user reviews the stack (`2e272b4d`, `321cf040`) and the rename (`31595976`). If approved, the
integrator merges in dependency order, reruns combined checks on the merged result and reconciles state
to DONE. The on-disk directory rename is done and the recorded paths are updated.

Receiving owner: the next session or human continuing Azmuth HLD; read `AGENTS.md`,
`PROJECT_STATE.yaml` and this handoff first.

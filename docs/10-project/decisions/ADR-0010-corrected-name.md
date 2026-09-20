# ADR-0010: Corrected project name — Azmuth HLD

Status: Accepted (explicit user direction, 2026-09-20). Supersedes ADR-0009.
Date: 2026-09-20

## Context

ADR-0009 renamed the project from **VisuLog** to **Azmuth**. The user then corrected the name: it is
**azmuth-hld**. ADR-0009 is left in place as the record of the decision actually taken at the time; this
ADR supersedes it rather than rewriting it, so the history of the naming stays legible.

## Decision

- **Display name: `Azmuth HLD`** — prose, headings and user-visible strings.
- **Machine name: `azmuth-hld`**, with the same casing rules ADR-0009 established:
  - crates `azmuth-hld-domain`, `azmuth-hld-simulation`, `azmuth-hld-api`; Rust module paths
    `azmuth_hld_domain`, `azmuth_hld_simulation`, `azmuth_hld_api`;
  - npm packages `@azmuth-hld/web`, `@azmuth-hld/ui`, `@azmuth-hld/contracts`;
  - environment variables `AZMUTH_HLD_API_ADDR` and `AZMUTH_HLD_LOG`; service name `azmuth-hld-api`;
  - CSS class prefix `azmuth-hld-button`; browser storage key `azmuth-hld.system-graph.0.1.0`;
  - skill directories `azmuth-hld-*` and `.cursor/rules/azmuth-hld.mdc`.
- **Archival records keep the name they recorded**: ADR-0009, the RENAME-001 handoff, the external Codex
  review record and the RENAME-001 backlog/state rows still say `Azmuth`, because they document a step
  that really happened under that name.
- **Real names are not branding**: the checkout directory and the git branch `deepseek/rename-azmuth`
  are unchanged. Renaming the directory remains a user/host action.

## Alternatives and consequences

Collapsing the crates to `azmuth-domain` with `Azmuth HLD` only as a display name was rejected: it would
leave the repository claiming two different project names, which is the inconsistency this correction
exists to remove. Keeping `azmuth` everywhere was rejected because the user corrected it explicitly.

Consequences accepted, in addition to those already recorded in ADR-0009:

- The storage key changes **again** (`azmuth.system-graph.0.1.0` → `azmuth-hld.system-graph.0.1.0`).
  Documents saved under either previous key are not read, and no migration shim is added: the code is
  unreleased and unreviewed, and two compatibility paths for pre-release renames would be worse than the
  documented consequence.
- `Cargo.lock` and `pnpm-lock.yaml` change again because package names changed; both are regenerated.
- The mechanical rename is applied once per tree. Applying the same substitution twice would produce
  `azmuth-hld-hld`; the first pass produced exactly that on npm scopes because the rules ran in
  sequence, and the repository records that defect and its fix rather than hiding it.

## Evidence and review references

The RENAME-002 task candidate, the repository integrity check and the full verification suite recorded in
`docs/10-project/handoffs/RENAME-002-handoff.md`. No review verdict exists; the user is reviewing later.

## Update: the directory was renamed

The user renamed the checkout from `VisuLog` to `azmuth-hld` on 2026-09-20, so the consequence recorded
above is satisfied rather than outstanding: the directory now matches the project name. The seven
absolute worktree paths in `coordination/ASSIGNMENTS.json` were updated in the same change, and the moved
git worktrees were repaired with `git worktree repair`. The branch ref `deepseek/rename-azmuth` is still
left alone, because it is a real name rather than branding.

One further consequence surfaced only after the move: **renaming the directory invalidates build
caches that embed absolute paths.** Compiled test binaries bake in `CARGO_MANIFEST_DIR`, so the API's
fixture-path tests failed with `NotFound` at the old path until `cargo clean` forced a rebuild. Every
worktree needs that clean rebuild before its checks are runnable again; no source change is involved, so
previously recorded evidence at each candidate SHA stays valid.

## Revisit conditions

If the name changes again, supersede this ADR rather than editing it, and regenerate lockfiles and
generated artifacts instead of hand-editing them.

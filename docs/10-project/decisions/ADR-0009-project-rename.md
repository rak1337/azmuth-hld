# ADR-0009: Project and repository rename to Azmuth

Status: Superseded by ADR-0010 (the name was corrected to Azmuth HLD). Originally accepted by explicit user direction, 2026-09-20.
Date: 2026-09-20

## Context

The project was prepared and implemented under the name **VisuLog**. The user directed that the project
and repository be renamed to **Azmuth** and that everything necessary be refactored. The name appears in
prose, in crate and package identifiers, in environment variables, in a browser storage key, in a CSS
class prefix and in the twelve project-local skill names.

## Decision

- **Display name: `Azmuth`** — prose, titles, headings and user-visible strings.
- **Machine identifiers: `azmuth`** — crate names (`azmuth-domain`, `azmuth-simulation`, `azmuth-api`),
  Rust module paths (`azmuth_domain`, `azmuth_simulation`, `azmuth_api`), npm packages (`@azmuth/web`,
  `@azmuth/ui`, `@azmuth/contracts`), environment variables (`AZMUTH_API_ADDR`, `AZMUTH_LOG`), the
  browser storage key (`azmuth.system-graph.0.1.0`), the CSS class prefix (`azmuth-button`) and the
  skill names (`azmuth-plan`, `azmuth-rust`, …).
- **Skill directories and adapters** are renamed, and the `.agents/skills` and `.claude/skills` symlinks
  are recreated so they resolve to the renamed directories. The Cursor rule file becomes
  `.cursor/rules/azmuth.mdc`.
- **Existing candidate SHAs are not rewritten.** The rename is applied on `main` and on a new branch
  stacked on the current tip, so the reviewed and pending-review revisions remain intact as history
  rather than being silently superseded.
- **Directory names inside the repository do not change**: `crates/domain`, `crates/simulation`,
  `apps/api`, `apps/web`, `packages/*` keep their paths; only package names and identifiers change.

## Alternatives and consequences

Renaming the crate *directories* as well was rejected: the paths carry no product name, and moving them
would churn every manifest, workspace member list and test path for no gain. Rewriting the stacked
candidates to rename them at their bases was rejected because it would invalidate the recorded review
SHAs while a re-review is pending.

Consequences accepted:

- `Cargo.lock` and `pnpm-lock.yaml` change because package names changed; both are regenerated, not
  hand-edited. Generated contract artifacts are regenerated from Rust rather than edited.
- **Stored graphs are orphaned by the key change.** Anything saved in the browser under
  `visulog.system-graph.0.1.0` is no longer read, because the editor now reads
  `azmuth.system-graph.0.1.0`. No migration is added: this is unreleased spike code with no users, and a
  permanent compatibility shim for a pre-release rename is worse than a documented consequence. The
  editor reports "No saved graph in local storage", which is accurate.
- **The on-disk checkout directory is not renamed by this change.** The repository root is
  `/Users/5thdimension/Documents/ChatGPT/VisuLog`, and renaming it is a user/host action: Git does not
  track the directory name, and the session workspace cannot rename itself. Absolute worktree paths in
  `coordination/ASSIGNMENTS.json` are real filesystem facts and are deliberately left as they are; they
  must be updated if the directory is renamed.
- The historical brief in `docs/reference/ORIGINAL_BRIEF.md` contains no occurrence of the old name, so
  no archival annotation is needed and nothing historical is rewritten.
- **The external reviewer's record is left verbatim.** `docs/10-project/reviews/2026-09-20-codex-stacked-review.md`
  still reads "user-requested review in the VisuLog task". It is Codex's document, and the project does
  not rewrite another model's record for a cosmetic reason. That sentence is the only intentional
  remaining mention of the old name in the repository.

## Evidence and review references

The rename task candidate, the repository integrity check and the full verification suite recorded in
the task handoff. No review verdict exists for the rename; the user is reviewing the stack later.

## Revisit conditions

If the project is renamed again, repeat this pattern: one `main` change plus one stacked branch, with
generated artifacts and lockfiles regenerated rather than edited. If a rename ever ships to users,
stored-data migration becomes mandatory rather than documented.

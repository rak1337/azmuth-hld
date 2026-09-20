# Changelog

**Status:** living. Nothing here is a release and nothing is deployed.

## Unreleased — 2026-09-20

Prepared the repository: Rust-first architecture, documentation set, manual coordination policy, review
policy, task/review/handoff templates, project-local skills and harness adapters.

Built, on candidate branches and unintegrated: the BOOT-001 executable workspaces, the System Graph
contract v0 (GRAPH-001), the canvas spike (UI-001), the deterministic simulation engine (SIM-001), the
semantic validation boundary (GRAPH-002), and the rename to Azmuth HLD (RENAME-001/RENAME-002).

Recorded a Codex stacked review with verdict CHANGES_REQUESTED (findings R01–R09) and remediated the
findings pending re-review.

The user rejected the UI-001 surface as unusable and not a visualizing tool, and authorized a full
workbench rebuild: UI-002 (dark-first workbench), SIM-002 (multi-station model, bounded event trace and
simulation route) and UI-003 (live playback, traffic animation and per-component drill-down). Adopted
the vendored `better-ui` interface skill family and `docs/02-ui/DESIGN_STANDARD.md` as the binding UI
standard. All three tasks are authorized and not started.

Consolidated the documentation and skills: added the documentation map, per-directory indexes, status
headers and a machine-checked structure gate; replaced two ADRs that were cited but never written; merged
twelve thin project skills into seven substantive ones.

Integrated the implemented stack into `main` (merge `2792681`), resolving 35 documentation and skill
conflicts and no code conflicts. `main` had previously carried zero implementation code. Verified on the
merged tree: `cargo fmt --check`, `cargo clippy --workspace --all-targets -- -D warnings` and
`cargo test --workspace` clean; `pnpm typecheck`, `pnpm lint`, 85 unit tests, `pnpm contracts:check` and
`pnpm build` all passing.

No product capability is released. Nothing is deployed. No task is DONE, and the integration carries no
Codex verdict: reviews remain deferred by the user.

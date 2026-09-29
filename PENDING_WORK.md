# Pending work

**Status:** active. Updated 2026-09-29. This is the short queue for the sole Codex owner. Historical task packets and review records are evidence, not separate instructions to reimplement completed code.

## Do now, before new features

1. **REPO-005 — simplify the repository.** Make the frontend (`apps/web`), backend (`apps/api`, `crates`), contracts (`packages/contracts`) and shared UI (`packages/ui`) easy to find. Remove redundant active documentation and skill wrappers, keep necessary decisions/review history findable, update navigation and integrity checks, and verify the resulting repo.
2. **Review current skills against current upstream sources.** Keep a small, useful, model-neutral set that both Codex and Claude can discover. Verify source, license, freshness and actual instruction format before adopting external skills; do not assert model-version compatibility without evidence.
3. **Reconcile progress records.** `PROJECT_STATE.yaml` is now a short live index; `BACKLOG.md` retains historical candidates. Keep pending work here and correct any remaining stale claims while retaining provenance.

## Product work after the restructure

1. **Loaded-graph UI:** the 25-component reference is still visually dense. Inspect dark/light states and improve path reading, hierarchy and drill-down against the user-shared references. The first-run screen was improved in UI-017, but that does not resolve the loaded graph.
2. **Combined validation:** run the meaningful Rust, frontend, contract and browser journeys on the restructured integrated tree; record any actual failures and fix them. Avoid tests that merely mirror implementation.
3. **API exposure safeguards:** authentication and rate limiting remain prerequisites for any public API; no deployment or public exposure is authorized. The local CPU admission boundary and validation guard are integrated.
4. **Review debt:** many historical branch packets say “not DONE” despite code already integrated. Reconcile statuses against the current integrated tree and exact review evidence; do not replay superseded branches or declare whole-product approval.
5. **GitHub Pull Shark:** direct pushes do not qualify. Genuine merged pull requests under the user's GitHub account are needed; this remains pending until authenticated PR access and suitable reviewable changes exist.

## Deferred until separately authorized

Repository ingestion, telemetry, digital twins, 3D, billing, deployment and further KNOW-001 work remain gated by `AGENTS.md`. The broad product vision does not turn these into current tasks.

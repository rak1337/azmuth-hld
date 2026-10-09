# Pending work

**Status:** local Design implementation technically reviewed atcdf7311. Updated2026-10-09. User visual satisfaction is unknown; no user approval inferred. Evidence and same-session scoped review are in PROJECT_STATE.yaml references.

## Design follow-ups

- Actual touch wiring, screen-reader speech and reduced-motion device behavior remain unexercised. Browser capabilities provide viewport/visibility only. These are documented follow-ups under the user's direction to proceed without waiting, not claimed passes.
- Reconcile remaining historical theme/layout browser expectations and verify current journeys. UI009/UI010/UI013/UI034 current paths updated (16 discovered); seven additional suites now dark-only (65 discovered). Remaining old template/toolbar/inspector paths and runtime verification are still open. Full historical browser suite green is not claimed.

## Separate project follow-ups

- Reconcile historical task statuses against exact review/integration evidence; preserve historical verdicts.
- Implement/verify local API authentication and rate limiting. Loopback guard and optional server-only bearer policy/shared request budget implemented; three security tests and API clippy passed. Credential comparison, proxy integration, broader security tests/full Rust checks and review remain. Deployment/public exposure require separate authorization.
- GitHub Pull Shark: suitable genuinely merged pull requests under the user account, subject to authenticated access.

## Boundaries

Local Design candidate is preserved on codex/dusk-workspace; main integration and whole-product DONE are unclaimed. Preserve domain/view separation and user work. Repository ingestion, telemetry, digital twins,3D,billing,deployment,cloud resources and further KNOW-001 work remain deferred. Development reload retains graph/layout, not camera/Undo; production persistence is explicit Save/Open.

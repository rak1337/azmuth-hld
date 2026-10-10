# Pending work

**Status:** local Design implementation technically reviewed atcdf7311. Updated2026-10-10. User visual satisfaction is unknown; no user approval inferred. Evidence and same-session scoped review are in PROJECT_STATE.yaml references.

**Current design direction (user2026-10-10):** Simulate’s vibrant colors with Design’s layout. Applied and browser-checked at73b52b2; preserve this baseline while completing the remaining queue.

## Design follow-ups

- Actual touch wiring, screen-reader speech and reduced-motion device behavior remain unexercised. Browser capabilities provide viewport/visibility only. These are documented follow-ups under the user's direction to proceed without waiting, not claimed passes.
- Finish residual browser runtime coverage: share-link round-trip (copy succeeds, but both clipboard read and native paste are unavailable through the current browser adapter), and historical motion/performance assertions (current CUA cannot read the app frame probe/timing API; no FPS claim). Current direct Design insertion, inline rename/history, port-click wiring/history, pointer drag/undo and isolated viewport pan, File Save/Open/refusal, mode/drawer/Fit, reader/presentation, and simulation input-rerun/timeline and capacity success/refusal paths have direct CUA evidence in the current handoff. Discovery is not runner execution. Reconcile remaining historical theme/layout browser expectations. UI009/UI010/UI013/UI034 current paths updated (16 discovered); seven additional suites now dark-only (65 discovered). UI012/UI020/UI031 entry paths now reconciled (10 discovered), with current reader/presentation narrow browser evidence and repaired Escape focus return. Remaining historical paths and broader runtime verification are still open. Full historical browser suite green is not claimed.

## Separate project follow-ups

- GitHub Pull Shark: authenticated browser and SSH access verified. Draft PR [#1](https://github.com/rak1337/azmuth-hld/pull/1) contains the accumulated Design/workbench stack. Initial web CI failure was reproduced and repaired locally (session-storage isolation, dark-only expectations, exact palette token centralization); updated CI/review and a legitimate merge remain pending. No merged PR or badge completion claimed.

## Boundaries

Local Design candidate is preserved on codex/dusk-workspace; main integration and whole-product DONE are unclaimed. Preserve domain/view separation and user work. Repository ingestion, telemetry, digital twins,3D,billing,deployment,cloud resources and further KNOW-001 work remain deferred. Development reload retains graph/layout, not camera/Undo; production persistence is explicit Save/Open.

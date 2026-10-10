# Pending work

**Status:** local Design implementation technically reviewed atcdf7311. Updated2026-10-10. User visual satisfaction is unknown; no user approval inferred. Evidence and same-session scoped review are in PROJECT_STATE.yaml references.

**Current design direction (user2026-10-10):** Simulate’s vibrant colors with Design’s layout. Applied and browser-checked at73b52b2; preserve this baseline while completing the remaining queue.

## Design follow-ups

- Actual touch wiring, screen-reader speech and reduced-motion device behavior remain unexercised. Browser capabilities provide viewport/visibility only. These are documented follow-ups under the user's direction to proceed without waiting, not claimed passes.
- Finish browser CI reconciliation and implementation regressions. Authoritative PR CI at8717c44 ran116Chromium journeys:102passed14failed, improving from74passed42failed. Mode-change fitting and ambiguous template entry are repaired. Current repairs address overview label scaling, Pan starting on wires, mobile notices intercepting Fit, presentation-camera timing and an obsolete Levers message assertion. Playback FPS/layout-long-task failures remain under investigation; preserve thresholds. Copied-share and reduced-motion emulation passed; actual-device behavior is still unverified. Latest observed logs: GitHub Actions run38066865302, web job114256169880.

## Separate project follow-ups

- GitHub Pull Shark: authenticated browser and SSH access verified. Draft PR [#1](https://github.com/rak1337/azmuth-hld/pull/1) contains the accumulated Design/workbench stack. Initial web CI failure was reproduced and repaired locally (session-storage isolation, dark-only expectations, exact palette token centralization); updated CI/review and a legitimate merge remain pending. No merged PR or badge completion claimed.

## Boundaries

Local Design candidate is preserved on codex/dusk-workspace; main integration and whole-product DONE are unclaimed. Preserve domain/view separation and user work. Repository ingestion, telemetry, digital twins,3D,billing,deployment,cloud resources and further KNOW-001 work remain deferred. Development reload retains graph/layout, not camera/Undo; production persistence is explicit Save/Open.

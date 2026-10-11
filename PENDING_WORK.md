# Pending work

**Status:** local Design implementation technically reviewed atcdf7311. Updated2026-10-11. User visual satisfaction is unknown; no user approval inferred. Evidence and same-session scoped review are in PROJECT_STATE.yaml references.

**Current design direction (user2026-10-10):** Simulate’s vibrant colors with Design’s layout. Applied and browser-checked at73b52b2; preserve this baseline while completing the remaining queue.

## Design follow-ups

- Actual touch wiring, screen-reader speech and reduced-motion device behavior remain unexercised. Browser capabilities provide viewport/visibility only. These are documented follow-ups under the user's direction to proceed without waiting, not claimed passes.
- Finish playback performance regressions and final review/integration. PR CI at bab4dc0 passed all 112 functional journeys and three of five performance cases (115 passes, two failures). The 55 FPS floor now passes; remaining failures are five presentation long tasks against the limit of four and a 50.1 ms frame at 0.25× against the 34 ms limit. Playback CLS is not newly verified because the earlier long-task assertion stops its case first. Traffic drawing now measures host bounds on resize instead of every frame, avoids redundant size writes, and reuses unchanged icon renders. Typecheck, lint, icon tests (9), build (largest JS 444.37 kB), and native canvas extent/live gauges pass locally; updated CI remains pending. Copied-share and reduced-motion emulation passed; actual-device behavior remains unverified. Latest completed run 38115295686, web job 114398885050.

## Separate project follow-ups

- GitHub Pull Shark: authenticated browser and SSH access verified. Draft PR [#1](https://github.com/rak1337/azmuth-hld/pull/1) contains the accumulated Design/workbench stack. Initial web CI failure was reproduced and repaired locally (session-storage isolation, dark-only expectations, exact palette token centralization); updated CI/review and a legitimate merge remain pending. No merged PR or badge completion claimed.

## Boundaries

Local Design candidate is preserved on codex/dusk-workspace; main integration and whole-product DONE are unclaimed. Preserve domain/view separation and user work. Repository ingestion, telemetry, digital twins,3D,billing,deployment,cloud resources and further KNOW-001 work remain deferred. Development reload retains graph/layout, not camera/Undo; production persistence is explicit Save/Open.

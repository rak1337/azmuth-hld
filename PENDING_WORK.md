# Pending work

**Status:** local Design implementation technically reviewed atcdf7311. Updated2026-10-11. User visual satisfaction is unknown; no user approval inferred. Evidence and same-session scoped review are in PROJECT_STATE.yaml references.

**Current design direction (user2026-10-10):** Simulate’s vibrant colors with Design’s layout. Applied and browser-checked at73b52b2; preserve this baseline while completing the remaining queue.

## Design follow-ups

- Actual touch wiring, screen-reader speech and reduced-motion device behavior remain unexercised. Browser capabilities provide viewport/visibility only. These are documented follow-ups under the user's direction to proceed without waiting, not claimed passes.
- Finish playback performance regressions and final review/integration. PR CI at13bdc5a passed all112functional journeys, including presentation clearance and390px overview name containment; two of five performance cases passed and three failed (1×49.14FPS below55, longest frames50ms above34ms, playback CLS0.00407 above0.0005). The earlierd3e3bc0 run also passed all111functional journeys. Card rendering now skips unchanged station figures, and presentation/selected-detail report metrics and series are cached per report/node. Typecheck, lint and production build pass locally (largest JS444.03kB); updated CI performance evidence remains pending. Copied-share and reduced-motion emulation passed; actual-device behavior remains unverified. Latest completed run38080792863, web job114297100328.

## Separate project follow-ups

- GitHub Pull Shark: authenticated browser and SSH access verified. Draft PR [#1](https://github.com/rak1337/azmuth-hld/pull/1) contains the accumulated Design/workbench stack. Initial web CI failure was reproduced and repaired locally (session-storage isolation, dark-only expectations, exact palette token centralization); updated CI/review and a legitimate merge remain pending. No merged PR or badge completion claimed.

## Boundaries

Local Design candidate is preserved on codex/dusk-workspace; main integration and whole-product DONE are unclaimed. Preserve domain/view separation and user work. Repository ingestion, telemetry, digital twins,3D,billing,deployment,cloud resources and further KNOW-001 work remain deferred. Development reload retains graph/layout, not camera/Undo; production persistence is explicit Save/Open.

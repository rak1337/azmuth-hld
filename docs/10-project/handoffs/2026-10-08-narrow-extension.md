# Narrow flow extension and release coordinates

**Status:** implemented candidate; goal active, acceptance/review open.

- UI-050 / Codex desktop /2026-10-08; `/Users/5thdimension/Documents/ChatGPT/azmuth-hld`, codex/dusk-workspace; baseb575f47; product candidate d11a823ec089aacd85a2a04c4e66ef78d0b4e288. Product clean, metadata separate; no integration/approval.
- Previous goal turn progressed menu clamp/selection isolation. Current Design scope/user workflow overrides/ADR-0003 retained. No skills/subagents/Rust/contracts/dependencies/deployment changes.
- Completed: wire release uses MouseEvent coordinates or changedTouches coordinates and actual release hit-testing; ignores missing/nonfinite points and touch cancellation. Touch event target can remain original handle, so target alone no longer determines blank-canvas release.
- Passed: pinned web typecheck/lint/whitespace. Browser390x844 selected/focused Storage service, output(290,415) dragged to blank(210,650). Picker x122,y478,width260,height358 stayed inside viewport. Database Enter produced26/45 with selected Database1; one Undo restored graph. Screenshot `.agent-runtime/narrow-flow-extension-2026-10-08.jpg` captures searched picker. Initial release on another card correctly did not create an empty-space picker.
- Not run: actual touch-device input, screen-reader/motion/full simulation regression/broad suites/exact-candidate review. Touch handling is implemented, not touch-verified. No visual acceptance/DONE claim.
- Viewport reset; user tab1 retained, no extra tabs. Existing Vite5196/API8096 reused without restart. No unrelated edits overwritten. Next owner Codex: pursue remaining names/accessibility/motion and combined Design/Simulate acceptance; exact-candidate review and user acceptance still required. Goal active.

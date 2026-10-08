# Narrow placement and independent Design selection

**Status:** implemented candidate; persistent goal active, acceptance/review open.

- UI-050 / Codex desktop /2026-10-08; `/Users/5thdimension/Documents/ChatGPT/azmuth-hld`, codex/dusk-workspace; base4417321; product candidate 514c0a842f017f6f29219fee495f395a5dcd91bc. Clean product commit, metadata separate; no integration/approval.
- Previous goal turn was progress (Shift selection fix and group keyboard evidence). Authorized Design scope/workflow overrides/ADR-0003 retained. No skills/delegation/domain/contracts/dependencies/deployment changes.
- Completed: context menu measures its size and clamps visual position inside canvas; ResizeObserver updates clamp. Original context coordinate preserved for quick-add. Design menu size/scroll limits support narrow viewport. Simulation drill-down mirrors selection only in Simulate, preventing stale station from overriding new Design selections.
- Passed: pinned web typecheck/lint/whitespace. Browser390x844: original edge menu x375,width200 overflowed; corrected x182,width200 remains inside390. Picker x122,y478,width260,height333.5 remains visible. Adding Cache at original(375,675) produced selected Cache1 centred(374.437,675.079), preserving intended placement despite clamped menu. Undo restored graph. Initial add inspection found stale Operator selection from simulation; corrected by mode guard and rechecked. Repository integrity at metadata checkpoint.
- Not run: narrow flow-extension/touch/screen-reader/motion/full simulation regression, broad suites or exact-candidate review. No visual acceptance/DONE. Menu ResizeObserver behavior checked through viewport redraw; no exhaustive resize matrix.
- Browser viewport override reset; user tab1 retained. Existing Vite5196/API8096 reused, no restart or extra tabs. Screenshot `.agent-runtime/narrow-menu-2026-10-08.jpg` depicts narrow canvas after Undo, not the clamped menu. No unrelated edits overwritten.
- Next owner Codex: continue narrow flow extension, touch/accessibility and major combined journeys, then exact-candidate review/visual acceptance. PENDING_WORK.md remains queue; goal active.

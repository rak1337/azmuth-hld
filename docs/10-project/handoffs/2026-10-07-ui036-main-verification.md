# UI-036 integrated main verification

**Status:** INTEGRATED, scoped approval; not whole-product DONE.

Codex desktop integrator2026-10-07. Root `/Users/5thdimension/Documents/ChatGPT/azmuth-hld`, main fast-forwarded from1236a92 to3e0228f. Exact approved product904486b18497d5ebb2c86f674de5638f49d3294d unchanged;904486b..3e0228f metadata-only diff inspected. [Candidate handoff](2026-10-07-ui036-workbench.md), [approval](../reviews/2026-10-07-ui036-post-code.md) contain full requirements, decisions, checks and limits.

Main repo integrity and pnpm typecheck passed. Isolated headless1280 reduced-motion smoke against root5196 passed requested-library default, Design controls, playable Simulate, Pressure-to-Design selected details, light theme and no page errors. Screenshot/script under root `.agent-runtime/ui036-main/`; user tab/storage untouched. Candidate30 targeted journeys passed; prior117 broad had112 passes and5 failures, all5 fixed and rechecked in final30. No final117/117 assertion.

Runtime ownership recovered because old listeners were absent: root API8096 PID2353/session40385, root Vite5196 PID4186/session66085; created from root main, health8096/health reports ok and web smoke passes. Ownership `.agent-runtime/ui036-preview.json`; prior UI031 runtime metadata is historical/stale. Task-owned5198 stopped and no listener remains; Playwright-owned5173/8080 checks ended. Preserve active user preview. Worktree branch and ignored evidence preserved; no uncommitted product changes.

Next Codex owner: review this new workbench as a whole against recorded ozers/mingrammer/mallahyari captures. Prioritize coherent diagram arrangement, group hierarchy and requested component detail; do not return to isolated UI-035 label changes. W01 names, broader parity,10% motion-panel/screen-reader/RTL/200% and below760 remain unverified/pending. Existing bundle warning remains; deferred areas/public exposure require separate authorization. No blocker requiring user input.

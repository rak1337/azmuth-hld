# tests

Cross-boundary tests. Unit tests live near their owning modules; this directory holds browser journeys.

- `tests/e2e/smoke.spec.ts` — Playwright starts the real Rust API and the web dev server, asserts the workbench landmarks and the genuine empty states of a graph-less editor, verifies the browser reaches the API through the dev proxy, checks keyboard traversal and fails on console errors.
- `tests/e2e/workbench.spec.ts` — the UI-001 keyboard-only journey: add a node, select it from the system tree, rename it in the inspector, delete it (asserting focus lands on the tree), undo, redo, save, reload the page and load the saved graph back. No pointer input is used, so the accessible tree is the path being tested. A second journey refuses a corrupted stored document instead of half-loading it.
- `tests/benchmark/benchmark.spec.ts` — a measured 500-node journey, run by `pnpm --filter @azmuth-hld/web benchmark` with `playwright.benchmark.config.ts` (the same real servers, `testDir` limited to `tests/benchmark`). It seeds the deterministic `?benchmark=500` graph, measures the time until 500 node elements are present and samples `requestAnimationFrame` frame deltas while zooming. Results go to stdout and to `docs/10-project/handoffs/UI-001-benchmark.md`, where they are labelled as a single local measurement on one machine and explicitly not a release budget or a promise.

## Accessibility scope

Browser journeys here exercise keyboard flows, focus restoration and text (not colour-only) status. **The canvas is not itself accessible**; the system tree is the accessible path. No WCAG conformance is claimed.

Simulation, contract and combined integration fixtures belong to later tasks.

# tests

Cross-boundary tests. Unit tests live near their owning modules; this directory holds browser journeys.

BOOT-001 adds `tests/e2e/smoke.spec.ts`: Playwright starts the real Rust API and web dev server, asserts the shell's landmarks and empty states, verifies the browser reaches the API through the dev proxy, checks keyboard traversal and fails on console errors. Simulation, contract and combined integration fixtures belong to later tasks.

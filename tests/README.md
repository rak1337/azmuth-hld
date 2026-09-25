# Tests

**Status:** living map of active checks.

Unit tests live beside their owning Rust and TypeScript modules. `tests/e2e/` contains the active Playwright browser journeys, run with `pnpm e2e` and the root `playwright.config.ts`. They start the real local Rust API and Vite web server on 8080 and 5173; check those ports before running. The config uses two workers to match the API's two-job CPU admission limit. This limits test concurrency; it does not change the API's 503 behavior for concurrent real clients. The suites cover API connectivity, editing, template/reference graphs, validation, simulation playback, capacity, export and the current workbench layout. The superseded UI-001 system-tree journeys were fully skipped and have been removed; Git history preserves them.

`tests/benchmark/benchmark.spec.ts` is a separate, measured 500-node journey with `playwright.benchmark.config.ts`. Run it with `pnpm --filter @azmuth-hld/web benchmark`. The result is local performance evidence, not a release budget.

## Accessibility scope

The browser journeys exercise keyboard flows and visible text status in selected routes. Components can be found by name from Commands; the current canvas and command path have not received a full accessibility audit. No WCAG conformance is claimed.

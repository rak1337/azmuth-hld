import { defineConfig } from "@playwright/test";

import baseConfig from "./playwright.config";

/**
 * Benchmark-only Playwright config.
 *
 * It reuses the same real servers as `playwright.config.ts` (the Rust API on 127.0.0.1:8080 and the
 * production preview on 127.0.0.1:5173) but runs only the measured journey in `frontend/tests/benchmark`, so the
 * UI-001 browser journeys and the benchmark can be run and reported separately.
 */
export default defineConfig({
  ...baseConfig,
  testDir: "./benchmark",
});

import { fileURLToPath } from "node:url";

import { defineConfig, devices } from "@playwright/test";

import baseConfig, { measuredJourneys } from "./playwright.config";

/** Measure the shipped bundle, without React development instrumentation or Vite module transforms.
 * The functional suite still exercises the dev server. All five existing timing cases and thresholds
 * are retained; the production build is made afresh by e2e:performance before starting either server.
 */
export default defineConfig({
  ...baseConfig,
  workers: 1,
  projects: [{
    name: "chromium-production-performance",
    use: { ...devices["Desktop Chrome"] },
    grep: measuredJourneys,
  }],
  webServer: [
    {
      cwd: fileURLToPath(new URL("../..", import.meta.url)),
      // Browser journeys intentionally exceed the public API's interactive request budget.
      command: "AZMUTH_HLD_API_REQUESTS_PER_MINUTE=6000 cargo run -p azmuth-hld-api",
      url: "http://127.0.0.1:8080/health",
      reuseExistingServer: false,
      stdout: "pipe",
      stderr: "pipe",
      timeout: 240_000,
    },
    {
      cwd: fileURLToPath(new URL("../..", import.meta.url)),
      command: "pnpm --filter @azmuth-hld/web preview --port 5173",
      url: "http://127.0.0.1:5173",
      reuseExistingServer: false,
      stdout: "pipe",
      stderr: "pipe",
      timeout: 120_000,
    },
  ],
});

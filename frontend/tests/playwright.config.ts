import { fileURLToPath } from "node:url";

import { defineConfig, devices } from "@playwright/test";

/**
 * Functional browser journeys. Both servers are started by Playwright and must be genuinely reachable;
 * the API must be bound to 127.0.0.1:8080 and the web dev server to 127.0.0.1:5173.
 */
// Timing gates need exclusive browser CPU, rather than measuring another journey's contention.
// The same five tests and their thresholds run after the functional journeys, one at a time.
export const measuredJourneys = /records a frame rate|the frame rate is measured, not assumed.*records a reading|perceived smoothness/;

export default defineConfig({
  outputDir: "../test-results",
  testDir: "./e2e",
  fullyParallel: true,
  // The local API admits two CPU jobs. Keep parallel browser journeys within that budget.
  workers: 2,
  forbidOnly: false,
  retries: 0,
  reporter: [["list"]],
  use: {
    baseURL: "http://127.0.0.1:5173",
    trace: "retain-on-failure",
  },
  projects: [
    { name: "chromium", use: { ...devices["Desktop Chrome"] }, grepInvert: measuredJourneys },
    {
      name: "chromium-performance",
      use: { ...devices["Desktop Chrome"] },
      grep: measuredJourneys,
      dependencies: ["chromium"],
      workers: 1,
    },
  ],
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
      command: "VITE_ENGINE_TRANSPORT=http pnpm --filter @azmuth-hld/web dev",
      url: "http://127.0.0.1:5173",
      reuseExistingServer: false,
      stdout: "pipe",
      stderr: "pipe",
      timeout: 120_000,
    },
  ],
});

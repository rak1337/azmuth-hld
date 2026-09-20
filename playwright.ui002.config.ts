import { defineConfig, devices } from "@playwright/test";

/**
 * UI-002 browser journeys.
 *
 * The project's own config starts servers on 5173 and 8080, which belong to a preview the user owns. A
 * task therefore runs its own pair: the workbench on 5193 and an API instance on 5194, with the dev
 * proxy pointed at it. The specs themselves are config-agnostic and are shared with the project config.
 */
export default defineConfig({
  testDir: "./tests/e2e",
  fullyParallel: false,
  workers: 1,
  forbidOnly: false,
  retries: 0,
  reporter: [["list"]],
  timeout: 60_000,
  expect: { timeout: 15_000 },
  use: {
    baseURL: "http://127.0.0.1:5193",
    viewport: { width: 1440, height: 900 },
    trace: "retain-on-failure",
  },
  projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"], viewport: { width: 1440, height: 900 } } }],
  webServer: [
    {
      command:
        "AZMUTH_HLD_API_ADDR=127.0.0.1:5194 ./target/debug/azmuth-hld-api",
      url: "http://127.0.0.1:5194/health",
      reuseExistingServer: false,
      stdout: "pipe",
      stderr: "pipe",
      timeout: 120_000,
    },
    {
      command:
        "AZMUTH_HLD_API_PROXY_TARGET=http://127.0.0.1:5194 pnpm --filter @azmuth-hld/web exec vite --port 5193 --strictPort",
      url: "http://127.0.0.1:5193",
      reuseExistingServer: false,
      stdout: "pipe",
      stderr: "pipe",
      timeout: 180_000,
    },
  ],
});

import { defineConfig, devices } from "@playwright/test";

/**
 * UI-005 browser journeys.
 *
 * The project's own config starts servers on 5173 and 8080, which belong to a preview the user owns, so
 * this task runs its own pair: the workbench on 5193 and an API instance on 5194, exactly as
 * `playwright.ui004.config.ts` does. Only UI-005's own specs run here.
 *
 * The API binary is the worktree's shared one, so a journey exercises committed Rust rather than a
 * rebuild: nothing under `crates/**` or `apps/api/**` is touched by this task.
 */
export default defineConfig({
  testDir: "./tests/e2e",
  testMatch: /ui005.*\.spec\.ts/,
  fullyParallel: false,
  workers: 1,
  forbidOnly: false,
  retries: 0,
  reporter: [["list"]],
  timeout: 180_000,
  expect: { timeout: 20_000 },
  use: {
    baseURL: "http://127.0.0.1:5193",
    viewport: { width: 1440, height: 900 },
    trace: "retain-on-failure",
  },
  projects: [
    {
      name: "chromium",
      // The reduced-motion pass runs under its own project, where the preference is set before load.
      testIgnore: /reduced-motion/,
      use: { ...devices["Desktop Chrome"], viewport: { width: 1440, height: 900 } },
    },
    {
      name: "chromium-reduced-motion",
      testMatch: /ui005-reduced-motion\.spec\.ts/,
      use: {
        ...devices["Desktop Chrome"],
        viewport: { width: 1440, height: 900 },
        reducedMotion: "reduce",
      },
    },
  ],
  webServer: [
    {
      command: "AZMUTH_HLD_API_ADDR=127.0.0.1:5194 ../../target/debug/azmuth-hld-api",
      url: "http://127.0.0.1:5194/health",
      reuseExistingServer: true,
      stdout: "pipe",
      stderr: "pipe",
      timeout: 120_000,
    },
    {
      command:
        "AZMUTH_HLD_API_PROXY_TARGET=http://127.0.0.1:5194 pnpm --filter @azmuth-hld/web exec vite --port 5193 --strictPort",
      url: "http://127.0.0.1:5193",
      reuseExistingServer: true,
      stdout: "pipe",
      stderr: "pipe",
      timeout: 180_000,
    },
  ],
});

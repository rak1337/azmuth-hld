import { defineConfig, devices } from "@playwright/test";

/**
 * UI-006 browser journeys.
 *
 * The project's own config starts servers on 5173 and 8080, which belong to a preview the user owns, so this
 * task runs its own pair, exactly as `playwright.ui003.config.ts` and `playwright.ui004.config.ts` do.
 *
 * **The ports are 5195 and 5196, not 5193 and 5194.** The packet named 5193/5194, but the concurrent UI-005
 * session already holds both with its own worktree's servers, and stopping another task's servers to take its
 * ports would have been the wrong trade. Nothing here reuses or disturbs them.
 *
 * The webServer entries build nothing: the API binary and the web dependencies are built before this config
 * runs, so a journey always exercises the committed code rather than a rebuild mid-run.
 */
export default defineConfig({
  testDir: "./tests/e2e",
  testMatch: /ui006.*\.spec\.ts/,
  fullyParallel: false,
  workers: 1,
  forbidOnly: false,
  retries: 0,
  reporter: [["list"]],
  timeout: 180_000,
  expect: { timeout: 20_000 },
  use: {
    baseURL: "http://127.0.0.1:5195",
    viewport: { width: 1440, height: 900 },
    trace: "retain-on-failure",
  },
  projects: [
    {
      name: "chromium",
      // The reduced-motion pass runs under its own project, where the preference is set before load.
      testIgnore: /reduced-motion/,
      use: {
        ...devices["Desktop Chrome"],
        viewport: { width: 1440, height: 900 },
        permissions: ["clipboard-read", "clipboard-write"],
      },
    },
    {
      name: "chromium-reduced-motion",
      testMatch: /ui006-reduced-motion\.spec\.ts/,
      use: {
        ...devices["Desktop Chrome"],
        viewport: { width: 1440, height: 900 },
        reducedMotion: "reduce",
      },
    },
  ],
  webServer: [
    {
      command: "AZMUTH_HLD_API_ADDR=127.0.0.1:5196 ../../target/debug/azmuth-hld-api",
      url: "http://127.0.0.1:5196/health",
      reuseExistingServer: true,
      stdout: "pipe",
      stderr: "pipe",
      timeout: 120_000,
    },
    {
      command:
        "AZMUTH_HLD_API_PROXY_TARGET=http://127.0.0.1:5196 pnpm --filter @azmuth-hld/web exec vite --port 5195 --strictPort",
      url: "http://127.0.0.1:5195",
      reuseExistingServer: true,
      stdout: "pipe",
      stderr: "pipe",
      timeout: 180_000,
    },
  ],
});

import { defineConfig, devices } from "@playwright/test";

/**
 * The canvas-clipping gate.
 *
 * The project's own config starts servers on 5173 and 8080, which belong to a preview the user owns, so this
 * gate runs its own pair, exactly as `playwright.ui004.config.ts`, `playwright.ui005.config.ts` and
 * `playwright.ui006.config.ts` do. The ports are **5177 and 5178** because 5193/5194, 5195/5196 and
 * 5173/8080 are all in use by other servers on this machine; taking another task's ports would have been
 * the wrong trade, and stopping the user's preview to measure a fix to it would have been worse.
 *
 * The webServer entries build nothing: the API binary and the web dependencies are built before this config
 * runs, so a journey exercises committed code rather than a rebuild mid-run. The binary is reached at
 * `./target/debug/` because this gate runs from the repository root on `main`, rather than from a task
 * worktree two levels down where the sibling configs' `../../target` resolves to the same directory.
 */
export default defineConfig({
  testDir: "./tests/e2e",
  testMatch: /ui007.*\.spec\.ts/,
  fullyParallel: false,
  workers: 1,
  forbidOnly: false,
  retries: 0,
  reporter: [["list"]],
  timeout: 240_000,
  expect: { timeout: 20_000 },
  use: {
    baseURL: "http://127.0.0.1:5177",
    viewport: { width: 1440, height: 900 },
    trace: "retain-on-failure",
  },
  projects: [
    {
      name: "chromium",
      use: {
        ...devices["Desktop Chrome"],
        viewport: { width: 1440, height: 900 },
      },
    },
  ],
  webServer: [
    {
      command: "AZMUTH_HLD_API_ADDR=127.0.0.1:5178 ./target/debug/azmuth-hld-api",
      url: "http://127.0.0.1:5178/health",
      reuseExistingServer: true,
      stdout: "pipe",
      stderr: "pipe",
      timeout: 120_000,
    },
    {
      command:
        "AZMUTH_HLD_API_PROXY_TARGET=http://127.0.0.1:5178 pnpm --filter @azmuth-hld/web exec vite --port 5177 --strictPort",
      url: "http://127.0.0.1:5177",
      reuseExistingServer: true,
      stdout: "pipe",
      stderr: "pipe",
      timeout: 180_000,
    },
  ],
});

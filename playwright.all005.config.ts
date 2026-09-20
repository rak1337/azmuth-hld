import { defineConfig, devices } from "@playwright/test";

/**
 * A throwaway config for one verification run: every journey in `tests/e2e`, on the UI-005 servers.
 *
 * It exists so the whole browser suite can be run against this branch without touching the project's own
 * config, which binds 5173 and 8080 — the ports a preview the user owns holds. It is not part of the
 * task's evidence and is deleted after the run.
 */
export default defineConfig({
  testDir: "./tests/e2e",
  testMatch: /.*\.spec\.ts/,
  fullyParallel: false,
  workers: 1,
  retries: 0,
  reporter: [["list"]],
  timeout: 180_000,
  expect: { timeout: 20_000 },
  use: { baseURL: "http://127.0.0.1:5193", viewport: { width: 1440, height: 900 } },
  projects: [
    { name: "chromium", testIgnore: /reduced-motion/, use: { ...devices["Desktop Chrome"], viewport: { width: 1440, height: 900 } } },
    { name: "chromium-reduced-motion", testMatch: /reduced-motion\.spec\.ts/, use: { ...devices["Desktop Chrome"], viewport: { width: 1440, height: 900 }, reducedMotion: "reduce" } },
  ],
});


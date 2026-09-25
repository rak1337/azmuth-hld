import { defineConfig, devices } from "@playwright/test";

/**
 * BOOT-001 smoke journey. Both servers are started by Playwright and must be genuinely reachable;
 * the API must be bound to 127.0.0.1:8080 and the web dev server to 127.0.0.1:5173.
 */
export default defineConfig({
  testDir: "./tests/e2e",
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
  projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"] } }],
  webServer: [
    {
      command: "cargo run -p azmuth-hld-api",
      url: "http://127.0.0.1:8080/health",
      reuseExistingServer: false,
      stdout: "pipe",
      stderr: "pipe",
      timeout: 240_000,
    },
    {
      command: "pnpm --filter @azmuth-hld/web dev",
      url: "http://127.0.0.1:5173",
      reuseExistingServer: false,
      stdout: "pipe",
      stderr: "pipe",
      timeout: 120_000,
    },
  ],
});

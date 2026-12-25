import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

import { defineConfig, devices } from "@playwright/test";

/**
 * Browser journeys against the shipped bundle. Playwright starts the Rust API on 127.0.0.1:8080 and a
 * production build, served by `vite preview` on 127.0.0.1:5173 with the same `/api` proxy as the dev server.
 * The build goes to a temporary folder, so it never replaces the deployable `frontend/dist`.
 */
const bundle = join(tmpdir(), "azmuth-hld-e2e-dist");

// Timing gates need exclusive browser CPU, rather than measuring another journey's contention, so the
// measured journeys run after the rest, one at a time.
export const measuredJourneys = /perceived smoothness/;

// CI builds the release API once and points here; everyone else gets an up-to-date build from Cargo.
const api = process.env.AZMUTH_HLD_API_BIN ?? "cargo run --release -p azmuth-hld-api";

export default defineConfig({
  outputDir: "../test-results",
  testDir: "./e2e",
  fullyParallel: true,
  // The local API admits two CPU jobs. Keep parallel browser journeys within that budget.
  workers: 2,
  forbidOnly: !!process.env.CI,
  retries: 0,
  reporter: [["list"]],
  use: {
    baseURL: "http://127.0.0.1:5173",
    trace: "retain-on-failure",
    // The page follows the system's light or dark setting until a visitor picks; the journeys run in dark.
    colorScheme: "dark",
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
      // A release build: a debug engine is slow enough that runs queue behind each other.
      // Browser journeys intentionally exceed the public API's interactive request budget.
      command: `AZMUTH_HLD_API_REQUESTS_PER_MINUTE=6000 ${api}`,
      url: "http://127.0.0.1:8080/health",
      reuseExistingServer: false,
      stdout: "pipe",
      stderr: "pipe",
      timeout: 240_000,
    },
    {
      cwd: fileURLToPath(new URL("../..", import.meta.url)),
      command: `VITE_ENGINE_TRANSPORT=http pnpm --filter @azmuth-hld/web exec vite build --outDir ${bundle} --emptyOutDir --logLevel warn && pnpm --filter @azmuth-hld/web exec vite preview --outDir ${bundle} --port 5173`,
      url: "http://127.0.0.1:5173",
      reuseExistingServer: false,
      stdout: "pipe",
      stderr: "pipe",
      timeout: 120_000,
    },
  ],
});

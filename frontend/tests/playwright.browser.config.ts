import { fileURLToPath } from 'node:url';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { defineConfig, devices } from '@playwright/test';

/** Production bundle and browser WASM only: no API process or development proxy. */
export default defineConfig({
  testDir: './browser-only',
  outputDir: join(tmpdir(), 'azmuth-hld-browser-only-tests'),
  workers: 1,
  forbidOnly: !!process.env.CI,
  retries: 0,
  reporter: 'list',
  use: { ...devices['Desktop Chrome'], baseURL: 'http://127.0.0.1:5174', trace: 'retain-on-failure' },
  webServer: {
    cwd: fileURLToPath(new URL('../..', import.meta.url)),
    command: 'VITE_ENGINE_TRANSPORT=wasm pnpm build && pnpm --filter @azmuth-hld/web exec vite preview --host 127.0.0.1 --port 5174 --strictPort',
    url: 'http://127.0.0.1:5174',
    reuseExistingServer: false,
    timeout: 120_000,
  },
});

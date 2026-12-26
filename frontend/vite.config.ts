import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vitest/config";

/**
 * The API is reached through the dev-server proxy so the browser never needs a permissive CORS
 * policy, and no VITE_* variable carries a secret (see README.md#development).
 */
/**
 * Where the dev server forwards `/api`. Defaults to the project's development API on 8080; a task can
 * point it at its own instance so it never disturbs a preview someone else owns.
 */
const apiTarget = process.env.AZMUTH_HLD_API_PROXY_TARGET ?? "http://127.0.0.1:8080";

// Server-only: never use a VITE_* variable or expose the credential to browser code.
const apiToken = process.env.AZMUTH_HLD_API_TOKEN;
if (apiToken !== undefined) {
  const target = new URL(apiTarget);
  if (
    !/^[A-Za-z0-9._~-]{32,256}$/.test(apiToken) ||
    target.protocol !== "http:" ||
    !["127.0.0.1", "[::1]", "localhost"].includes(target.hostname) ||
    target.username || target.password
  ) {
    throw new Error("Invalid local API proxy access configuration");
  }
}

/** The .test.ts files that read the document, the window or browser storage. */
const pageTests = [
  "src/export/palette.test.ts",
  "src/export/svg.test.ts",
  "src/graph/persistence.test.ts",
  "src/learn/useLessonRun.test.ts",
  "src/sim/materializePattern.test.ts",
  "src/sim/settings/brokerRestartSettings.test.ts",
  "src/sim/workloadProfiles.test.ts",
  "src/sim/workloadWiring.test.ts",
  "src/sim/writeBack.test.ts",
];

export default defineConfig({
  plugins: [react(), tailwindcss()],
  server: {
    host: "127.0.0.1",
    port: 5173,
    strictPort: true,
    proxy: {
      "/api": {
        target: apiTarget,
        changeOrigin: false,
        ...(apiToken === undefined ? {} : { headers: { Authorization: `Bearer ${apiToken}` } }),
        rewrite: (path) => path.replace(/^\/api/, ""),
      },
    },
  },
  build: {
    rolldownOptions: {
      output: {
        codeSplitting: {
          groups: [
            { name: "graph-validator", test: /graph\/generated\/graph\.js$/ },
            { name: "react-runtime", test: /node_modules\/(?:react-dom|react|scheduler)\// },
            { name: "canvas-runtime", test: /node_modules\/(?:@xyflow\/|d3-)/ },
          ],
        },
      },
    },
  },
  preview: {
    host: "127.0.0.1",
    port: 4173,
    strictPort: true,
  },
  test: {
    // Starting jsdom for each file was most of the suite's time, so only the tests that touch a page get it.
    // A new .test.ts file that needs one fails with "document is not defined": add it to `pageTests`.
    projects: [
      {
        extends: true,
        test: {
          name: "page",
          environment: "jsdom",
          setupFiles: ["./src/test-setup.ts"],
          include: ["src/**/*.test.tsx", ...pageTests],
        },
      },
      {
        extends: true,
        test: { name: "logic", environment: "node", include: ["src/**/*.test.ts"], exclude: pageTests },
      },
    ],
  },
});

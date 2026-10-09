import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vitest/config";

/**
 * The API is reached through the dev-server proxy so the browser never needs a permissive CORS
 * policy, and no VITE_* variable carries a secret (see docs/09-engineering/SECURITY.md).
 */
/**
 * Where the dev server forwards `/api`. Defaults to the project's development API on 8080; a task can
 * point it at its own instance so it never disturbs a preview someone else owns.
 */
const apiTarget = process.env.AZMUTH_HLD_API_PROXY_TARGET ?? "http://127.0.0.1:8080";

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
    environment: "jsdom",
    setupFiles: ["./src/test-setup.ts"],
    include: ["src/**/*.test.{ts,tsx}"],
  },
});

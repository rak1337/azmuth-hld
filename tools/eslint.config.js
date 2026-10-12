import js from "@eslint/js";
import tseslint from "typescript-eslint";

export default tseslint.config(
  {
    ignores: [
      "**/dist/**",
      "**/node_modules/**",
      "**/coverage/**",
      "**/playwright-report/**",
      "**/test-results/**",
      "**/.worktrees/**",
      "shared/contracts/src/system-graph.ts",
      // Machine-generated AJV runtime code is protected by validators:check.
      "**/src/graph/generated/*.js",
      "**/src/engine/generated/**",
    ],
  },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  {
    files: ["**/*.{js,mjs}"],
    languageOptions: {
      globals: {
        console: "readonly",
        process: "readonly",
      },
    },
  },
  {
    files: ["**/*.{ts,tsx}"],
    rules: {
      "no-console": "error",
    },
  },
  {
    files: ["**/tests/**/*.ts"],
    // Browser measurement journeys publish hardware and timing samples to the test report.
    rules: { "no-console": "off" },
  },
);

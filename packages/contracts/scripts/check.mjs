import { readFile } from "node:fs/promises";

import { generate, outputPath } from "./contract.mjs";

// `--file <path>` lets the drift gate be tested against a deliberately tampered copy.
const fileFlag = process.argv.indexOf("--file");
const target = fileFlag === -1 ? outputPath : process.argv[fileFlag + 1];

if (target === undefined) {
  console.error("--file requires a path argument");
  process.exit(2);
}

const expected = await generate();
const actual = await readFile(target, "utf8");

if (expected !== actual) {
  console.error(
    `Generated contract types at ${target} are stale. Run: pnpm --filter @visulog/contracts gen`,
  );
  process.exit(1);
}

console.log(`Generated contract types match the committed JSON Schema (${target}).`);

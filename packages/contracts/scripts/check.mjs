import { readFile } from "node:fs/promises";

import { generate, outputPath } from "./contract.mjs";

const expected = await generate();
const actual = await readFile(outputPath, "utf8");

if (expected !== actual) {
  console.error("Generated contract types are stale. Run: pnpm --filter @visulog/contracts gen");
  process.exit(1);
}

console.log("Generated contract types match the committed JSON Schema.");

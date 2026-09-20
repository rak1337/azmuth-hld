import { readFile } from "node:fs/promises";

import { generateAll, graphArtifactPath } from "./contract.mjs";

// `--file <path>` lets the drift gate be tested against a deliberately tampered copy of the graph
// artifact. Without it every generated artifact is compared with its committed file.
const fileFlag = process.argv.indexOf("--file");
const override = fileFlag === -1 ? null : process.argv[fileFlag + 1];

if (fileFlag !== -1 && override === undefined) {
  console.error("--file requires a path argument");
  process.exit(2);
}

let stale = false;
for (const artifact of await generateAll()) {
  const isGraphArtifact = artifact.outputPath === graphArtifactPath();
  const target = override !== null && isGraphArtifact ? override : artifact.outputPath;
  const actual = await readFile(target, "utf8");

  if (actual !== artifact.contents) {
    console.error(
      `Generated contract types at ${target} are stale. Run: pnpm --filter @azmuth-hld/contracts gen`,
    );
    stale = true;
  }
}

if (stale) {
  process.exit(1);
}

console.log("Generated contract types match the committed JSON Schemas.");

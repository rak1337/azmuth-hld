import { writeFile } from "node:fs/promises";

import { generateAll } from "./contract.mjs";

for (const artifact of await generateAll()) {
  await writeFile(artifact.outputPath, artifact.contents);
  console.log(`wrote ${artifact.outputPath}`);
}

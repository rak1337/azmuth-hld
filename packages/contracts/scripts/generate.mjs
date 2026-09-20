import { writeFile } from "node:fs/promises";

import { generate, outputPath } from "./contract.mjs";

await writeFile(outputPath, await generate());
console.log(`wrote ${outputPath}`);

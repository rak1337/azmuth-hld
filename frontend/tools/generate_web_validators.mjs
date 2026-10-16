// Canonical schemas and pinned AJV generate browser code; never edit generated validators.
import { createRequire } from "node:module";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { fileURLToPath, URL } from "node:url";
import { resolve } from "node:path";

const root = fileURLToPath(new URL("../../", import.meta.url));
const require = createRequire(resolve(root, "frontend/package.json"));
const Ajv2020 = require("ajv/dist/2020.js").default;
const standaloneCode = require("ajv/dist/standalone/index.js").default;
const version = require("ajv/package.json").version;
const check = process.argv.includes("--check");
if (process.argv.slice(2).some((arg) => arg !== "--check")) throw new Error("Only --check is supported");
const output = resolve(root, "frontend/src/graph/generated");
const artifacts = new Map();
for (const [name, filename, type, allErrors] of [
  ["stationMetrics", "simulation-station-metrics-0.1.0.schema.json", "StationMetrics", false],
  ["circuitMetrics", "simulation-circuit-metrics-0.1.0.schema.json", "CircuitMetrics", false],
  ["replicationMetrics", "simulation-replication-metrics-0.1.0.schema.json", "ReplicationMetrics", false],
  ["shardMetrics", "simulation-shard-metrics-0.1.0.schema.json", "ShardMetrics", false],
  ["linkMetrics", "simulation-link-metrics-0.1.0.schema.json", "LinkMetrics", false],
  ["workloadMetrics", "simulation-workload-metrics-0.1.0.schema.json", "WorkloadMetrics", false],
  ["traceEvent", "simulation-trace-0.1.0.schema.json", "TraceEvent", false],
  ["graph", "system-graph-0.3.0.schema.json", "Graph", true],
  ["report", "validation-report-0.1.0.schema.json", "ValidationReport", false],
]) {
  const schema = JSON.parse(await readFile(resolve(root, "shared/contracts/schema", filename), "utf8"));
  const ajv = new Ajv2020({ strict: false, ...(allErrors ? { allErrors: true } : {}), code: { source: true, esm: true } });
  if (name !== "report") {
    for (const format of ["uint", "uint8", "uint16", "uint32", "uint64", "int8", "int16", "int32", "int64"]) {
      ajv.addFormat(format, true);
    }
  }
  const header = `// Generated from ${filename} by AJV ${version}; run pnpm validators:gen.\n`;
  let code = standaloneCode(ajv, ajv.compile(schema));
  const helper = 'require("ajv/dist/runtime/ucs2length").default';
  if (code.includes(helper)) {
    code = 'import ucs2lengthRuntime from "ajv/dist/runtime/ucs2length.js";\n' + code.replaceAll(helper, '(typeof ucs2lengthRuntime === "function" ? ucs2lengthRuntime : ucs2lengthRuntime.default)');
  }
  if (/\brequire\s*\(/.test(code)) throw new Error("Unmapped standalone runtime helper");
  artifacts.set(`${name}.js`, header + code + "\n");
  artifacts.set(`${name}.d.ts`, header + `import type { ValidateFunction } from "ajv";\nimport type { ${type} } from "@azmuth-hld/contracts";\ndeclare const validate: ValidateFunction<${type}>;\nexport default validate;\n`);
  if (name === "graph" || name === "traceEvent") artifacts.set("metadata.ts", header + `export const graphSchemaTitle = ${JSON.stringify(schema.title ?? "Graph")};\n`);
}
if (!check) await mkdir(output, { recursive: true });
for (const [filename, content] of artifacts) {
  const path = resolve(output, filename);
  if (check) {
    let existing;
    try { existing = await readFile(path, "utf8"); } catch (error) {
      if (error.code !== "ENOENT") throw error;
    }
    if (existing !== content) throw new Error(`Stale generated validator ${filename}; run pnpm validators:gen`);
  } else await writeFile(path, content);
}
console.log(`Browser validators ${check ? "match" : "generated from"} pinned schemas and AJV ${version}.`);

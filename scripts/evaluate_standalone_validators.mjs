// Local PERF-002 experiment. Generated files are disposable, never contract authority.
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { mkdir, readFile, readdir, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { gzipSync } from "node:zlib";

const require = createRequire(resolve("apps/web/package.json"));
const Ajv2020 = require("ajv/dist/2020.js").default;
const standaloneCode = require("ajv/dist/standalone/index.js").default;
const output = resolve("apps/web/node_modules/.perf002");
await mkdir(output, { recursive: true });
const readJson = async (path) => JSON.parse(await readFile(path, "utf8"));
const primitives = [null, true, 0, "graph", [], {}, { unexpected: true }];
const results = [];
for (const [name, filename, allErrors] of [
  ["graph", "system-graph-0.3.0.schema.json", true],
  ["report", "validation-report-0.1.0.schema.json", false],
]) {
  const schema = await readJson(`packages/contracts/schema/${filename}`);
  const options = { strict: false, ...(allErrors ? { allErrors: true } : {}) };
  const configure = (ajv) => {
    if (name === "graph") {
      for (const format of ["uint8", "uint16", "uint32", "uint64", "int8", "int16", "int32", "int64"]) {
        ajv.addFormat(format, true);
      }
    }
    return ajv;
  };
  const runtime = configure(new Ajv2020(options));
  const current = runtime.compile(schema);
  const generator = configure(new Ajv2020({ ...options, code: { source: true } }));
  const source = standaloneCode(generator, generator.compile(schema));
  const path = resolve(output, `${name}.cjs`);
  await writeFile(path, source);
  delete require.cache[path];
  const generated = require(path);
  const samples = [...primitives];
  if (name === "graph") {
    for (const category of ["valid", "invalid"]) {
      for (const fixture of (await readdir(`packages/contracts/fixtures/${category}`)).sort()) {
        samples.push(await readJson(`packages/contracts/fixtures/${category}/${fixture}`));
      }
    }
    const valid = await readJson("packages/contracts/fixtures/valid/minimal.json");
    samples.push({ ...valid, extra: true }, { ...valid, nodes: Array(10001).fill({}) });
  } else {
    for (const outcome of ["valid", "invalid", "unparseable", "unknown"]) {
      for (const errors of [[], [{ code: "MALFORMED_DOCUMENT", path: "$", node_id: null, edge_id: null }], [{}]]) {
        samples.push({ report_version: "0.1.0", contract_version_seen: "0.3.0", outcome, errors });
      }
    }
    samples.push({ report_version: "99.0.0", outcome: "valid", errors: [] });
  }
  let accepted = 0;
  for (const sample of samples) {
    const expected = current(sample);
    const actual = generated(sample);
    assert.equal(actual, expected, `${name} verdict parity`);
    assert.deepEqual(generated.errors, current.errors, `${name} error parity`);
    accepted += Number(actual);
  }
  results.push({ name, cases: samples.length, accepted, rejected: samples.length - accepted,
    sourceBytes: source.length, gzipBytes: gzipSync(source).length, schemaTitle: schema.title,
    runtimeRequires: [...new Set([...source.matchAll(/require\("([^"]+)"\)/g)].map((match) => match[1]))] });
}
console.log(JSON.stringify({ ajvVersion: require("ajv/package.json").version, results }, null, 2));

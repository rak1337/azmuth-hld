import { URL } from "node:url";
import { readFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import assert from "node:assert/strict";
import { initSync, execute } from "../src/engine/generated/azmuth_engine.js";

initSync({ module: readFileSync(new URL("../src/engine/generated/azmuth_engine_bg.wasm", import.meta.url)) });
const graph = JSON.parse(readFileSync("backend/api/tests/fixtures/ui-002-example.json", "utf8"));
const fixture = JSON.parse(readFileSync("frontend/src/sim/fixtures/ui-002-example-simulate.json", "utf8"));
const capacity = JSON.parse(readFileSync("frontend/src/sim/fixtures/ui-004-example-capacity.json", "utf8"));
const requests = [
  ["simulate", { graph, run: { ...fixture.result.model.run, workloads: [
    { id: "read", path: ["api", "cache"], arrival_interval_ms: 10, duration_ms: 1000, traffic_windows: [{ start_ms: 250, end_ms: 500, arrival_interval_ms: 5 }] },
    { id: "write", path: ["api", "primary"], arrival_interval_ms: 20, duration_ms: 1000 },
  ] } }],
  ["simulate", { graph, run: fixture.result.model.run }],
  ["capacity", { graph, run: capacity.result.run, sweep: capacity.result.sweep, analysis: capacity.result.analysis }],
  ["simulate", {}],
  ["capacity", {}],
];
for (const [operation, request] of requests) {
  const body = JSON.stringify(request);
  const native = JSON.parse(execFileSync("cargo", ["run", "--quiet", "-p", "azmuth-hld-engine", "--example", "execute", "--", operation], { input: body, maxBuffer: 20_000_000 }).toString());
  const browser = JSON.parse(execute(operation, body));
  assert.deepEqual(browser, native, `${operation} native/browser parity`);
  if (request.run?.workloads) assert.equal(browser.result.workloads.find(workload => workload.id === "read").ingress_arrivals, 125, "burst schedule reaches the browser engine");
  if (Object.hasOwn(request, "graph")) assert.equal(browser.outcome, "completed", `${operation} successful example`);
}
assert.equal(JSON.parse(execute("validate", JSON.stringify(graph))).outcome, "valid");
assert.throws(() => execute("unknown", "{}"));
assert.throws(() => execute("simulate", " ".repeat(10_000_000)));
console.log("Native/WASM simulation and capacity responses match; validation and bounds passed.");

import { describe, expect, it } from "vitest";

import { exampleGraph } from "../graph/example";
import { buildRunRequest, defaultRunSettings } from "../sim/runInputs";
import { ciCheckFile, ciCheckFilename } from "./ciCheck";

describe("the CI check file", () => {
  it("carries the exact engine request and the targets in the engine's units", () => {
    const graph = exampleGraph();
    const settings = defaultRunSettings();
    const file = ciCheckFile(graph, settings, { p99Ms: 250, maxErrorPermille: 10, minThroughputPerS: null });
    expect(file.azmuth_check).toBe(1);
    expect(file.request).toEqual(buildRunRequest(graph, settings));
    expect(file.targets).toEqual({ p99_ms: 250, max_error_permille: 10, min_throughput_per_s: null });
    expect(ciCheckFilename(graph)).toBe("graph-web-service-example.azmuth-check.json");
  });
});

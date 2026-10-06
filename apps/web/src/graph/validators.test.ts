import Ajv2020 from "ajv/dist/2020.js";
import { describe, expect, it } from "vitest";
import graphSchema from "@azmuth-hld/contracts/schema/system-graph-0.3.0.schema.json";
import reportSchema from "@azmuth-hld/contracts/schema/validation-report-0.1.0.schema.json";
import limits from "@azmuth-hld/contracts/schema/contract-limits.json";
import minimal from "../../../../packages/contracts/fixtures/valid/minimal.json";
import validateGraph from "./generated/graph.js";
import validateReport from "./generated/report.js";
import { graphSchemaTitle } from "./generated/metadata";
import { graphSchemaErrorsText } from "./schema-errors";

const graphAjv = new Ajv2020({ allErrors: true, strict: false });
for (const format of ["uint8", "uint16", "uint32", "uint64", "int8", "int16", "int32", "int64"]) {
  graphAjv.addFormat(format, true);
}
const runtimeGraph = graphAjv.compile(graphSchema);
const runtimeReport = new Ajv2020({ strict: false }).compile(reportSchema);
const fixtures = import.meta.glob<{ default: unknown }>(
  "../../../../packages/contracts/fixtures/{valid,invalid}/*.json", { eager: true },
);
const primitives: unknown[] = [null, true, 0, "graph", [], {}, { unexpected: true }];
const graphSamples: unknown[] = [
  ...primitives, ...Object.values(fixtures).map((fixture) => fixture.default),
  { ...minimal, extra: true }, { ...minimal, schema_version: "99.0.0" },
  { ...minimal, schema_version: "malformed" }, { ...minimal, graph_id: "💾" },
  { ...minimal, nodes: Array(limits.max_nodes + 1).fill(minimal.nodes[0]) },
  { ...minimal, edges: Array(limits.max_edges + 1).fill(minimal.edges[0]) },
];
for (const value of [null, "1", -1, 0, 1.5, 65536, Infinity, NaN]) {
  graphSamples.push({ ...minimal, nodes: minimal.nodes.map((node) => ({ ...node, configuration: { replicas: value } })) });
}
for (const label of ["💾", "💾".repeat(500), "a".repeat(10000), null, 42]) {
  graphSamples.push({ ...minimal, nodes: minimal.nodes.map((node) => ({ ...node, label })) });
}
for (const field of Object.keys(minimal)) {
  const missing: Record<string, unknown> = { ...minimal };
  delete missing[field];
  graphSamples.push(missing);
}

const reportSamples: unknown[] = [...primitives];
for (const outcome of ["valid", "invalid", "unparseable", "unknown"]) {
  for (const errors of [[], [{ code: "MALFORMED_DOCUMENT", path: "$", message: "Malformed", offending_id: null }], [{}]]) {
    for (const contract_version_seen of [null, "0.3.0", 42]) {
      reportSamples.push({ report_version: "0.1.0", contract_version_seen, outcome, errors });
    }
  }
}
const validReport = { report_version: "0.1.0", contract_version_seen: "0.3.0", outcome: "valid", errors: [] };
reportSamples.push(validReport, { ...validReport, extra: true }, { ...validReport, report_version: "99.0.0" },
  { ...validReport, errors: null }, { ...validReport, errors: [{ code: "UNKNOWN_CODE", path: "$" }] });

describe("standalone validator compatibility with pinned runtime AJV", () => {
  it.each(graphSamples.map((sample, index) => [index, sample] as const))("preserves graph verdict, errors and formatting for sample %i", (_index, sample) => {
    const expected = runtimeGraph(sample);
    expect(validateGraph(sample)).toBe(expected);
    expect(validateGraph.errors).toEqual(runtimeGraph.errors);
    expect(graphSchemaErrorsText(validateGraph.errors)).toBe(graphAjv.errorsText(runtimeGraph.errors, { separator: "; " }));
  });
  it.each(reportSamples.map((sample, index) => [index, sample] as const))("preserves report verdict and errors for sample %i", (_index, sample) => {
    expect(validateReport(sample)).toBe(runtimeReport(sample));
    expect(validateReport.errors).toEqual(runtimeReport.errors);
  });
  it("keeps the schema title generated and no-error formatting compatible", () => {
    expect(graphSchemaTitle).toBe(graphSchema.title);
    expect(graphSchemaErrorsText(undefined)).toBe(graphAjv.errorsText(undefined));
    expect(graphSchemaErrorsText([])).toBe("No errors");
  });
});

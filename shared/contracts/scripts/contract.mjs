import { readFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { compile } from "json-schema-to-typescript";

const here = dirname(fileURLToPath(import.meta.url));
const schemaDir = join(here, "..", "schema");
const sourceDir = join(here, "..", "src");

/**
 * Every artifact in the generated contract chain.
 *
 * Rust is the source of truth for all of them; each schema is emitted from `backend/domain` and each
 * TypeScript file is generated from its schema, so nothing here is written by hand.
 */
const artifacts = [
  { name:"StationMetrics",schema:"simulation-station-metrics-0.1.0.schema.json",output:"simulation-station-metrics.ts" },
  { name:"CircuitMetrics",schema:"simulation-circuit-metrics-0.1.0.schema.json",output:"simulation-circuit-metrics.ts" },
  { name:"ReplicationMetrics",schema:"simulation-replication-metrics-0.1.0.schema.json",output:"simulation-replication-metrics.ts" },
  { name:"ShardMetrics",schema:"simulation-shard-metrics-0.1.0.schema.json",output:"simulation-shard-metrics.ts" },
  { name: "LinkMetrics", schema: "simulation-link-metrics-0.1.0.schema.json", output: "simulation-link-metrics.ts" },
  { name: "WorkloadMetrics", schema: "simulation-workload-metrics-0.1.0.schema.json", output: "simulation-workload-metrics.ts" },
  { name: "RunTraffic", schema: "simulation-run-traffic-0.1.0.schema.json", output: "simulation-run-traffic.ts" },
  { name: "RunInputs", schema: "simulation-run-inputs-0.1.0.schema.json", output: "simulation-run-inputs.ts" },
  { name: "Workload", schema: "simulation-workload-0.1.0.schema.json", output: "simulation-workload.ts" },
  { name: "TraceEvent", schema: "simulation-trace-0.1.0.schema.json", output: "simulation-trace.ts" },
  { name: "SimulationResponse", schema: "simulation-response-0.1.0.schema.json", output: "simulation-response.ts", source: "engine" },
  { name: "CapacityResponse", schema: "capacity-response-0.1.0.schema.json", output: "capacity-response.ts", source: "engine" },
  { name: "Graph", schema: "system-graph-0.3.0.schema.json", output: "system-graph.ts" },
  {
    name: "ValidationReport",
    schema: "validation-report-0.1.0.schema.json",
    output: "validation-report.ts",
  },
];

const banner = `/**
 * GENERATED FILE - DO NOT EDIT BY HAND.
 *
 * Source of truth: backend/domain (Rust). Regenerate with:
 *   cargo run -p azmuth-hld-domain --example export_schema
 *   pnpm --filter @azmuth-hld/contracts gen
 */`;

/**
 * Definitions whose closed value set is also exported as a runtime list.
 *
 * A TypeScript union is erased at build time, so an application that needs "every kind" has to write
 * the list out by hand — which is exactly how the workbench came to offer seven of the thirty-four
 * kinds while still typechecking, because `satisfies readonly NodeKind[]` proves each entry is valid
 * and says nothing about the ones that are missing. These lists are emitted from the same schema the
 * types come from, so the runtime list and the union cannot disagree.
 */
const valueLists = [
  { definition: "NodeKind", exportName: "NODE_KINDS" },
  { definition: "Relationship", exportName: "RELATIONSHIPS" },
];

/**
 * The values a definition declares, in schema order.
 *
 * schemars renders a unit-only enum as `oneOf` entries each carrying a `const`. Anything else is a
 * schema this generator does not understand, and it throws rather than emitting a partial list: a
 * short list that looks authoritative is the defect this exists to prevent.
 */
function declaredValues(schema, definition) {
  const entry = schema.$defs?.[definition];
  if (entry === undefined) {
    throw new Error(`schema declares no ${definition} definition`);
  }
  const variants = entry.oneOf ?? entry.anyOf ?? entry.enum?.map((value) => ({ const: value }));
  if (!Array.isArray(variants) || variants.length === 0) {
    throw new Error(`${definition} declares no variants`);
  }
  return variants.map((variant, index) => {
    if (typeof variant.const !== "string") {
      throw new Error(`${definition} variant ${String(index)} is not a string constant`);
    }
    return variant.const;
  });
}

/** The generated runtime-list block for one schema. */
function valueListBlock(schema) {
  const sections = valueLists.map(({ definition, exportName }) => {
    const values = declaredValues(schema, definition);
    const body = values.map((value) => `  ${JSON.stringify(value)},`).join("\n");
    return [
      `/** Every \`${definition}\` the contract declares, in schema order. Generated, never hand-written. */`,
      `export const ${exportName} = [`,
      body,
      `] as const satisfies readonly ${definition}[];`,
    ].join("\n");
  });
  return `\n${sections.join("\n\n")}\n`;
}

/**
 * schemars writes a fixed-length tuple, such as `service_ms`'s `[kind, ms]`, in the 2020-12 form
 * (`prefixItems`); the TypeScript compiler reads only the draft-07 form (`items` as a list), and would
 * otherwise type both members as unknown. Rewritten here, on a copy, so the committed schema stays
 * exactly what Rust emits.
 */
function tuplesAsDraft07(node) {
  if (Array.isArray(node)) return node.map(tuplesAsDraft07);
  if (node === null || typeof node !== "object") return node;
  const copy = Object.fromEntries(Object.entries(node).map(([key, value]) => [key, tuplesAsDraft07(value)]));
  if (Array.isArray(copy.prefixItems)) {
    copy.items = copy.prefixItems;
    delete copy.prefixItems;
  }
  return copy;
}

/** Compiled TypeScript for every artifact, with the path each file must be written to. */
export async function generateAll() {
  const compiled = [];
  for (const artifact of artifacts) {
    const schema = JSON.parse(await readFile(join(schemaDir, artifact.schema), "utf8"));
    const types = await compile(tuplesAsDraft07(schema), artifact.name, {
      bannerComment: artifact.source === "engine" ? "/** GENERATED FILE - DO NOT EDIT. Source: backend/engine (Rust), the whole response as the engine serializes it. Regenerate with cargo run -p azmuth-hld-engine --example export_response_schema and pnpm contracts:gen. */" : (artifact.name !== "Graph" && artifact.name !== "ValidationReport") ? "/** GENERATED FILE - DO NOT EDIT. Source: backend/simulation (Rust). Regenerate with cargo run -p azmuth-hld-simulation --example export_trace_schema and pnpm contracts:gen. */" : banner,
      additionalProperties: false,
      declareExternallyReferenced: true,
      unreachableDefinitions: true,
    });
    // The graph artifact is the only one with enums an application enumerates, so it is the only one
    // that grows a runtime list. Keeping the addition here, in the generator, means `contracts:check`
    // fails if the list is ever hand-edited.
    const contents = artifact.name === "Graph" ? `${types}${valueListBlock(schema)}` : types;
    compiled.push({ outputPath: join(sourceDir, artifact.output), contents });
  }
  const reversed = JSON.parse(await readFile(join(schemaDir, "simulation-reversed-flow.json"), "utf8"));
  const nonRequest = JSON.parse(await readFile(join(schemaDir, "simulation-non-request-relationships.json"), "utf8"));
  const graph = JSON.parse(await readFile(join(schemaDir, "system-graph-0.3.0.schema.json"), "utf8"));
  const relationships = declaredValues(graph, "Relationship");
  if ([reversed,nonRequest].some(list => !Array.isArray(list) || list.some(value => !relationships.includes(value)))) throw new Error("Invalid Rust flow mapping");
  compiled.push({ outputPath: join(sourceDir, "simulation-flow.ts"), contents: `/** GENERATED from backend/simulation; run export_trace_schema and pnpm contracts:gen. */\nimport type { Relationship } from "./system-graph";\nexport const REVERSED_FLOW_RELATIONSHIPS = ${JSON.stringify(reversed)} as const satisfies readonly Relationship[];\nexport const NON_REQUEST_RELATIONSHIPS = ${JSON.stringify(nonRequest)} as const satisfies readonly Relationship[];\n` });
  const notModelled = JSON.parse(await readFile(join(schemaDir, "simulation-not-modelled.json"), "utf8"));
  if (!Array.isArray(notModelled) || notModelled.some(value => typeof value !== "string")) throw new Error("Invalid Rust not-modelled list");
  compiled.push({ outputPath: join(sourceDir, "simulation-not-modelled.ts"), contents: `/** GENERATED from backend/simulation NOT_MODELLED; run export_trace_schema and pnpm contracts:gen. */\nexport const NOT_MODELLED = ${JSON.stringify(notModelled, null, 2)} as const;\n` });
  return compiled;
}

/** The graph artifact, used by the drift-gate test to check a deliberately tampered copy. */
export function graphArtifactPath() {
  return join(sourceDir, "system-graph.ts");
}

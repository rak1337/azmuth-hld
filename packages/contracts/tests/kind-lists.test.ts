import { readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

import { describe, expect, it } from "vitest";

import { NODE_KINDS, RELATIONSHIPS } from "../src/system-graph";

/**
 * The drift gate the UI-004 palette defect requires.
 *
 * `TypeScript` erases a union at build time, so every consumer that needs "all of them" writes the
 * list out by hand. That is how the served workbench came to offer seven of the contract's thirty-four
 * kinds while typechecking perfectly: `satisfies readonly NodeKind[]` proves each entry is a valid
 * kind and says nothing about the ones that are missing. Nothing failed; the failure was silence.
 *
 * This gate compares the runtime lists against the contract's own enumeration and pins the count, so
 * the same silence cannot return. The proof is a chain, and every link is tested:
 *
 *   1. `backend/domain/src/kinds.rs` `NodeKind::ALL` / `Relationship::ALL`
 *      -> the committed JSON Schema, by
 *      `backend/domain/tests/contract.rs::committed_schema_matches_the_rust_source`.
 *   2. the committed JSON Schema -> this package's generated TypeScript, by
 *      `scripts/check.mjs`, exercised by `tests/drift-gate.test.ts`.
 *   3. the generated TypeScript -> the workbench, by `frontend/src/graph/kinds.drift.test.ts`.
 *
 * Step 3 reads this list, so a gate here is what makes the palette's count mean something.
 */
const contractsDir = fileURLToPath(new URL("..", import.meta.url));

/** The versioned schema the generated types and these lists are compiled from. */
const schema = JSON.parse(
  readFileSync(join(contractsDir, "schema", "system-graph-0.3.0.schema.json"), "utf8"),
) as { $defs: Record<string, { oneOf?: { const?: unknown }[] }> };

/** The string constants one schema definition declares, in schema order. */
function schemaValues(definition: string): string[] {
  const variants = schema.$defs[definition]?.oneOf ?? [];
  return variants.map((variant) => {
    expect(typeof variant.const, `${definition} variant must be a string constant`).toBe("string");
    return variant.const as string;
  });
}

/**
 * The contract's own lists, copied from `NodeKind::ALL` and `Relationship::ALL` in
 * `backend/domain/src/kinds.rs`.
 *
 * The length is the load-bearing part — 34 kinds and 15 relationships — but the order is pinned too,
 * because wire order is what the generated tuple preserves and a reordering would silently change the
 * palette's grouping. This copy is checked against the committed schema as well, so a single edit to
 * both the schema and the generated list still fails here.
 */
const RUST_NODE_KINDS = [
  "service",
  "worker",
  "database",
  "cache",
  "queue",
  "load_balancer",
  "external",
  "dns",
  "cdn",
  "waf",
  "network_load_balancer",
  "application_load_balancer",
  "api_gateway",
  "reverse_proxy",
  "serverless_function",
  "container_platform",
  "virtual_machine",
  "search_index",
  "object_storage",
  "data_warehouse",
  "time_series_store",
  "vector_store",
  "event_stream",
  "pub_sub_topic",
  "model_inference",
  "embedding_service",
  "training_job",
  "web_client",
  "mobile_client",
  "external_system",
  "identity_provider",
  "region",
  "availability_zone",
  "virtual_network",
] as const;

const RUST_RELATIONSHIPS = [
  "calls",
  "reads_from",
  "writes_to",
  "publishes_to",
  "consumes_from",
  "routes_to",
  "resolves_to",
  "replicates_to",
  "shards_to",
  "streams_to",
  "indexes",
  "authenticates_with",
  "observes",
  "serves_from",
  "embeds_into",
] as const;

describe("generated runtime kind and relationship lists", () => {
  it("exports every node kind the Rust vocabulary declares", () => {
    expect(NODE_KINDS.length).toBe(34);
    expect([...NODE_KINDS]).toEqual([...RUST_NODE_KINDS]);
  });

  it("exports every relationship the Rust vocabulary declares", () => {
    expect(RELATIONSHIPS.length).toBe(15);
    expect([...RELATIONSHIPS]).toEqual([...RUST_RELATIONSHIPS]);
  });

  it("matches the committed schema's own enumeration, in order", () => {
    expect([...NODE_KINDS]).toEqual(schemaValues("NodeKind"));
    expect([...RELATIONSHIPS]).toEqual(schemaValues("Relationship"));
  });

  it("is a closed set with no duplicate and no extra entry", () => {
    expect(new Set(NODE_KINDS).size).toBe(NODE_KINDS.length);
    expect(new Set(RELATIONSHIPS).size).toBe(RELATIONSHIPS.length);
    expect(new Set(NODE_KINDS)).toEqual(new Set(schemaValues("NodeKind")));
    expect(new Set(RELATIONSHIPS)).toEqual(new Set(schemaValues("Relationship")));
  });

  it("is not the seven-kind 0.1.0 subset the palette used to hard-code", () => {
    // The exact defect: seven entries that were all valid kinds and were silently incomplete.
    const legacy = ["service", "worker", "database", "cache", "queue", "load_balancer", "external"];
    expect([...NODE_KINDS].filter((kind) => legacy.includes(kind)).length).toBe(7);
    expect(NODE_KINDS.length).toBeGreaterThan(legacy.length);
  });
});

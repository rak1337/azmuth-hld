/** GENERATED from backend/simulation; run export_trace_schema and pnpm contracts:gen. */
import type { Relationship } from "./system-graph";
export const REVERSED_FLOW_RELATIONSHIPS = ["consumes_from"] as const satisfies readonly Relationship[];
export const NON_REQUEST_RELATIONSHIPS = ["replicates_to","shards_to"] as const satisfies readonly Relationship[];

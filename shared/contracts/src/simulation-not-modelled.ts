/** GENERATED from backend/simulation NOT_MODELLED; run export_trace_schema and pnpm contracts:gen. */
export const NOT_MODELLED = [
  "declared edge timeout_ms is carried into the model but not executed",
  "declared edge retries and backoff_ms are carried into the model but not executed",
  "cache values, refresh coalescing and physical fill traffic are not modelled; optional logical LRU key contents and fixed TTL are supported",
  "database internals, consensus, replica repair and physical replication throughput are not modelled; declared keyed-register visibility and explicit physical read queries are supported",
  "automatic request/response round trips are not inferred; timing is declared per directed wire, including explicit returns and physical read replies",
  "autoscaling adds and retires whole instances by measured utilisation; it ignores per-instance CPU, memory and placement limits",
  "payload size has no effect on service time",
  "cost is not simulated; the workbench estimates it from engine-reported instance counts and prices you enter"
] as const;

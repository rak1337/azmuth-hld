/**
 * Start a design from what already exists: a Terraform plan, or an OpenTelemetry trace.
 *
 * Both importers write the console notation and hand it to {@link parseNotation}, so an imported design is
 * held to exactly the rules a typed one is, and whatever the notation cannot express is reported, not
 * guessed. Each importer also returns notes: what it skipped and why, and what it measured (trace span
 * durations), so the reader can see how much of the picture came across.
 *
 * A Terraform plan says what exists, not how long anything takes, so it carries no service times. A trace
 * does: each service's self time (its handled spans minus the time its children covered) and each store's
 * client-span time become per-kind service-time seeds, which the import makes the run settings.
 *
 * A trace also says when each user request arrived and which way it went. {@link traceReplay} turns that
 * into one workload per route, with traffic windows that send each route's requests at the times the
 * trace recorded them, to the resolution the engine's 32 windows allow.
 */

import type { Graph, NodeKind, TrafficWindow, Workload } from "@azmuth-hld/contracts";

import { parseNotation, type NotationProblem } from "../graph/notation";
import { flowEdges } from "../sim/flowWiring";

export interface ImportResult {
  readonly format: "terraform" | "otel";
  readonly notation: string;
  readonly graph: Graph;
  readonly problems: readonly NotationProblem[];
  readonly notes: readonly string[];
  /** Measured service-time seeds per kind, in whole milliseconds; empty when the file measures none. */
  readonly serviceMs: Readonly<Partial<Record<NodeKind, number>>>;
  /** The trace's user requests as workloads, when it recorded when they arrived. */
  readonly replay?: TraceReplay;
}

export interface TraceReplay {
  /** One workload per route, its windows sending that route's requests when the trace saw them. */
  readonly workloads: readonly Workload[];
  /** The run length the replay needs: the recorded stretch, capped at {@link MAX_REPLAY_MS}. */
  readonly durationMs: number;
  /** User requests the trace recorded, and the arrivals the windows will make. */
  readonly traced: number;
  readonly replayed: number;
  /** The timing resolution: arrivals keep their place to within one window of this many milliseconds. */
  readonly windowMs: number;
}

/** A replay covers at most this much of a trace; later requests are dropped and counted. */
export const MAX_REPLAY_MS = 60_000;
/** Routes kept, by request count; the rest are dropped and counted. */
export const MAX_REPLAY_ROUTES = 8;
/** Fewer user requests than this are a sample of paths, not traffic; the run keeps its steady load. */
export const MIN_REPLAY_REQUESTS = 10;
const MAX_WINDOWS = 32;

export type ImportOutcome = { readonly ok: true; readonly result: ImportResult } | { readonly ok: false; readonly message: string };

type Json = Record<string, unknown>;
const isObject = (value: unknown): value is Json => typeof value === "object" && value !== null && !Array.isArray(value);
const array = (value: unknown): readonly unknown[] => (Array.isArray(value) ? value : []);

/** A name the notation reads as one part: no arrows, commas, brackets, comments or a trailing `xN`. */
function partName(raw: string): string {
  const cleaned = raw
    .replace(/[^A-Za-z0-9 _.-]+/g, " ")
    .replace(/_/g, " ")
    .replace(/\s+x\d+$/i, "")
    .replace(/\s+/g, " ")
    .trim();
  return cleaned === "" ? "part" : cleaned.slice(0, 60);
}

/** One part with its kind spelled out, so the name never has to suggest it. */
function part(name: string, kind: NodeKind, copies?: number): string {
  const scale = copies !== undefined && copies > 1 && (kind === "service" || kind === "worker") ? ` x${String(Math.min(copies, 64))}` : "";
  return `${name} (${kind})${scale}`;
}

/** Earlier tiers face the user; traffic flows from a lower rank to a higher one. */
const RANK: Partial<Record<NodeKind, number>> = {
  web_client: 0,
  cdn: 1,
  api_gateway: 2,
  load_balancer: 2,
  application_load_balancer: 2,
  network_load_balancer: 2,
  service: 3,
  serverless_function: 3,
  worker: 3,
  cache: 4,
  queue: 4,
  pub_sub_topic: 4,
  event_stream: 4,
  search_index: 5,
  object_storage: 5,
  database: 5,
};

function finish(
  format: ImportResult["format"],
  lines: readonly string[],
  notes: readonly string[],
  serviceMs: Readonly<Partial<Record<NodeKind, number>>> = {},
  replay?: (graph: Graph) => { readonly replay: TraceReplay | null; readonly notes: readonly string[] },
): ImportOutcome {
  if (lines.length === 0) {
    return { ok: false, message: format === "terraform" ? "The plan declares no resource Azmuth can model." : "The trace has no spans Azmuth can read." };
  }
  const notation = lines.join("\n");
  const parsed = parseNotation(notation);
  const replayed = replay?.(parsed.graph);
  return {
    ok: true,
    result: {
      format,
      notation,
      graph: parsed.graph,
      problems: parsed.problems,
      notes: [...notes, ...(replayed?.notes ?? [])],
      serviceMs,
      ...(replayed?.replay ? { replay: replayed.replay } : {}),
    },
  };
}

/* ---------------------------------------------------------------------------------------------- */
/* Terraform                                                                                        */

const TERRAFORM_KINDS: Readonly<Record<string, NodeKind>> = {
  aws_cloudfront_distribution: "cdn",
  azurerm_cdn_profile: "cdn",
  aws_api_gateway_rest_api: "api_gateway",
  aws_apigatewayv2_api: "api_gateway",
  aws_lb: "application_load_balancer",
  aws_alb: "application_load_balancer",
  aws_elb: "network_load_balancer",
  azurerm_lb: "network_load_balancer",
  azurerm_application_gateway: "application_load_balancer",
  google_compute_url_map: "application_load_balancer",
  aws_ecs_service: "service",
  aws_instance: "service",
  aws_autoscaling_group: "service",
  kubernetes_deployment: "service",
  kubernetes_deployment_v1: "service",
  google_cloud_run_service: "service",
  google_cloud_run_v2_service: "service",
  azurerm_linux_web_app: "service",
  azurerm_container_app: "service",
  aws_lambda_function: "serverless_function",
  google_cloudfunctions_function: "serverless_function",
  google_cloudfunctions2_function: "serverless_function",
  azurerm_function_app: "serverless_function",
  aws_db_instance: "database",
  aws_rds_cluster: "database",
  aws_dynamodb_table: "database",
  google_sql_database_instance: "database",
  google_spanner_instance: "database",
  azurerm_postgresql_flexible_server: "database",
  azurerm_cosmosdb_account: "database",
  aws_elasticache_cluster: "cache",
  aws_elasticache_replication_group: "cache",
  google_redis_instance: "cache",
  azurerm_redis_cache: "cache",
  aws_sqs_queue: "queue",
  azurerm_servicebus_queue: "queue",
  aws_sns_topic: "pub_sub_topic",
  google_pubsub_topic: "pub_sub_topic",
  aws_kinesis_stream: "event_stream",
  aws_msk_cluster: "event_stream",
  aws_s3_bucket: "object_storage",
  google_storage_bucket: "object_storage",
  aws_opensearch_domain: "search_index",
  aws_elasticsearch_domain: "search_index",
};

/**
 * Resources that carry traffic between two modelled ones without being one themselves: a listener joins a
 * balancer to a target group, a target group to a service, a task definition to the stores its containers
 * name. Glue such as IAM, subnets and security groups is deliberately absent: it touches everything and
 * would wire every part to every other.
 */
const BRIDGES = /^(aws_(lb|alb)_(listener|listener_rule|target_group|target_group_attachment)|aws_api_gateway_(integration|method|resource)|aws_apigatewayv2_(integration|route)|aws_lambda_event_source_mapping|aws_sns_topic_subscription|aws_lambda_permission|aws_ecs_task_definition|aws_launch_template|kubernetes_service(_v1)?|aws_autoscaling_attachment)$/;

/** Bridges that mean "reads from" rather than "calls": the function consumes the queue or stream. */
const CONSUMES = /^(aws_lambda_event_source_mapping|aws_sns_topic_subscription)$/;

interface TerraformResource {
  readonly address: string;
  readonly type: string;
  readonly name: string;
  readonly references: readonly string[];
}

/** Every `references` array under a configuration block, however deeply nested. */
function collectReferences(value: unknown, into: Set<string>): void {
  if (Array.isArray(value)) {
    for (const item of value) collectReferences(item, into);
    return;
  }
  if (!isObject(value)) return;
  for (const [key, child] of Object.entries(value)) {
    if (key === "references") {
      for (const reference of array(child)) if (typeof reference === "string") into.add(reference);
    } else {
      collectReferences(child, into);
    }
  }
}

/** `module.app.aws_lb.main.arn` → `module.app.aws_lb.main`, relative to the module it was written in. */
function referenceAddress(reference: string, prefix: string): string | null {
  const parts = reference.split(".");
  let index = 0;
  const modules: string[] = [];
  while (parts[index] === "module" && parts[index + 1] !== undefined) {
    modules.push(`module.${parts[index + 1]!}`);
    index += 2;
  }
  const type = parts[index];
  const name = parts[index + 1];
  if (!type || !name || type === "var" || type === "local" || type === "data" || type === "each" || type === "count" || type === "path") return null;
  return `${prefix}${modules.map((module) => `${module}.`).join("")}${type}.${name.replace(/\[.*$/, "")}`;
}

function configurationResources(module: unknown, prefix: string, into: TerraformResource[]): void {
  if (!isObject(module)) return;
  for (const resource of array(module.resources)) {
    if (!isObject(resource) || resource.mode === "data") continue;
    const type = typeof resource.type === "string" ? resource.type : "";
    const name = typeof resource.name === "string" ? resource.name : "";
    if (!type || !name) continue;
    const raw = new Set<string>();
    collectReferences(resource.expressions, raw);
    const references = [...raw].map((reference) => referenceAddress(reference, prefix)).filter((address): address is string => address !== null);
    into.push({ address: `${prefix}${type}.${name}`, type, name, references });
  }
  const calls = isObject(module.module_calls) ? module.module_calls : {};
  for (const [callName, call] of Object.entries(calls)) {
    if (isObject(call)) configurationResources(call.module, `${prefix}module.${callName}.`, into);
  }
}

/** Planned (or applied) attribute values by address, for copy counts. */
function plannedValues(module: unknown, into: Map<string, Json>): void {
  if (!isObject(module)) return;
  for (const resource of array(module.resources)) {
    if (isObject(resource) && typeof resource.address === "string" && isObject(resource.values)) {
      into.set(resource.address.replace(/\[.*?\]/g, ""), resource.values);
    }
  }
  for (const child of array(module.child_modules)) plannedValues(child, into);
}

function copiesFrom(type: string, values: Json | undefined): number | undefined {
  if (!values) return undefined;
  const number = (value: unknown) => (typeof value === "number" && Number.isFinite(value) ? value : undefined);
  if (type === "aws_ecs_service") return number(values.desired_count);
  if (type === "aws_autoscaling_group") return number(values.desired_capacity) ?? number(values.min_size);
  if (type.startsWith("kubernetes_deployment")) {
    const spec = array(values.spec)[0];
    return isObject(spec) ? number(spec.replicas) ?? (typeof spec.replicas === "string" ? Number(spec.replicas) : undefined) : undefined;
  }
  return undefined;
}

export function importTerraformPlan(input: unknown): ImportOutcome {
  if (!isObject(input) || !(isObject(input.configuration) || isObject(input.values) || isObject(input.planned_values))) {
    return { ok: false, message: "This is not Terraform JSON. Write it with `terraform show -json plan.out > plan.json`." };
  }
  const resources: TerraformResource[] = [];
  configurationResources(isObject(input.configuration) ? input.configuration.root_module : undefined, "", resources);
  const values = new Map<string, Json>();
  plannedValues(isObject(input.planned_values) ? input.planned_values.root_module : undefined, values);
  plannedValues(isObject(input.values) ? input.values.root_module : undefined, values);
  if (resources.length === 0) {
    // State JSON has values but no configuration, so there are parts but no references to wire them with.
    for (const address of values.keys()) {
      const match = /(?:^|\.)([a-z0-9_]+)\.([^.]+)$/.exec(address);
      if (match) resources.push({ address, type: match[1]!, name: match[2]!, references: [] });
    }
  }

  const byAddress = new Map(resources.map((resource) => [resource.address, resource]));
  const modelled = resources.filter((resource) => TERRAFORM_KINDS[resource.type] !== undefined);
  const names = new Map<string, string>();
  const taken = new Set<string>();
  for (const resource of modelled) {
    let name = partName(resource.name === "this" || resource.name === "main" || resource.name === "default" ? resource.type.replace(/^(aws|google|azurerm|kubernetes)_/, "") : resource.name);
    if (taken.has(name.toLowerCase())) name = partName(`${resource.name} ${resource.type.replace(/^(aws|google|azurerm|kubernetes)_/, "")}`);
    let suffix = 2;
    const base = name;
    while (taken.has(name.toLowerCase())) name = `${base} ${String(suffix++)}`;
    taken.add(name.toLowerCase());
    names.set(resource.address, name);
  }

  // An undirected adjacency over references, walked only through bridges.
  const neighbours = new Map<string, Set<string>>();
  const link = (a: string, b: string) => {
    if (a === b || !byAddress.has(a) || !byAddress.has(b)) return;
    (neighbours.get(a) ?? neighbours.set(a, new Set()).get(a)!).add(b);
    (neighbours.get(b) ?? neighbours.set(b, new Set()).get(b)!).add(a);
  };
  for (const resource of resources) for (const reference of resource.references) link(resource.address, reference);

  const edges = new Map<string, { from: string; to: string; consumes: boolean }>();
  for (const start of modelled) {
    const seen = new Set([start.address]);
    let frontier: { address: string; consumes: boolean }[] = [{ address: start.address, consumes: false }];
    for (let depth = 0; depth < 3 && frontier.length; depth += 1) {
      const next: { address: string; consumes: boolean }[] = [];
      for (const { address, consumes } of frontier) {
        for (const neighbour of neighbours.get(address) ?? []) {
          if (seen.has(neighbour)) continue;
          seen.add(neighbour);
          const resource = byAddress.get(neighbour)!;
          if (TERRAFORM_KINDS[resource.type] !== undefined) {
            const a = start;
            const b = resource;
            const rankA = RANK[TERRAFORM_KINDS[a.type]!] ?? 3;
            const rankB = RANK[TERRAFORM_KINDS[b.type]!] ?? 3;
            const forward = rankA !== rankB ? rankA < rankB : a.references.includes(b.address);
            const [from, to] = forward ? [a, b] : [b, a];
            const key = `${from.address}→${to.address}`;
            // Two stores named by the same task definition are not wired to each other: one side calls.
            const direct = a.references.includes(b.address) || b.references.includes(a.address);
            if ((rankA !== rankB && Math.min(rankA, rankB) <= 3) || direct) edges.set(key, { from: from.address, to: to.address, consumes });
          } else if (BRIDGES.test(resource.type)) {
            next.push({ address: neighbour, consumes: consumes || CONSUMES.test(resource.type) });
          }
        }
      }
      frontier = next;
    }
  }

  const lines: string[] = [];
  const declared = new Set<string>();
  const label = (address: string) => {
    const resource = byAddress.get(address)!;
    const name = names.get(address)!;
    if (declared.has(address)) return name;
    declared.add(address);
    return part(name, TERRAFORM_KINDS[resource.type]!, copiesFrom(resource.type, values.get(address)));
  };
  const inbound = new Set([...edges.values()].map((edge) => edge.to));
  const entries = modelled.filter((resource) => !inbound.has(resource.address) && (RANK[TERRAFORM_KINDS[resource.type]!] ?? 3) <= 3 && [...edges.values()].some((edge) => edge.from === resource.address && !edge.consumes));
  for (const entry of entries) lines.push(`users (web_client) -> ${label(entry.address)}`);
  for (const edge of edges.values()) {
    const consumer = edge.consumes && (RANK[TERRAFORM_KINDS[byAddress.get(edge.to)!.type]!] ?? 0) === 4;
    lines.push(`${label(edge.from)} ${consumer ? "-consumes->" : "->"} ${label(edge.to)}`);
  }
  for (const resource of modelled) if (!declared.has(resource.address)) lines.push(label(resource.address));

  const skipped = new Map<string, number>();
  for (const resource of resources) {
    if (TERRAFORM_KINDS[resource.type] === undefined && !BRIDGES.test(resource.type)) skipped.set(resource.type, (skipped.get(resource.type) ?? 0) + 1);
  }
  const notes = [
    `${String(modelled.length)} of ${String(resources.length)} resources became components; ${String(edges.size)} wires came from their references.`,
    ...(skipped.size ? [`Not modelled: ${[...skipped.entries()].sort((a, b) => b[1] - a[1]).slice(0, 8).map(([type, count]) => `${type}${count > 1 ? ` ×${String(count)}` : ""}`).join(", ")}${skipped.size > 8 ? ", …" : ""}.`] : []),
    ...(entries.length ? ["Users are wired to the parts nothing else calls. Check that they are your real entry points."] : []),
    "Terraform says what exists, not how long each part takes: service times stay as the run settings state them.",
  ];
  return finish("terraform", lines, notes);
}

/* ---------------------------------------------------------------------------------------------- */
/* OpenTelemetry                                                                                    */

interface Span {
  readonly id: string;
  readonly parent: string | null;
  readonly service: string;
  readonly instance: string | null;
  readonly kind: "server" | "client" | "producer" | "consumer" | "internal";
  readonly attributes: ReadonlyMap<string, string>;
  readonly durationMs: number | null;
  /** Start and end in milliseconds since the epoch, when both are readable. */
  readonly startMs: number | null;
  readonly endMs: number | null;
}

function attributeMap(list: unknown): Map<string, string> {
  const map = new Map<string, string>();
  for (const entry of array(list)) {
    if (!isObject(entry) || typeof entry.key !== "string" || !isObject(entry.value)) continue;
    const value = entry.value.stringValue ?? entry.value.intValue ?? entry.value.doubleValue ?? entry.value.boolValue;
    if (value !== undefined && value !== null) map.set(entry.key, String(value));
  }
  return map;
}

const SPAN_KINDS: Readonly<Record<string, Span["kind"]>> = {
  "1": "internal", "2": "server", "3": "client", "4": "producer", "5": "consumer",
  SPAN_KIND_INTERNAL: "internal", SPAN_KIND_SERVER: "server", SPAN_KIND_CLIENT: "client", SPAN_KIND_PRODUCER: "producer", SPAN_KIND_CONSUMER: "consumer",
};

/** A nanosecond timestamp as milliseconds, kept exact to the microsecond. */
function epochMs(value: unknown): number | null {
  if (typeof value !== "string" && typeof value !== "number") return null;
  try {
    return Number(BigInt(value) / 1000n) / 1000;
  } catch {
    return null;
  }
}

function timing(span: Json): Pick<Span, "durationMs" | "startMs" | "endMs"> {
  const startMs = epochMs(span.startTimeUnixNano);
  const endMs = epochMs(span.endTimeUnixNano);
  if (startMs === null || endMs === null || endMs < startMs) return { durationMs: null, startMs: null, endMs: null };
  return { durationMs: endMs - startMs, startMs, endMs };
}

/** How much of the parent's own interval its children covered, counting overlapping children once. */
function coveredMs(parent: Span, children: readonly Span[]): number {
  if (parent.startMs === null || parent.endMs === null) return 0;
  const intervals = children
    .filter((child) => child.startMs !== null && child.endMs !== null)
    .map((child) => [Math.max(child.startMs!, parent.startMs!), Math.min(child.endMs!, parent.endMs!)] as const)
    .filter(([start, end]) => end > start)
    .sort((a, b) => a[0] - b[0]);
  let covered = 0;
  let reach = -Infinity;
  for (const [start, end] of intervals) {
    if (end <= reach) continue;
    covered += end - Math.max(start, reach);
    reach = end;
  }
  return covered;
}

function readSpans(input: unknown): Span[] {
  const batches = Array.isArray(input) ? input : [input];
  const spans: Span[] = [];
  for (const batch of batches) {
    if (!isObject(batch)) continue;
    for (const resourceSpans of array(batch.resourceSpans ?? batch.resource_spans)) {
      if (!isObject(resourceSpans)) continue;
      const resource = attributeMap(isObject(resourceSpans.resource) ? resourceSpans.resource.attributes : undefined);
      const service = resource.get("service.name") ?? "unknown service";
      const instance = resource.get("service.instance.id") ?? resource.get("host.name") ?? null;
      for (const scope of array(resourceSpans.scopeSpans ?? resourceSpans.instrumentationLibrarySpans ?? resourceSpans.scope_spans)) {
        if (!isObject(scope)) continue;
        for (const raw of array(scope.spans)) {
          if (!isObject(raw) || typeof raw.spanId !== "string") continue;
          spans.push({
            id: raw.spanId,
            parent: typeof raw.parentSpanId === "string" && raw.parentSpanId !== "" ? raw.parentSpanId : null,
            service,
            instance,
            kind: SPAN_KINDS[String(raw.kind ?? "1")] ?? "internal",
            attributes: attributeMap(raw.attributes),
            ...timing(raw),
          });
        }
      }
    }
  }
  return spans;
}

/** The store or broker an outbound span talks to, when its attributes name one. */
function dependencyOf(span: Span): { readonly name: string; readonly kind: NodeKind; readonly consumes: boolean } | null {
  const db = span.attributes.get("db.system") ?? span.attributes.get("db.system.name");
  if (db) {
    const name = span.attributes.get("db.name") ?? span.attributes.get("db.namespace") ?? span.attributes.get("server.address") ?? db;
    return { name: partName(name === db ? db : `${name} ${db}`), kind: /^(redis|memcached|valkey)$/i.test(db) ? "cache" : /^(elasticsearch|opensearch)$/i.test(db) ? "search_index" : "database", consumes: false };
  }
  const messaging = span.attributes.get("messaging.system");
  if (messaging) {
    const destination = span.attributes.get("messaging.destination.name") ?? span.attributes.get("messaging.destination") ?? messaging;
    return { name: partName(destination === messaging ? messaging : `${destination} ${messaging}`), kind: /kafka|kinesis|pulsar/i.test(messaging) ? "event_stream" : /sns|pubsub|gcp_pubsub/i.test(messaging) ? "pub_sub_topic" : "queue", consumes: span.kind === "consumer" };
  }
  const peer = span.attributes.get("peer.service");
  return peer ? { name: partName(peer), kind: "external_system", consumes: false } : null;
}

function median(values: readonly number[]): number | null {
  if (values.length === 0) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const middle = sorted.length / 2;
  return sorted.length % 2 === 1 ? sorted[Math.floor(middle)]! : (sorted[middle - 1]! + sorted[middle]!) / 2;
}

/** A user request the trace recorded: when it arrived, and the parts it went through, by name. */
interface TracedRequest {
  readonly atMs: number;
  readonly route: readonly string[];
}

/**
 * The windows that send `times` (sorted, relative to the run's start) within `durationMs`. The run is cut
 * into equal slots; each slot with arrivals gets a window of just that slot, and each stretch of empty
 * slots a quiet window, so the windows tile the run and send nothing the trace did not have. Within a
 * window the engine spaces arrivals evenly from its start, so a request keeps its place to within one slot.
 * Returns null when the windows would be more than the engine accepts.
 */
function replayWindows(times: readonly number[], durationMs: number, slotMs: number): { readonly windows: TrafficWindow[]; readonly arrivals: number } | null {
  const counts = new Map<number, number>();
  for (const time of times) counts.set(Math.floor(time / slotMs), (counts.get(Math.floor(time / slotMs)) ?? 0) + 1);
  const slots = [...counts.keys()].sort((a, b) => a - b);
  const windows: TrafficWindow[] = [];
  let arrivals = 0;
  let cursor = 0;
  for (const slot of slots) {
    const start = slot * slotMs;
    const end = Math.min(durationMs, start + slotMs);
    if (start > cursor) windows.push({ start_ms: cursor, end_ms: start, arrival_interval_ms: 0 });
    const wanted = counts.get(slot)!;
    const length = end - start;
    // The engine sends ceil(length / interval) arrivals; pick the interval that comes closest to the count.
    const candidates = [Math.floor(length / wanted), Math.ceil(length / wanted)].map((value) => Math.max(1, value));
    const sent = (interval: number) => Math.ceil(length / interval);
    const interval = candidates.reduce((best, value) => (Math.abs(sent(value) - wanted) < Math.abs(sent(best) - wanted) ? value : best));
    windows.push({ start_ms: start, end_ms: end, arrival_interval_ms: interval });
    arrivals += sent(interval);
    cursor = end;
  }
  if (cursor < durationMs) windows.push({ start_ms: cursor, end_ms: durationMs, arrival_interval_ms: 0 });
  return windows.length > MAX_WINDOWS ? null : { windows, arrivals };
}

/**
 * The requests as workloads on the imported design. Each route is matched to the design's parts by name
 * and followed only along wires the design has; a route is cut where it leaves them.
 */
/** A request already placed on the design: when it arrived, and the component ids it went through. */
export interface PlacedRequest {
  readonly atMs: number;
  readonly path: readonly string[];
}

/** The first and last arrival. A loop, because a log can hold more requests than one call can take arguments. */
export function spanOf(requests: readonly { readonly atMs: number }[]): { readonly firstMs: number; readonly lastMs: number } {
  let firstMs = Infinity;
  let lastMs = -Infinity;
  for (const { atMs } of requests) {
    firstMs = Math.min(firstMs, atMs);
    lastMs = Math.max(lastMs, atMs);
  }
  return { firstMs, lastMs };
}

/**
 * Turns placed requests into workloads whose traffic windows send each route's requests when they
 * arrived. `firstMs` and `lastMs` span every request the source recorded, placed or not, so the run
 * covers the stretch it saw. Workload ids are `<prefix>-<end component>`.
 */
export function replayPlaced(
  prefix: string,
  placed: readonly PlacedRequest[],
  span: { readonly firstMs: number; readonly lastMs: number },
  recorded: number,
  noun: string,
): { readonly replay: TraceReplay | null; readonly notes: readonly string[] } {
  const notes: string[] = [];
  const durationMs = Math.min(MAX_REPLAY_MS, Math.max(1, Math.ceil(span.lastMs - span.firstMs) + 1));
  const groups = new Map<string, { path: readonly string[]; times: number[] }>();
  let late = 0;
  for (const request of placed) {
    const at = request.atMs - span.firstMs;
    if (at >= durationMs) {
      late += 1;
      continue;
    }
    const key = request.path.join("\u0000");
    const group = groups.get(key) ?? groups.set(key, { path: request.path, times: [] }).get(key)!;
    group.times.push(at);
  }
  const ranked = [...groups.values()].sort((a, b) => b.times.length - a.times.length);
  const kept = ranked.slice(0, MAX_REPLAY_ROUTES);
  const dropped = ranked.slice(MAX_REPLAY_ROUTES).reduce((sum, group) => sum + group.times.length, 0);

  // The finest slot at which every route's windows, quiet gaps included, fit what the engine accepts.
  let slotMs = Math.max(1, Math.ceil(durationMs / MAX_WINDOWS));
  const windowsAt = (size: number) => kept.map((group) => replayWindows(group.times.sort((a, b) => a - b), durationMs, size));
  let routes = windowsAt(slotMs);
  while (routes.some((route) => route === null)) {
    slotMs *= 2;
    routes = windowsAt(slotMs);
  }

  const used = new Set<string>();
  const workloads: Workload[] = [];
  let replayed = 0;
  for (const [index, group] of kept.entries()) {
    const end = group.path[group.path.length - 1]!;
    let id = `${prefix}-${end}`;
    for (let n = 2; used.has(id); n += 1) id = `${prefix}-${end}-${String(n)}`;
    used.add(id);
    const { windows, arrivals } = routes[index]!;
    replayed += arrivals;
    workloads.push({ id, path: [...group.path], arrival_interval_ms: durationMs, duration_ms: durationMs, traffic_windows: windows });
  }

  if (late > 0) notes.push(`Replay covers the first ${String(MAX_REPLAY_MS / 1000)} s; ${String(late)} later ${late === 1 ? "request was" : "requests were"} left out.`);
  if (dropped > 0) notes.push(`Replay keeps the ${String(MAX_REPLAY_ROUTES)} busiest routes; ${String(dropped)} ${dropped === 1 ? "request" : "requests"} on rarer routes ${dropped === 1 ? "was" : "were"} left out.`);
  if (workloads.length === 0) return { replay: null, notes };
  const count = kept.reduce((sum, group) => sum + group.times.length, 0);
  notes.push(
    `Run set to replay ${String(count)} ${noun}${count === 1 ? "" : "s"} on ${String(workloads.length)} ${workloads.length === 1 ? "route" : "routes"} over ${(durationMs / 1000).toFixed(durationMs < 10_000 ? 2 : 1)} s, each kept to within ${String(slotMs)} ms of when it arrived` +
      (replayed === count ? "." : `; the windows send ${String(replayed)}, as close as their even spacing comes.`),
  );
  return { replay: { workloads, durationMs, traced: recorded, replayed, windowMs: slotMs }, notes };
}

export function traceReplay(graph: Graph, requests: readonly TracedRequest[]): { readonly replay: TraceReplay | null; readonly notes: readonly string[] } {
  if (requests.length < MIN_REPLAY_REQUESTS) {
    const notes = requests.length > 0 ? [`${String(requests.length)} user ${requests.length === 1 ? "request is" : "requests are"} too few to replay; the run keeps its steady load. A trace export with ${String(MIN_REPLAY_REQUESTS)} or more is replayed at its own timing.`] : [];
    return { replay: null, notes };
  }
  const idByName = new Map(graph.nodes.map((node) => [node.label.toLowerCase(), node.id]));
  const hops = new Set(flowEdges(graph.edges).map((edge) => `${edge.source}\u0000${edge.target}`));
  const placed: PlacedRequest[] = [];
  let cut = 0;
  let unplaced = 0;
  for (const request of requests) {
    const path: string[] = [];
    for (const name of request.route) {
      const id = idByName.get(name.toLowerCase());
      if (id === undefined || (path.length > 0 && !hops.has(`${path[path.length - 1]!}\u0000${id}`))) break;
      path.push(id);
    }
    if (path.length < 2) {
      unplaced += 1;
      continue;
    }
    if (path.length < request.route.length) cut += 1;
    placed.push({ atMs: request.atMs, path });
  }
  const result = replayPlaced("trace", placed, spanOf(requests), requests.length, "user request");
  const notes: string[] = [];
  if (unplaced > 0) notes.push(`${String(unplaced)} ${unplaced === 1 ? "request" : "requests"} could not be placed on the design and ${unplaced === 1 ? "was" : "were"} left out of the replay.`);
  if (cut > 0) notes.push(`${String(cut)} ${cut === 1 ? "request's route was" : "requests' routes were"} cut where ${cut === 1 ? "it left" : "they left"} the design's wires.`);
  return { replay: result.replay, notes: [...notes, ...result.notes] };
}

export function importOtelTrace(input: unknown): ImportOutcome {
  const spans = readSpans(input);
  if (spans.length === 0) {
    return { ok: false, message: "No spans found. Azmuth reads OTLP JSON: an object (or array of objects) with resourceSpans." };
  }
  const byId = new Map(spans.map((span) => [span.id, span]));
  const childServices = new Map<string, Set<string>>();
  for (const span of spans) {
    const parent = span.parent === null ? undefined : byId.get(span.parent);
    if (parent && parent.service !== span.service) (childServices.get(parent.id) ?? childServices.set(parent.id, new Set()).get(parent.id)!).add(span.service);
  }

  const serviceNames = new Map<string, string>();
  for (const span of spans) if (!serviceNames.has(span.service)) serviceNames.set(span.service, partName(span.service));
  const instances = new Map<string, Set<string>>();
  for (const span of spans) if (span.instance) (instances.get(span.service) ?? instances.set(span.service, new Set()).get(span.service)!).add(span.instance);

  const edges = new Map<string, string>();
  const dependencies = new Map<string, NodeKind>();
  const addEdge = (from: string, to: string, consumes: boolean) => {
    if (from !== to) edges.set(`${from}\u0000${to}`, consumes ? "-consumes->" : "->");
  };
  const roots = new Set<string>();
  for (const span of spans) {
    const parent = span.parent === null ? undefined : byId.get(span.parent);
    if (parent && parent.service !== span.service) addEdge(serviceNames.get(parent.service)!, serviceNames.get(span.service)!, false);
    if (!parent && (span.kind === "server" || span.kind === "consumer" || span.kind === "internal")) roots.add(span.service);
    if ((span.kind === "client" || span.kind === "producer" || span.kind === "consumer") && !childServices.has(span.id)) {
      const dependency = dependencyOf(span);
      if (dependency && dependency.name.toLowerCase() !== serviceNames.get(span.service)!.toLowerCase()) {
        dependencies.set(dependency.name, dependency.kind);
        addEdge(serviceNames.get(span.service)!, dependency.name, dependency.consumes);
      }
    }
  }

  const declared = new Set<string>();
  const label = (name: string) => {
    if (declared.has(name)) return name;
    declared.add(name);
    const service = [...serviceNames.entries()].find(([, value]) => value === name)?.[0];
    if (service !== undefined) return part(name, "service", instances.get(service)?.size);
    return part(name, dependencies.get(name) ?? "service");
  };
  const lines: string[] = [];
  // A root that only consumes is fed by its queue, not by users.
  for (const root of roots) {
    const name = serviceNames.get(root)!;
    if (spans.some((span) => span.service === root && span.parent === null && span.kind === "server")) lines.push(`users (web_client) -> ${label(name)}`);
  }
  for (const [key, arrow] of edges) {
    const [from, to] = key.split("\u0000") as [string, string];
    lines.push(arrow === "-consumes->" ? `${label(from)} -consumes-> ${label(to)}` : `${label(from)} -> ${label(to)}`);
  }
  for (const name of serviceNames.values()) if (!declared.has(name)) lines.push(label(name));

  const notes: string[] = [`${String(spans.length)} spans from ${String(serviceNames.size)} services; ${String(edges.size)} wires came from parent links and client spans.`];

  // Self time: what a service spent handling a request beyond the calls it made. The engine's service
  // time is exactly that, since downstream time is simulated by the downstream parts.
  const children = new Map<string, Span[]>();
  for (const span of spans) if (span.parent !== null) (children.get(span.parent) ?? children.set(span.parent, []).get(span.parent)!).push(span);
  const samples = new Map<NodeKind, number[]>();
  const sample = (kind: NodeKind, value: number) => (samples.get(kind) ?? samples.set(kind, []).get(kind)!).push(value);
  for (const [service, name] of serviceNames) {
    const handled = spans.filter((span) => span.service === service && (span.kind === "server" || span.kind === "consumer") && span.durationMs !== null);
    const self = handled.map((span) => Math.max(0, span.durationMs! - coveredMs(span, children.get(span.id) ?? [])));
    for (const value of self) sample("service", value);
    const middle = median(self);
    if (middle !== null) notes.push(`${name}: median self time ${middle.toFixed(1)} ms over ${String(self.length)} handled ${self.length === 1 ? "span" : "spans"}.`);
  }
  // A store's time is what its callers waited on it: the client or producer span, network included.
  for (const span of spans) {
    if (span.durationMs === null || (span.kind !== "client" && span.kind !== "producer") || childServices.has(span.id)) continue;
    const dependency = dependencyOf(span);
    if (dependency && dependency.kind !== "external_system") sample(dependency.kind, span.durationMs);
  }
  const serviceMs: Partial<Record<NodeKind, number>> = {};
  for (const [kind, values] of samples) {
    const middle = median(values);
    if (middle !== null) serviceMs[kind] = Math.max(1, Math.round(middle));
  }
  const measured = Object.entries(serviceMs).map(([kind, ms]) => `${kind.replace(/_/g, " ")} ${String(ms)} ms`);
  if (measured.length > 0) {
    notes.push(`Service times set from the trace's medians, per kind: ${measured.join(", ")}. Parts of one kind share one time; edit them in Run settings.`);
  }
  // Each user request: a parentless server span, followed down its calls to the deepest part it reached.
  const deepest = (span: Span): string[] => {
    let best: string[] = [];
    for (const child of children.get(span.id) ?? []) {
      let route: string[];
      if (child.service !== span.service) route = [serviceNames.get(child.service)!, ...deepest(child)];
      else if ((child.kind === "client" || child.kind === "producer") && !childServices.has(child.id)) {
        const dependency = dependencyOf(child);
        route = dependency && !dependency.consumes && dependency.name.toLowerCase() !== serviceNames.get(span.service)!.toLowerCase() ? [dependency.name] : [];
      } else route = deepest(child);
      if (route.length > best.length) best = route;
    }
    return best;
  };
  const requests = spans
    .filter((span) => span.parent === null && span.kind === "server" && span.startMs !== null)
    .map((span) => ({ atMs: span.startMs!, route: ["users", serviceNames.get(span.service)!, ...deepest(span)] }));
  notes.push(
    requests.length >= MIN_REPLAY_REQUESTS
      ? "The replay follows each request down its deepest call; the calls it made alongside are left to the design's wiring."
      : "One trace shows the paths it took, not the traffic mix: wires seen once count the same as wires seen always.",
  );
  return finish("otel", lines, notes, serviceMs, (graph) => traceReplay(graph, requests));
}

/** Read a file's text as whichever format it is. */
export function importFile(text: string): ImportOutcome {
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    return { ok: false, message: "The file is not JSON. Import reads `terraform show -json` output or an OTLP JSON trace." };
  }
  const first = Array.isArray(parsed) ? parsed[0] : parsed;
  if (isObject(first) && ("resourceSpans" in first || "resource_spans" in first)) return importOtelTrace(parsed);
  if (isObject(parsed) && ("format_version" in parsed || "configuration" in parsed || "planned_values" in parsed || "values" in parsed)) return importTerraformPlan(parsed);
  return { ok: false, message: "Neither a Terraform plan nor an OTLP trace. Import reads `terraform show -json` output or an OTLP JSON trace." };
}

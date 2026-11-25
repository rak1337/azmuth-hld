/**
 * Replays a web server's request log on the design that is open. A log names when each request arrived
 * and which endpoint it asked for, but not which components served it, so each endpoint is matched to a
 * route by name: `/orders/42` goes to the route that ends at "orders db". Endpoints that name no route
 * follow the main flow, and the result says which ones did.
 *
 * Reads the Common and Combined Log Formats (Nginx, Apache), load-balancer logs with an ISO time and a
 * quoted request line, and JSON lines with a time field and a path or request field.
 */
import type { Graph } from "@azmuth-hld/contracts";

import { MIN_REPLAY_REQUESTS, replayPlaced, type PlacedRequest, type TraceReplay } from "./imports";
import { mainFlow, mixRoutes } from "./studies";

export interface LoggedRequest {
  /** Epoch milliseconds. */
  readonly atMs: number;
  /** The path asked for, without scheme, host, query or fragment. */
  readonly endpoint: string;
}

export interface ParsedLog {
  readonly requests: readonly LoggedRequest[];
  /** Non-blank lines that had no readable time or request. */
  readonly skipped: number;
}

const MONTHS: Readonly<Record<string, number>> = { jan: 0, feb: 1, mar: 2, apr: 3, may: 4, jun: 5, jul: 6, aug: 7, sep: 8, oct: 9, nov: 10, dec: 11 };
const CLF_TIME = /\[(\d{1,2})\/(\w{3})\/(\d{4}):(\d{2}):(\d{2}):(\d{2})(?:\.(\d+))?\s*([+-])(\d{2})(\d{2})\]/;
const ISO_TIME = /\d{4}-\d{2}-\d{2}[T ]\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:?\d{2})?/;
const REQUEST_LINE = /"([A-Z]+) (\S+)(?: HTTP\/[\d.]+)?"/;
const TIME_KEYS = ["time", "timestamp", "@timestamp", "ts", "time_local", "time_iso8601", "date", "start_time", "startTime"];
const PATH_KEYS = ["path", "uri", "request_uri", "url", "endpoint", "route", "target", "request"];

function clfTime(match: RegExpMatchArray): number | null {
  const month = MONTHS[match[2]!.toLowerCase()];
  if (month === undefined) return null;
  const fraction = match[7] ? Number(`0.${match[7]}`) * 1000 : 0;
  const offset = (Number(match[9]) * 60 + Number(match[10])) * (match[8] === "-" ? -1 : 1);
  return Date.UTC(Number(match[3]), month, Number(match[1]), Number(match[4]), Number(match[5]), Number(match[6])) + fraction - offset * 60_000;
}

function textTime(value: string): number | null {
  const clf = value.match(CLF_TIME);
  if (clf) return clfTime(clf);
  const iso = value.match(ISO_TIME);
  if (!iso) return null;
  const parsed = Date.parse(iso[0].replace(" ", "T"));
  return Number.isFinite(parsed) ? parsed : null;
}

/** Seconds, milliseconds, microseconds or nanoseconds since the epoch, told apart by size. */
function epochTime(value: number): number {
  if (value < 1e11) return value * 1000;
  if (value < 1e14) return value;
  if (value < 1e17) return value / 1000;
  return value / 1e6;
}

/** A path segment that is a record's id rather than part of the endpoint: a number, a UUID or a long hex or token. */
const ID_SEGMENT = /^(\d+|[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}|[0-9a-f]{12,}|[A-Za-z0-9_-]{20,})$/i;

/**
 * `GET /orders/42?x=1 HTTP/1.1` or `https://shop.test/orders/42#top` → `/orders/:id`. Ids collapse so a
 * log of one endpoint reads as one endpoint, not one per record it touched.
 */
export function endpointOf(raw: string): string | null {
  const request = raw.match(/^[A-Z]+ (\S+)/);
  let target = request ? request[1]! : raw.trim();
  target = target.replace(/^[a-z][a-z0-9+.-]*:\/\/[^/]*/i, "");
  target = target.split(/[?#]/)[0]!;
  if (target.length === 0 || /\s/.test(target)) return null;
  if (!target.startsWith("/")) target = `/${target}`;
  return target
    .split("/")
    .map((segment) => (ID_SEGMENT.test(segment) ? ":id" : segment))
    .join("/");
}

function jsonLine(line: string): LoggedRequest | null {
  let value: unknown;
  try {
    value = JSON.parse(line);
  } catch {
    return null;
  }
  if (typeof value !== "object" || value === null || Array.isArray(value)) return null;
  const record = value as Record<string, unknown>;
  let atMs: number | null = null;
  for (const key of TIME_KEYS) {
    const field = record[key];
    if (typeof field === "number" && Number.isFinite(field)) atMs = epochTime(field);
    else if (typeof field === "string") atMs = /^\d+(\.\d+)?$/.test(field) ? epochTime(Number(field)) : textTime(field) ?? (Number.isFinite(Date.parse(field)) ? Date.parse(field) : null);
    if (atMs !== null) break;
  }
  let endpoint: string | null = null;
  for (const key of PATH_KEYS) {
    const field = record[key];
    if (typeof field === "string" && (endpoint = endpointOf(field)) !== null) break;
  }
  return atMs !== null && endpoint !== null ? { atMs, endpoint } : null;
}

export function parseRequestLog(text: string): ParsedLog {
  const requests: LoggedRequest[] = [];
  let skipped = 0;
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim();
    if (line.length === 0 || line.startsWith("#")) continue;
    let request: LoggedRequest | null = null;
    if (line.startsWith("{")) request = jsonLine(line);
    else {
      const atMs = textTime(line);
      const target = line.match(REQUEST_LINE);
      const endpoint = target ? endpointOf(target[2]!) : null;
      if (atMs !== null && endpoint !== null) request = { atMs, endpoint };
    }
    if (request) requests.push(request);
    else skipped += 1;
  }
  return { requests, skipped };
}

/** Words that name what a component is rather than what it holds, so they say nothing about an endpoint. */
const GENERIC = new Set(["db", "database", "cache", "queue", "store", "storage", "service", "svc", "api", "server", "primary", "replica", "index", "cluster", "bucket", "postgres", "postgresql", "mysql", "redis", "memcached", "mongodb", "dynamodb", "kafka", "sqs", "elasticsearch", "opensearch", "s3", "the", "and"]);

const words = (text: string) =>
  text
    .replace(/:id\b/g, "")
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter((word) => word.length >= 2 && !/^\d+$/.test(word))
    .map((word) => (word.length > 3 && word.endsWith("s") ? word.slice(0, -1) : word));

export interface EndpointRoute {
  readonly endpoint: string;
  readonly requests: number;
  /** The end component of the route it matched, or null when it follows the main flow. */
  readonly routeEnd: string | null;
}

export interface LogReplay {
  readonly replay: TraceReplay | null;
  readonly endpoints: readonly EndpointRoute[];
  readonly notes: readonly string[];
}

/** Places a log's requests on the design's routes and turns them into a replay. */
export function logReplay(graph: Graph, log: ParsedLog, ingress: readonly string[] = []): LogReplay {
  const notes: string[] = [];
  if (log.skipped > 0) notes.push(`${String(log.skipped)} ${log.skipped === 1 ? "line had" : "lines had"} no readable time or request and ${log.skipped === 1 ? "was" : "were"} skipped.`);
  const { requests } = log;
  if (requests.length < MIN_REPLAY_REQUESTS) {
    notes.push(`${String(requests.length)} ${requests.length === 1 ? "request is" : "requests are"} too few to replay; a log needs ${String(MIN_REPLAY_REQUESTS)} or more.`);
    return { replay: null, endpoints: [], notes };
  }
  const main = mainFlow(graph, ingress);
  if (main === null || main.length < 2) {
    notes.push("The design has no flow from an entry to a component to replay the log on.");
    return { replay: null, endpoints: [], notes };
  }
  const label = (id: string) => graph.nodes.find((node) => node.id === id)?.label ?? id;
  const routes = mixRoutes(graph, ingress).map((route) => ({
    route,
    words: new Set(words(`${label(route.id)} ${route.id}`).filter((word) => !GENERIC.has(word))),
  }));

  const counts = new Map<string, number>();
  for (const request of requests) counts.set(request.endpoint, (counts.get(request.endpoint) ?? 0) + 1);
  const pathFor = new Map<string, readonly string[]>();
  const endpoints: EndpointRoute[] = [];
  for (const [endpoint, count] of counts) {
    const asked = new Set(words(endpoint));
    const scored = routes.map((entry) => ({ entry, score: [...entry.words].filter((word) => asked.has(word)).length }));
    const best = Math.max(0, ...scored.map((item) => item.score));
    const winners = scored.filter((item) => item.score === best && best > 0);
    // A tie names no one route, so it follows the main flow like an endpoint that names none.
    const route = winners.length === 1 ? winners[0]!.entry.route : null;
    pathFor.set(endpoint, route?.path ?? main);
    endpoints.push({ endpoint, requests: count, routeEnd: route?.id ?? null });
  }
  endpoints.sort((a, b) => b.requests - a.requests || a.endpoint.localeCompare(b.endpoint));

  const placed: PlacedRequest[] = requests.map((request) => ({ atMs: request.atMs, path: pathFor.get(request.endpoint)! }));
  const span = { firstMs: Math.min(...requests.map((request) => request.atMs)), lastMs: Math.max(...requests.map((request) => request.atMs)) };
  const unnamed = endpoints.filter((entry) => entry.routeEnd === null);
  if (unnamed.length > 0) {
    const sent = unnamed.reduce((sum, entry) => sum + entry.requests, 0);
    notes.push(`${String(sent)} ${sent === 1 ? "request" : "requests"} to ${String(unnamed.length)} ${unnamed.length === 1 ? "endpoint" : "endpoints"} naming no single route ${sent === 1 ? "follows" : "follow"} the main flow to ${label(main[main.length - 1]!)}.`);
  }
  const result = replayPlaced("log", placed, span, requests.length, "logged request");
  return { replay: result.replay, endpoints, notes: [...notes, ...result.notes] };
}

/**
 * The console notation: a system written as a few lines of text.
 *
 * ```text
 * users -> cdn -> api x3 -> primary db
 * api -> session cache, jobs queue
 * worker x4 -consumes-> jobs queue
 * worker -writes-> primary db
 * ```
 *
 * The grammar, one line at a time:
 *
 * - `a -> b -> c` wires each part to the next. A part is created the first time it is named, and the same
 *   name (ignoring case) is the same part everywhere.
 * - `a -> b, c` fans out: `a` is wired to both.
 * - `api x3` runs three copies (`replicas` for a service, `concurrency` for a worker).
 * - `orders (database)` chooses the kind. Without it the kind is guessed from the name, so `redis` is a
 *   cache and `orders db` a database. Anything unrecognised is a service.
 * - `a -writes-> b` names the relationship by its first word (`reads`, `writes`, `publishes`, ...).
 *   Without one, the first relationship the contract allows for the two kinds is used, the same rule the
 *   canvas applies to a drawn wire.
 * - `#` starts a comment.
 *
 * Parsing never throws. Every line that cannot be used is reported with its line number and a reason, and
 * the rest still becomes a graph, so a drawing stays on screen while someone is halfway through typing.
 * The graph is only a candidate: whoever runs it still sends it through the validator or the engine.
 */

import type { Edge, Graph, Node, NodeKind, Relationship } from "@azmuth-hld/contracts";

import { allowedRelationships } from "./matrix";
import { CONTRACT_LIMITS, INITIAL_REVISION, NODE_KIND_LABELS, PERMITTED_CONFIG_KEYS, RELATIONSHIP_LABELS, RELATIONSHIP_PREFERENCE, SCHEMA_VERSION } from "./model";

export const NOTATION_GRAPH_ID = "graph-napkin";

/** The longest start of `text` whose UTF-8 form fits `limit` bytes, never splitting a character. */
function cutToBytes(text: string, limit: number): string {
  let bytes = 0;
  let cut = "";
  for (const character of text) {
    bytes += new TextEncoder().encode(character).length;
    if (bytes > limit) break;
    cut += character;
  }
  return cut;
}

export interface NotationProblem {
  /** 1-based, as an editor shows it. */
  readonly line: number;
  readonly message: string;
}

export interface NotationResult {
  readonly graph: Graph;
  readonly problems: readonly NotationProblem[];
}

/**
 * Name words that suggest a kind, checked in order. The first match wins, so the more specific words come
 * first: "load balancer" before anything else that contains "balancer", "event stream" before "stream".
 */
const KIND_HINTS: readonly (readonly [NodeKind, RegExp])[] = [
  ["mobile_client", /\b(mobile|ios|android|phone|app users?)\b/],
  ["web_client", /\b(users?|browsers?|web client|clients?|visitors?|customers?)\b/],
  ["dns", /\b(dns|route ?53)\b/],
  ["waf", /\b(waf|firewall)\b/],
  ["cdn", /\b(cdn|cloudfront|fastly|akamai)\b/],
  ["api_gateway", /\b(gateway|apigw)\b/],
  ["load_balancer", /\b(lb|load ?balancer|balancer|alb|nlb|elb|haproxy)\b/],
  ["reverse_proxy", /\b(proxy|nginx|envoy|traefik)\b/],
  ["identity_provider", /\b(auth|identity|idp|oauth|sso|login|okta|cognito)\b/],
  ["cache", /\b(cache|redis|memcached?|valkey)\b/],
  ["event_stream", /\b(kafka|kinesis|event stream|stream|log)\b/],
  ["pub_sub_topic", /\b(topic|pub ?sub|sns)\b/],
  ["queue", /\b(queue|sqs|rabbit(mq)?|jobs?|tasks?)\b/],
  ["search_index", /\b(search|elastic(search)?|opensearch|solr|index)\b/],
  ["vector_store", /\b(vector|pinecone|weaviate|qdrant)\b/],
  ["data_warehouse", /\b(warehouse|snowflake|bigquery|redshift)\b/],
  ["time_series_store", /\b(time ?series|metrics|influx|prometheus)\b/],
  ["object_storage", /\b(s3|bucket|blob|object storage|storage|files?)\b/],
  ["database", /\b(db|database|postgres(ql)?|mysql|sql|mongo(db)?|dynamo(db)?|cassandra|primary|replica|orders|ledger)\b/],
  ["embedding_service", /\b(embeddings?)\b/],
  ["model_inference", /\b(llm|model|inference|gpu|gpt)\b/],
  ["training_job", /\b(training|trainer)\b/],
  ["serverless_function", /\b(lambda|function|serverless)\b/],
  ["worker", /\b(workers?|consumers?|cron|scheduler|encoder|transcoder)\b/],
  ["external_system", /\b(stripe|payments?|partner|third[- ]party|external|email|sms|twilio)\b/],
];

/** The kind a name suggests, or `service` when nothing in it is recognised. */
export function inferKind(name: string): NodeKind {
  const text = name.toLowerCase();
  return KIND_HINTS.find(([, pattern]) => pattern.test(text))?.[0] ?? "service";
}

/** A kind written in parentheses: its id, its label, or a word that suggests it. */
function kindFromWords(words: string): NodeKind | null {
  const text = words.trim().toLowerCase();
  const exact = (Object.keys(NODE_KIND_LABELS) as NodeKind[]).find(
    (kind) => kind === text.replace(/[\s-]+/g, "_") || NODE_KIND_LABELS[kind].toLowerCase() === text,
  );
  if (exact !== undefined) return exact;
  if (text === "service") return "service";
  const guessed = inferKind(text);
  return guessed === "service" ? null : guessed;
}

/** The relationship a verb names, by its first word: `writes` is `writes_to`. */
function relationshipFromVerb(verb: string): Relationship | null {
  const word = verb.trim().toLowerCase();
  return RELATIONSHIP_PREFERENCE.find((relationship) => relationship === word || RELATIONSHIP_LABELS[relationship].split(" ")[0] === word) ?? null;
}

/** The key that holds a part's copy count, when its kind has one. */
function scaleKey(kind: NodeKind): "replicas" | "concurrency" | null {
  const keys = PERMITTED_CONFIG_KEYS[kind];
  if (keys.includes("replicas")) return "replicas";
  if (keys.includes("concurrency")) return "concurrency";
  return null;
}

const ARROW = /\s+-(?:([a-z]+)-)?>\s+|^\s*-(?:([a-z]+)-)?>\s+|\s+-(?:([a-z]+)-)?>\s*$/i;
const PART = /^(.*?)(?:\s*\(([^()]*)\))?(?:\s+[x×](\d+))?$/i;
const article = (kind: NodeKind) => (/^[aeiou]/i.test(NODE_KIND_LABELS[kind]) ? "an" : "a");
const kindName = (kind: NodeKind) => `${article(kind)} ${NODE_KIND_LABELS[kind].toLowerCase()}`;

interface Part {
  readonly key: string;
  name: string;
  kind: NodeKind;
  /** Whether the kind was written down, so a later guess cannot override it. */
  explicit: boolean;
  scale: number | null;
}

interface Wire {
  readonly line: number;
  readonly from: string;
  readonly to: string;
  readonly verb: string | undefined;
}

function slug(name: string, taken: Set<string>): string {
  const base = name.toLowerCase().normalize("NFKD").replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 40) || "part";
  let id = base;
  for (let n = 2; taken.has(id); n += 1) id = `${base}-${String(n)}`;
  taken.add(id);
  return id;
}

/** Splits `a -> b -writes-> c` into its part groups and the verbs between them. */
function splitArrows(text: string): { readonly groups: readonly string[]; readonly verbs: readonly (string | undefined)[] } {
  const groups: string[] = [];
  const verbs: (string | undefined)[] = [];
  let rest = text;
  for (let match = ARROW.exec(rest); match !== null; match = ARROW.exec(rest)) {
    groups.push(rest.slice(0, match.index));
    verbs.push(match[1] ?? match[2] ?? match[3]);
    rest = rest.slice(match.index + match[0].length);
  }
  groups.push(rest);
  return { groups, verbs };
}

export function parseNotation(text: string): NotationResult {
  const problems: NotationProblem[] = [];
  const parts = new Map<string, Part>();
  const order: string[] = [];
  const wires: Wire[] = [];

  const mention = (spec: string, line: number): string | null => {
    const match = PART.exec(spec.trim());
    const name = (match?.[1] ?? "").trim().replace(/\s+/g, " ");
    if (match === null || name === "") {
      problems.push({ line, message: spec.trim() === "" ? "An arrow needs a part on both sides." : `“${spec.trim()}” isn't a part name.` });
      return null;
    }
    const key = name.toLowerCase();
    const written = match[2];
    let kind: NodeKind | null = null;
    if (written !== undefined) {
      kind = kindFromWords(written);
      if (kind === null) problems.push({ line, message: `“${written.trim()}” isn't a kind of part. Try (service), (database), (cache), (queue) or (worker).` });
    }
    let part = parts.get(key);
    if (part === undefined) {
      if (parts.size >= CONTRACT_LIMITS.max_nodes) {
        problems.push({ line, message: `A system can have at most ${String(CONTRACT_LIMITS.max_nodes)} parts.` });
        return null;
      }
      part = { key, name, kind: kind ?? inferKind(name), explicit: kind !== null, scale: null };
      parts.set(key, part);
      order.push(key);
    } else if (kind !== null && part.explicit && kind !== part.kind) {
      problems.push({ line, message: `${part.name} is already ${kindName(part.kind)}, so it can't also be ${kindName(kind)}.` });
    } else if (kind !== null) {
      part.kind = kind;
      part.explicit = true;
    }
    if (match[3] !== undefined) {
      const copies = Number(match[3]);
      if (copies < 1) problems.push({ line, message: `${name} needs at least one copy.` });
      else if (part.scale !== null && part.scale !== copies) problems.push({ line, message: `${part.name} already runs ×${String(part.scale)}.` });
      else part.scale = copies;
    }
    return key;
  };

  text.split(/\r?\n/).forEach((raw, index) => {
    const line = index + 1;
    const content = raw.replace(/#.*$/, "").trim();
    if (content === "") return;
    const { groups, verbs } = splitArrows(content);
    const keys = groups.map((group) => group.split(",").map((spec) => mention(spec, line)).filter((key): key is string => key !== null));
    for (let step = 0; step < verbs.length; step += 1) {
      for (const from of keys[step] ?? []) {
        for (const to of keys[step + 1] ?? []) wires.push({ line, from, to, verb: verbs[step] });
      }
    }
  });

  // Kinds and copy counts settle only once every line is read, so they are checked against the parts' final kinds.
  const taken = new Set<string>();
  const ids = new Map(order.map((key) => [key, slug(parts.get(key)?.name ?? key, taken)]));
  const nodes: Node[] = order.flatMap((key) => {
    const part = parts.get(key);
    const id = ids.get(key);
    if (part === undefined || id === undefined) return [];
    const configuration: Record<string, number> = {};
    if (part.scale !== null) {
      const configKey = scaleKey(part.kind);
      if (configKey === null) problems.push({ line: 0, message: `${part.name} is ${kindName(part.kind)}, which doesn't take a copy count, so ×${String(part.scale)} was left out.` });
      else configuration[configKey] = part.scale;
    }
    return [{ id, kind: part.kind, label: cutToBytes(part.name, CONTRACT_LIMITS.max_label_bytes), configuration } as Node];
  });

  const edges: Edge[] = [];
  const seen = new Set<string>();
  for (const wire of wires) {
    const from = parts.get(wire.from);
    const to = parts.get(wire.to);
    const source = ids.get(wire.from);
    const target = ids.get(wire.to);
    if (from === undefined || to === undefined || source === undefined || target === undefined) continue;
    if (source === target) {
      problems.push({ line: wire.line, message: `${from.name} can't be wired to itself.` });
      continue;
    }
    const allowed = allowedRelationships(from.kind, to.kind);
    let relationship: Relationship | null;
    if (wire.verb === undefined) {
      relationship = RELATIONSHIP_PREFERENCE.find((candidate) => allowed.includes(candidate)) ?? null;
      if (relationship === null) {
        problems.push({ line: wire.line, message: `${from.name} is ${kindName(from.kind)} and ${to.name} is ${kindName(to.kind)}; nothing connects those in that direction.` });
        continue;
      }
    } else {
      relationship = relationshipFromVerb(wire.verb);
      if (relationship === null) {
        problems.push({ line: wire.line, message: `“-${wire.verb}->” isn't a relationship. Try -calls->, -reads->, -writes->, -publishes-> or -consumes->.` });
        continue;
      }
      if (!allowed.includes(relationship)) {
        const options = allowed.map((option) => `-${RELATIONSHIP_LABELS[option].split(" ")[0] ?? option}->`);
        problems.push({
          line: wire.line,
          message: `${kindName(from.kind)} can't ${RELATIONSHIP_LABELS[relationship].replace(/^(\w+?)((?<=sh|x)es|s)\b/, "$1")} ${kindName(to.kind)}${options.length === 0 ? "." : `; it can use ${options.join(" or ")}.`}`.replace(/^a/, "A"),
        });
        continue;
      }
    }
    const identity = `${source}|${relationship}|${target}`;
    // Writing the same wire twice is a restatement, not a second wire.
    if (seen.has(identity)) continue;
    if (edges.length >= CONTRACT_LIMITS.max_edges) {
      problems.push({ line: wire.line, message: `A system can have at most ${String(CONTRACT_LIMITS.max_edges)} wires.` });
      break;
    }
    seen.add(identity);
    edges.push({ id: `edge-${source}-${relationship}-${target}`, source, target, relationship });
  }

  problems.sort((a, b) => a.line - b.line);
  return {
    graph: { schema_version: SCHEMA_VERSION, graph_id: NOTATION_GRAPH_ID, revision: INITIAL_REVISION, nodes, edges, provenance: {} },
    problems,
  };
}

/** A label as notation can carry it: the characters the grammar uses are dropped. */
function writable(label: string): string {
  return label.replace(/[,()#]/g, " ").replace(/\s-[a-z]*->\s/gi, " ").replace(/\s+[x×]\d+$/i, "").replace(/\s+/g, " ").trim();
}

/**
 * A graph written as notation, so any system can be read and edited as text.
 *
 * Kinds are written only where the name would not suggest them, and relationships only where they differ
 * from the one the notation would pick. Configuration other than the copy count has no notation and is not
 * written; {@link parseNotation} of the result gives the same parts, kinds, counts and wires.
 */
export function notationFor(graph: Graph): string {
  const names = new Map<string, string>();
  const used = new Set<string>();
  for (const node of graph.nodes) {
    let name = writable(node.label) || node.id;
    for (let n = 2; used.has(name.toLowerCase()); n += 1) name = `${writable(node.label) || node.id} ${String(n)}`;
    used.add(name.toLowerCase());
    names.set(node.id, name);
  }
  const mentioned = new Set<string>();
  const kinds = new Map(graph.nodes.map((node) => [node.id, node.kind]));
  const say = (id: string): string => {
    const name = names.get(id) ?? id;
    if (mentioned.has(id)) return name;
    mentioned.add(id);
    const node = graph.nodes.find((candidate) => candidate.id === id);
    if (node === undefined) return name;
    const kind = inferKind(name) === node.kind ? "" : ` (${NODE_KIND_LABELS[node.kind].toLowerCase()})`;
    const configuration = node.configuration as Record<string, unknown>;
    const key = scaleKey(node.kind);
    const copies = key === null ? undefined : configuration[key];
    return `${name}${kind}${typeof copies === "number" ? ` x${String(copies)}` : ""}`;
  };

  const lines: string[] = [];
  for (const node of graph.nodes) {
    const outgoing = graph.edges.filter((edge) => edge.source === node.id);
    const plain: string[] = [];
    for (const edge of outgoing) {
      const sourceKind = kinds.get(edge.source);
      const targetKind = kinds.get(edge.target);
      const chosen = sourceKind === undefined || targetKind === undefined ? undefined : RELATIONSHIP_PREFERENCE.find((candidate) => allowedRelationships(sourceKind, targetKind).includes(candidate));
      if (edge.relationship === chosen) plain.push(edge.target);
      else lines.push(`${say(edge.source)} -${RELATIONSHIP_LABELS[edge.relationship].split(" ")[0] ?? edge.relationship}-> ${say(edge.target)}`);
    }
    if (plain.length > 0) lines.push(`${say(node.id)} -> ${plain.map(say).join(", ")}`);
  }
  for (const node of graph.nodes) if (!mentioned.has(node.id)) lines.push(say(node.id));
  return lines.join("\n");
}

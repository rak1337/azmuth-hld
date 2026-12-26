import { describe, expect, it } from "vitest";

import { parseNotation } from "../graph/notation";
import { useRealEngine } from "../learn/testEngine";
import { defaultRunSettings } from "../sim/runInputs";
import { importFile, importOtelTrace, importTerraformPlan, MAX_REPLAY_ROUTES, traceReplay } from "./imports";
import { runStudy } from "./studies";

useRealEngine();

const ref = (...references: string[]) => ({ references });

/** The shape `terraform show -json plan.out` writes, trimmed to what the importer reads. */
const plan = {
  format_version: "1.2",
  planned_values: {
    root_module: {
      resources: [
        { address: "aws_ecs_service.api", values: { desired_count: 3 } },
      ],
    },
  },
  configuration: {
    root_module: {
      resources: [
        { address: "aws_lb.public", mode: "managed", type: "aws_lb", name: "public", expressions: { security_groups: ref("aws_security_group.web.id", "aws_security_group.web") } },
        { address: "aws_lb_target_group.api", mode: "managed", type: "aws_lb_target_group", name: "api", expressions: { vpc_id: ref("aws_vpc.main.id") } },
        { address: "aws_lb_listener.https", mode: "managed", type: "aws_lb_listener", name: "https", expressions: { load_balancer_arn: ref("aws_lb.public.arn", "aws_lb.public"), default_action: [{ target_group_arn: ref("aws_lb_target_group.api.arn") }] } },
        { address: "aws_ecs_task_definition.api", mode: "managed", type: "aws_ecs_task_definition", name: "api", expressions: { container_definitions: ref("aws_db_instance.orders.address", "aws_elasticache_cluster.sessions.cache_nodes", "aws_sqs_queue.jobs.url") } },
        { address: "aws_ecs_service.api", mode: "managed", type: "aws_ecs_service", name: "api", expressions: { task_definition: ref("aws_ecs_task_definition.api.arn"), load_balancer: [{ target_group_arn: ref("aws_lb_target_group.api.arn") }], network_configuration: [{ subnets: ref("aws_subnet.a.id") }] } },
        { address: "aws_db_instance.orders", mode: "managed", type: "aws_db_instance", name: "orders", expressions: { vpc_security_group_ids: ref("aws_security_group.db.id") } },
        { address: "aws_elasticache_cluster.sessions", mode: "managed", type: "aws_elasticache_cluster", name: "sessions", expressions: {} },
        { address: "aws_sqs_queue.jobs", mode: "managed", type: "aws_sqs_queue", name: "jobs", expressions: {} },
        { address: "aws_lambda_function.mailer", mode: "managed", type: "aws_lambda_function", name: "mailer", expressions: { role: ref("aws_iam_role.mailer.arn") } },
        { address: "aws_lambda_event_source_mapping.jobs", mode: "managed", type: "aws_lambda_event_source_mapping", name: "jobs", expressions: { event_source_arn: ref("aws_sqs_queue.jobs.arn"), function_name: ref("aws_lambda_function.mailer.arn") } },
        { address: "aws_iam_role.mailer", mode: "managed", type: "aws_iam_role", name: "mailer", expressions: {} },
        { address: "aws_security_group.web", mode: "managed", type: "aws_security_group", name: "web", expressions: {} },
        { address: "aws_security_group.db", mode: "managed", type: "aws_security_group", name: "db", expressions: {} },
        { address: "aws_vpc.main", mode: "managed", type: "aws_vpc", name: "main", expressions: {} },
        { address: "aws_subnet.a", mode: "managed", type: "aws_subnet", name: "a", expressions: { vpc_id: ref("aws_vpc.main.id") } },
      ],
    },
  },
};

const attr = (key: string, value: string) => ({ key, value: { stringValue: value } });
const EPOCH = 1700000000000000000n;
const span = (spanId: string, parentSpanId: string, kind: number, ms: number, attributes: ReturnType<typeof attr>[] = [], atMs = 0) => ({
  traceId: "t1",
  spanId,
  parentSpanId,
  kind,
  startTimeUnixNano: String(EPOCH + BigInt(atMs * 1e6)),
  endTimeUnixNano: String(EPOCH + BigInt((atMs + ms) * 1e6)),
  attributes,
});
const resource = (service: string, instance: string, spans: ReturnType<typeof span>[]) => ({
  resource: { attributes: [attr("service.name", service), attr("service.instance.id", instance)] },
  scopeSpans: [{ spans }],
});

/** OTLP JSON: a checkout request through a gateway, an api, its database, and a queue a worker drains. */
const trace = {
  resourceSpans: [
    resource("gateway", "gw-1", [span("a", "", 2, 40), span("b", "a", 3, 35)]),
    resource("checkout-api", "api-1", [span("c", "b", 2, 30), span("d", "c", 3, 8, [attr("db.system", "postgresql"), attr("db.name", "orders")]), span("e", "c", 4, 2, [attr("messaging.system", "rabbitmq"), attr("messaging.destination.name", "emails")])]),
    resource("checkout-api", "api-2", [span("f", "", 2, 20)]),
    resource("mailer", "m-1", [span("g", "", 5, 50, [attr("messaging.system", "rabbitmq"), attr("messaging.destination.name", "emails")])]),
  ],
};

describe("importing a Terraform plan", () => {
  it("turns modelled resources into parts and wires them through listeners, target groups and task definitions", () => {
    const outcome = importTerraformPlan(plan);
    if (!outcome.ok) throw new Error(outcome.message);
    const { graph, problems, notes, notation } = outcome.result;
    expect(problems).toEqual([]);
    const kinds = Object.fromEntries(graph.nodes.map((node) => [node.id, node.kind]));
    expect(kinds).toMatchObject({ public: "application_load_balancer", api: "service", orders: "database", sessions: "cache", jobs: "queue", mailer: "serverless_function", users: "web_client" });
    // IAM, security groups, the VPC and subnets are glue, not parts.
    expect(graph.nodes).toHaveLength(7);
    expect(graph.nodes.find((node) => node.id === "api")?.configuration?.replicas).toBe(3);
    const wires = new Set(graph.edges.map((edge) => `${edge.source}>${edge.target}`));
    expect(wires.has("users>public")).toBe(true);
    expect(wires.has("public>api")).toBe(true);
    expect(wires.has("api>orders")).toBe(true);
    expect(wires.has("api>sessions")).toBe(true);
    expect(notation).toMatch(/mailer \(serverless_function\) -consumes-> jobs|mailer -consumes-> jobs/);
    // Nothing is wired through the shared VPC or security groups.
    expect(wires.has("public>orders")).toBe(false);
    expect(notes.join(" ")).toMatch(/aws_security_group ×2/);
  });

  it("refuses JSON that is not Terraform", () => {
    expect(importTerraformPlan({ hello: "world" }).ok).toBe(false);
  });
});

describe("importing an OpenTelemetry trace", () => {
  it("builds services from resources, wires parent links, and names the stores client spans reach", () => {
    const outcome = importOtelTrace(trace);
    if (!outcome.ok) throw new Error(outcome.message);
    const { graph, problems, notes } = outcome.result;
    expect(problems).toEqual([]);
    const kinds = Object.fromEntries(graph.nodes.map((node) => [node.id, node.kind]));
    expect(kinds).toMatchObject({ gateway: "service", "checkout-api": "service", mailer: "service", "orders-postgresql": "database", "emails-rabbitmq": "queue", users: "web_client" });
    expect(graph.nodes.find((node) => node.id === "checkout-api")?.configuration?.replicas).toBe(2);
    const wires = new Set(graph.edges.map((edge) => `${edge.source}>${edge.target}`));
    expect(wires.has("users>gateway")).toBe(true);
    expect(wires.has("gateway>checkout-api")).toBe(true);
    expect(wires.has("checkout-api>orders-postgresql")).toBe(true);
    expect(wires.has("checkout-api>emails-rabbitmq")).toBe(true);
    expect(wires.has("mailer>emails-rabbitmq")).toBe(true);
    expect(graph.edges.find((edge) => edge.source === "mailer")?.relationship).toBe("consumes_from");
    // The gateway held 40 ms, 35 of them waiting on its client call: 5 ms of its own.
    expect(notes.some((note) => note.startsWith("gateway: median self time 5.0 ms"))).toBe(true);
    // Self times: gateway 5; checkout-api 22 (its 8 ms and 2 ms calls overlap, covering 8) and 20; mailer 50.
    // The median of [5, 20, 22, 50] is 21.
    expect(outcome.result.serviceMs).toEqual({ service: 21, database: 8, queue: 2 });
  });

  it("detects the format from the file text", () => {
    expect(importFile(JSON.stringify(trace))).toMatchObject({ ok: true, result: { format: "otel" } });
    expect(importFile(JSON.stringify(plan))).toMatchObject({ ok: true, result: { format: "terraform" } });
    expect(importFile("not json").ok).toBe(false);
    expect(importFile("{}").ok).toBe(false);
    const terraform = importFile(JSON.stringify(plan));
    expect(terraform.ok && terraform.result.serviceMs).toEqual({});
  });
});

/**
 * A trace export with many requests: 30 checkouts that reach the database, in a burst in the first second
 * then a trickle to the end of the third, and 10 searches spread evenly over the same three seconds.
 */
function busyTrace() {
  const gateway: ReturnType<typeof span>[] = [];
  const api: ReturnType<typeof span>[] = [];
  const search: ReturnType<typeof span>[] = [];
  const at = (index: number) => (index < 24 ? index * 40 : 1000 + (index - 24) * 330);
  for (let index = 0; index < 30; index++) {
    gateway.push(span(`g${index}`, "", 2, 30, [], at(index)), span(`gc${index}`, `g${index}`, 3, 25, [], at(index)));
    api.push(span(`a${index}`, `gc${index}`, 2, 20, [], at(index)), span(`ad${index}`, `a${index}`, 3, 8, [attr("db.system", "postgresql"), attr("db.name", "orders")], at(index)));
  }
  for (let index = 0; index < 10; index++) {
    gateway.push(span(`s${index}`, "", 2, 20, [], index * 300), span(`sc${index}`, `s${index}`, 3, 15, [], index * 300));
    search.push(span(`q${index}`, `sc${index}`, 2, 10, [attr("db.system", "elasticsearch"), attr("db.name", "products")], index * 300));
  }
  return { resourceSpans: [resource("gateway", "gw-1", gateway), resource("checkout-api", "api-1", api), resource("search", "s-1", search)] };
}

/** Arrivals the engine makes for a workload: ceil(length / interval) per window, none in a quiet one. */
const sends = (workload: { traffic_windows?: { start_ms: number; end_ms: number; arrival_interval_ms: number }[] }, from = 0, to = Infinity) =>
  (workload.traffic_windows ?? [])
    .filter((window) => window.arrival_interval_ms > 0 && window.start_ms >= from && window.start_ms < to)
    .reduce((sum, window) => sum + Math.ceil((window.end_ms - window.start_ms) / window.arrival_interval_ms), 0);

describe("replaying a trace's arrivals", () => {
  it("sends each route's requests at the times the trace recorded them", () => {
    const outcome = importOtelTrace(busyTrace());
    if (!outcome.ok) throw new Error(outcome.message);
    const { replay, notes } = outcome.result;
    if (!replay) throw new Error("no replay");
    expect(replay.traced).toBe(40);
    expect(replay.durationMs).toBe(2701);
    const byId = Object.fromEntries(replay.workloads.map((workload) => [workload.id, workload]));
    expect(byId["trace-orders-postgresql"]?.path).toEqual(["users", "gateway", "checkout-api", "orders-postgresql"]);
    expect(byId["trace-search"]?.path).toEqual(["users", "gateway", "search"]);
    for (const workload of replay.workloads) {
      expect(workload.duration_ms).toBe(replay.durationMs);
      const windows = workload.traffic_windows!;
      expect(windows.length).toBeLessThanOrEqual(32);
      // The windows tile the run, so no stretch between them adds an arrival the trace did not have.
      expect(windows[0]!.start_ms).toBe(0);
      expect(windows[windows.length - 1]!.end_ms).toBe(replay.durationMs);
      windows.slice(1).forEach((window, index) => expect(window.start_ms).toBe(windows[index]!.end_ms));
      // A window that sends is one slot long, so no request moves by more than the stated resolution.
      for (const window of windows.filter((candidate) => candidate.arrival_interval_ms > 0)) expect(window.end_ms - window.start_ms).toBeLessThanOrEqual(replay.windowMs);
    }
    expect(sends(byId["trace-orders-postgresql"]!)).toBe(30);
    expect(sends(byId["trace-search"]!)).toBe(10);
    expect(replay.replayed).toBe(40);
    // The burst stays a burst: most checkouts arrive in the first second.
    expect(sends(byId["trace-orders-postgresql"]!, 0, 1000)).toBeGreaterThanOrEqual(22);
    expect(notes.some((note) => note.startsWith("Run set to replay 40 user requests on 2 routes"))).toBe(true);
  });

  it("is a run the engine accepts, and makes the arrivals the trace recorded", async () => {
    const outcome = importOtelTrace(busyTrace());
    if (!outcome.ok || !outcome.result.replay) throw new Error("no replay");
    const { graph, replay } = outcome.result;
    const run = await runStudy(graph, { ...defaultRunSettings(), workloads: replay.workloads, durationMs: replay.durationMs });
    if (!run.ok) throw new Error(run.message);
    const arrivals = Object.fromEntries((run.report.workloads ?? []).map((workload) => [workload.id, workload.ingress_arrivals]));
    expect(arrivals).toEqual({ "trace-orders-postgresql": 30, "trace-search": 10 });
  });

  it("keeps a single trace to its paths, and leaves the run's load alone", () => {
    const outcome = importOtelTrace(trace);
    if (!outcome.ok) throw new Error(outcome.message);
    expect(outcome.result.replay).toBeUndefined();
    expect(outcome.result.notes.some((note) => note.includes("too few to replay"))).toBe(true);
  });

  it("caps the routes it keeps and says how many requests it left out", () => {
    const services = Array.from({ length: MAX_REPLAY_ROUTES + 2 }, (_, index) => `store-${String(index)}`);
    const gateway: ReturnType<typeof span>[] = [];
    services.forEach((name, index) => {
      // Route i is taken 12 - i times, so the last two are the rarest.
      for (let n = 0; n < 12 - index; n++) {
        const id = `${String(index)}-${String(n)}`;
        gateway.push(span(`r${id}`, "", 2, 10, [], n * 50 + index), span(`c${id}`, `r${id}`, 3, 5, [attr("db.system", "postgresql"), attr("db.name", name)], n * 50 + index));
      }
    });
    const outcome = importOtelTrace({ resourceSpans: [resource("gateway", "gw-1", gateway)] });
    if (!outcome.ok) throw new Error(outcome.message);
    expect(outcome.result.replay?.workloads).toHaveLength(MAX_REPLAY_ROUTES);
    expect(outcome.result.notes).toContain(`Replay keeps the ${String(MAX_REPLAY_ROUTES)} busiest routes; 7 requests on rarer routes were left out.`);
  });
});

it("replays a trace of 200,000 requests instead of overflowing the stack", () => {
  const { graph } = parseNotation("users -> api -> orders db");
  const requests = Array.from({ length: 200_000 }, (_, i) => ({ atMs: i, route: ["users", "api", "orders db"] }));
  expect(traceReplay(graph, requests).replay?.durationMs).toBe(60_000);
});

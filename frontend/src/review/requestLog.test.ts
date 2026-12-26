import { describe, expect, it } from "vitest";

import { parseNotation } from "../graph/notation";
import { useRealEngine } from "../learn/testEngine";
import { defaultRunSettings } from "../sim/runInputs";
import { endpointOf, logReplay, parseRequestLog } from "./requestLog";
import { runStudy, scheduledArrivals } from "./studies";

useRealEngine();

function graph(notation: string) {
  const parsed = parseNotation(notation);
  expect(parsed.problems).toEqual([]);
  return parsed.graph;
}

const shop = () => graph("users -> gateway -> api\napi -> orders db\napi -> search\napi -> product cache");

/** Combined Log Format, one line per request, `ms` after 10:00:00 UTC. */
const nginx = (ms: number, target: string) => {
  const seconds = Math.floor(ms / 1000);
  return `10.0.0.1 - - [19/Nov/2026:10:00:${String(seconds).padStart(2, "0")}.${String(ms % 1000).padStart(3, "0")} +0000] "GET ${target} HTTP/1.1" 200 512 "-" "curl/8"`;
};

describe("reading a request log", () => {
  it("reads nginx, load-balancer and JSON lines, and skips what it cannot read", () => {
    const text = [
      nginx(0, "/orders/42?expand=items"),
      '10.0.0.2 - - [19/Nov/2026:11:00:01 +0100] "POST /search HTTP/1.1" 200 10',
      'https 2026-11-19T10:00:02.500000Z app/shop/1 10.0.0.3:5000 - 0.001 0.002 0.000 200 200 34 366 "GET https://shop.test:443/products/7 HTTP/1.1" "curl/8"',
      '{"time":"2026-11-19T10:00:03Z","path":"/orders"}',
      '{"ts":1795600804.25,"request":"GET /search?q=x HTTP/1.1"}',
      "",
      "# a comment",
      "not a request",
    ].join("\n");
    const log = parseRequestLog(text);
    expect(log.skipped).toBe(1);
    const base = Date.UTC(2026, 10, 19, 10, 0, 0);
    expect(log.requests.map((request) => [request.atMs - base, request.endpoint])).toEqual([
      [0, "/orders/:id"],
      [1_000, "/search"],
      [2_500, "/products/:id"],
      [3_000, "/orders"],
      [1795600804250 - base, "/search"],
    ]);
    expect(endpointOf("GET https://a.test/x/y#z HTTP/2")).toBe("/x/y");
    expect(endpointOf("/users/3f2b8c1e-9a0d-4e5f-8b7a-1c2d3e4f5a6b/carts/00ff00ff00ff")).toBe("/users/:id/carts/:id");
    expect(endpointOf("/v2/search")).toBe("/v2/search");
  });
});

describe("replaying a request log on the design", () => {
  it("sends each endpoint down the route it names and the rest down the main flow", () => {
    const lines: string[] = [];
    for (let i = 0; i < 20; i += 1) lines.push(nginx(i * 50, `/orders/${String(i)}`));
    for (let i = 0; i < 6; i += 1) lines.push(nginx(1_000 + i * 200, "/search?q=shoes"));
    for (let i = 0; i < 3; i += 1) lines.push(nginx(2_000 + i * 100, "/products/9"));
    lines.push(nginx(2_900, "/health"));
    const result = logReplay(shop(), parseRequestLog(lines.join("\n")));
    expect(result.endpoints.map((entry) => [entry.endpoint, entry.requests, entry.routeEnd])).toEqual([
      ["/orders/:id", 20, "orders-db"],
      ["/search", 6, "search"],
      ["/products/:id", 3, "product-cache"],
      ["/health", 1, null],
    ]);
    const replay = result.replay!;
    expect(replay.traced).toBe(30);
    expect(replay.durationMs).toBe(2_901);
    const byId = Object.fromEntries(replay.workloads.map((workload) => [workload.id, workload]));
    expect(byId["log-orders-db"]!.path).toEqual(["users", "gateway", "api", "orders-db"]);
    expect(byId["log-search"]!.path).toEqual(["users", "gateway", "api", "search"]);
    // /health names no route, so it joins the main flow, which ends at the first place a request can end.
    expect(result.notes.some((note) => note.includes("1 request to 1 endpoint naming no single route follows the main flow"))).toBe(true);
    const sent = replay.workloads.reduce((sum, workload) => sum + scheduledArrivals(workload), 0);
    expect(sent).toBe(replay.replayed);
  });

  it("will not replay a handful of requests", () => {
    const result = logReplay(shop(), parseRequestLog([nginx(0, "/orders"), nginx(10, "/orders")].join("\n")));
    expect(result.replay).toBeNull();
    expect(result.notes.join(" ")).toContain("too few to replay");
  });

  it("runs on the real engine with the arrivals it promised", async () => {
    const lines = Array.from({ length: 24 }, (_, i) => nginx(i * 40, i % 3 === 0 ? "/search" : "/orders"));
    const { replay } = logReplay(shop(), parseRequestLog(lines.join("\n")));
    const settings = { ...defaultRunSettings(), workloads: replay!.workloads, durationMs: replay!.durationMs };
    const run = await runStudy(shop(), settings);
    if (!run.ok) throw new Error(run.message);
    const arrivals = (run.report.workloads ?? []).reduce((sum, workload) => sum + workload.ingress_arrivals, 0);
    expect(arrivals).toBe(replay!.replayed);
  });
});

it("replays a log of 200,000 requests instead of overflowing the stack", () => {
  const requests = Array.from({ length: 200_000 }, (_, i) => ({ atMs: i, endpoint: "/orders" }));
  const { replay } = logReplay(shop(), { requests, skipped: 0 });
  expect(replay?.durationMs).toBe(60_000);
});

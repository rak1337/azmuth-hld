import { expect, test } from "@playwright/test";

const EPOCH = 1700000000000000000n;
const attr = (key: string, value: string) => ({ key, value: { stringValue: value } });
const span = (spanId: string, parentSpanId: string, kind: number, atMs: number, attributes: ReturnType<typeof attr>[] = []) => ({
  traceId: "t1",
  spanId,
  parentSpanId,
  kind,
  startTimeUnixNano: String(EPOCH + BigInt(atMs * 1e6)),
  endTimeUnixNano: String(EPOCH + BigInt((atMs + 10) * 1e6)),
  attributes,
});

/** Two requests, too few to replay: the import only draws users → gateway → checkout-api → orders, and gateway → search. */
function designTrace(): string {
  return JSON.stringify({
    resourceSpans: [
      { resource: { attributes: [attr("service.name", "gateway")] }, scopeSpans: [{ spans: [span("g1", "", 2, 0), span("gc1", "g1", 3, 0), span("g2", "", 2, 50), span("gc2", "g2", 3, 50)] }] },
      { resource: { attributes: [attr("service.name", "checkout-api")] }, scopeSpans: [{ spans: [span("a1", "gc1", 2, 0), span("ad1", "a1", 3, 0, [attr("db.system", "postgresql"), attr("db.name", "orders")])] }] },
      { resource: { attributes: [attr("service.name", "search")] }, scopeSpans: [{ spans: [span("s1", "gc2", 2, 50)] }] },
    ],
  });
}

/** An Nginx access log: 18 order lookups, 6 searches and a health check over about 1.5 s. */
function accessLog(): string {
  const line = (ms: number, target: string) =>
    `10.0.0.1 - - [19/Nov/2026:10:00:0${String(Math.floor(ms / 1000))}.${String(ms % 1000).padStart(3, "0")} +0000] "GET ${target} HTTP/1.1" 200 512 "-" "curl/8"`;
  return [
    ...Array.from({ length: 18 }, (_, i) => line(i * 40, `/orders/${String(i)}?expand=items`)),
    ...Array.from({ length: 6 }, (_, i) => line(800 + i * 100, "/search?q=shoes")),
    line(1_500, "/healthz"),
  ].join("\n");
}

test("a request log replays on the open design, each endpoint down the route it names", async ({ page }) => {
  await page.goto("/");
  await page.getByTestId("import-file").setInputFiles({ name: "shop.json", mimeType: "application/json", buffer: Buffer.from(designTrace()) });
  await expect(page.locator(".graph-node")).toHaveCount(5);

  await page.getByRole("button", { name: "Simulate", exact: true }).click();
  await page.getByTestId("open-review").click();
  await page.getByTestId("review-tab-traffic").click();
  await expect(page.getByTestId("run-traffic")).toHaveCount(0);

  await page.getByTestId("log-file").setInputFiles({ name: "access.log", mimeType: "text/plain", buffer: Buffer.from(accessLog()) });
  const result = page.getByTestId("log-result");
  await expect(result).toContainText("Run set to replay 25 logged requests on 2 routes");
  await expect(result).toContainText("naming no single route follows the main flow");
  await expect(page.getByTestId("log-endpoint").filter({ hasText: "/search" })).toContainText("6search");
  await expect(page.getByTestId("log-endpoint").filter({ hasText: "/orders/:id" })).toContainText("18orders postgresql");
  await expect(page.getByTestId("log-endpoint")).toHaveCount(3);

  // The run now carries the log's routes, and the run view shows them.
  await expect(page.getByTestId("run-traffic")).toContainText("arrivals over 1.50 s");
  await expect(page.getByTestId("run-workload-log-search")).toContainText("users → gateway → search");
  await expect(page.getByTestId("run-workload-log-orders-postgresql")).toContainText("users → gateway → checkout-api → orders postgresql");
});

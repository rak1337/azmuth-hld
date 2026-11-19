import { expect, test } from "@playwright/test";

const EPOCH = 1700000000000000000n;
const attr = (key: string, value: string) => ({ key, value: { stringValue: value } });
const span = (spanId: string, parentSpanId: string, kind: number, atMs: number, ms: number, attributes: ReturnType<typeof attr>[] = []) => ({
  traceId: "t1",
  spanId,
  parentSpanId,
  kind,
  startTimeUnixNano: String(EPOCH + BigInt(atMs * 1e6)),
  endTimeUnixNano: String(EPOCH + BigInt((atMs + ms) * 1e6)),
  attributes,
});

/** 20 checkouts through a gateway to the orders database, a burst in the first half second then a pause. */
function traceFile(): string {
  const gateway = [];
  const api = [];
  for (let index = 0; index < 20; index++) {
    const at = index < 15 ? index * 30 : 1500 + index * 10;
    gateway.push(span(`g${index}`, "", 2, at, 30), span(`gc${index}`, `g${index}`, 3, at, 25));
    api.push(span(`a${index}`, `gc${index}`, 2, at, 20), span(`ad${index}`, `a${index}`, 3, at, 8, [attr("db.system", "postgresql"), attr("db.name", "orders")]));
  }
  return JSON.stringify({
    resourceSpans: [
      { resource: { attributes: [attr("service.name", "gateway")] }, scopeSpans: [{ spans: gateway }] },
      { resource: { attributes: [attr("service.name", "checkout-api")] }, scopeSpans: [{ spans: api }] },
    ],
  });
}

/** Importing a trace export replays its requests: the run carries one workload per route, timed by windows. */
test("an imported trace replays its arrivals in the run", async ({ page }) => {
  await page.goto("/");
  await page.getByTestId("import-file").setInputFiles({ name: "checkout-trace.json", mimeType: "application/json", buffer: Buffer.from(traceFile()) });
  await expect(page.locator(".graph-node")).toHaveCount(4);
  await expect(page.getByText(/Run set to replay 20 user requests on 1 route/)).toBeVisible();

  await page.getByRole("button", { name: "Simulate", exact: true }).click();
  const sent = page.waitForRequest((request) => request.method() === "POST" && /\/simulat/.test(request.url()));
  await page.getByTestId("run-simulation").click();
  const body = JSON.parse((await sent).postData() ?? "{}") as { run?: { workloads?: { id: string; path: string[]; duration_ms: number; traffic_windows?: unknown[] }[] } };
  const workloads = body.run?.workloads ?? [];
  expect(workloads.map((workload) => workload.id)).toEqual(["trace-orders-postgresql"]);
  expect(workloads[0]!.path).toEqual(["users", "gateway", "checkout-api", "orders-postgresql"]);
  expect(workloads[0]!.traffic_windows!.length).toBeGreaterThan(1);
  await expect(page.getByTestId("run-simulation")).toHaveText(/Run simulation/, { timeout: 30_000 });

  // The review shows what the run sends, and can put the steady load back.
  await page.getByTestId("open-review").click();
  await page.getByTestId("review-tab-traffic").click();
  const traffic = page.getByTestId("run-traffic");
  await expect(traffic).toContainText("20 arrivals over");
  await expect(page.getByTestId("run-workload-trace-orders-postgresql")).toContainText("users → gateway → checkout-api → orders postgresql");
  await expect(traffic.locator("svg rect")).toHaveCount(32);
  await page.getByTestId("run-traffic-clear").click();
  await expect(traffic).toHaveCount(0);
});

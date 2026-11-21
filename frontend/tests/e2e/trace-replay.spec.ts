import { expect, test } from "@playwright/test";

import { loadWebServiceExample } from "./helpers/templates";
import { traceFile } from "./helpers/traces";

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

/** Undo across an import puts back the run settings the design had, not only the design. */
test("undoing an imported trace also undoes its replay", async ({ page }) => {
  await page.goto("/");
  await loadWebServiceExample(page);
  await expect(page.locator(".graph-node")).toHaveCount(8);
  await page.getByTestId("import-file").setInputFiles({ name: "checkout-trace.json", mimeType: "application/json", buffer: Buffer.from(traceFile()) });
  await expect(page.locator(".graph-node")).toHaveCount(4);
  await page.getByRole("button", { name: "Undo", exact: true }).first().click();
  await expect(page.locator(".graph-node")).toHaveCount(8);

  await page.getByRole("button", { name: "Simulate", exact: true }).click();
  const sent = page.waitForRequest((request) => request.method() === "POST" && /\/simulat/.test(request.url()));
  await page.getByTestId("run-simulation").click();
  const body = JSON.parse((await sent).postData() ?? "{}") as { run?: { workloads?: { id: string }[] } };
  expect((body.run?.workloads ?? []).map((workload) => workload.id)).not.toContain("trace-orders-postgresql");
});

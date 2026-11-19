import { loadWebServiceExample } from "./helpers/templates";
import { expect, test } from "@playwright/test";

test("user sessions run step by step, and a cold start holds later steps back", async ({ page }) => {
  await page.goto("/");
  await loadWebServiceExample(page);
  await page.getByRole("button", { name: "Simulate", exact: true }).click();
  await page.getByTestId("open-review").click();
  await page.getByTestId("review-tab-traffic").click();

  const sessions = page.getByTestId("user-sessions");
  await expect(page.getByTestId("session-step")).toHaveCount(2);
  await expect(page.getByTestId("sessions-load")).toContainText("1.50 requests a session");

  await page.getByTestId("sessions-cold").check();
  await expect(sessions).toContainText("from 5.0 s");
  await expect(sessions).toContainText("the later step also sends one request at 0 s");

  await page.getByTestId("sessions-run").click();
  // 20 sessions a second for 10 s; half go on after 5 s: 50 in the last 5 s, plus the engine's request at 0 s.
  await expect(page.getByTestId("session-step").nth(0)).toContainText("200/200", { timeout: 30_000 });
  await expect(page.getByTestId("session-step").nth(1)).toContainText("/51");
  await expect(page.getByTestId("sessions-overall")).toBeVisible();

  await page.getByTestId("sessions-add").click();
  await expect(page.getByTestId("session-step")).toHaveCount(3);
  await page.getByTestId("session-remove-3").click();
  await expect(page.getByTestId("session-step")).toHaveCount(2);

  await page.getByTestId("sessions-apply").click();
  const traffic = page.getByTestId("run-traffic");
  await expect(traffic).toContainText("these 2 workloads");
  await expect(traffic).toContainText("251 arrivals over 10.0 s");
});

import { loadWebServiceExample } from "./helpers/templates";
import { expect, test } from "@playwright/test";

test("the benchmark fixtures agree with queueing theory", async ({ page }) => {
  await page.goto("/");
  await loadWebServiceExample(page);
  await page.getByRole("button", { name: "Simulate", exact: true }).click();
  await page.getByTestId("open-review").click();
  await page.getByTestId("review-tab-assumptions").click();

  await page.getByTestId("benchmarks-run").click();
  await expect(page.getByTestId("benchmarks-verdict")).toHaveAttribute("data-pass", "true", { timeout: 60_000 });
  // Three fixtures, four measures each, every one within tolerance.
  await expect(page.getByTestId("benchmark-row")).toHaveCount(12);
  await expect(page.locator('[data-testid="benchmark-row"][data-agrees="false"]')).toHaveCount(0);
  const table = page.getByTestId("benchmarks-table");
  await expect(table).toContainText("Even arrivals, half busy (D/D/1)");
  await expect(table).toContainText("10.0 ms");
});

import { expect, test } from "@playwright/test";

import { loadWebServiceExample } from "./helpers/templates";

/**
 * The Design review's endpoint mix: the routes from the entry are listed with even shares, a split that
 * does not add up to 100% cannot run, a run reads each route on its own, and the split used for the run
 * is still there when the review is opened again.
 */
test("the endpoint mix splits the load across routes and keeps the split", async ({ page }) => {
  await page.goto("/");
  await loadWebServiceExample(page);
  await expect(page.locator(".graph-node")).toHaveCount(8);

  await page.getByRole("button", { name: "Simulate", exact: true }).click();
  await page.getByTestId("open-review").click();
  await page.getByTestId("review-tab-traffic").click();
  const mix = page.getByTestId("endpoint-mix");
  await mix.scrollIntoViewIfNeeded();
  const shares = mix.locator("input[type=number]");
  const routes = await shares.count();
  expect(routes).toBeGreaterThanOrEqual(2);
  await expect(page.getByTestId("mix-total")).toHaveText("Shares add up to 100%.");

  // A split that does not add up cannot run; splitting evenly puts it right.
  await shares.nth(0).fill("90");
  await expect(page.getByTestId("mix-total")).toHaveAttribute("role", "alert");
  await expect(page.getByTestId("mix-run")).toBeDisabled();
  await page.getByTestId("mix-even").click();
  await expect(page.getByTestId("mix-total")).toHaveText("Shares add up to 100%.");

  // Put everything but one point on the first route.
  await shares.nth(0).fill("99");
  for (let index = 1; index < routes; index++) await shares.nth(index).fill(index === 1 ? "1" : "0");
  await expect(page.getByTestId("mix-total")).toHaveText("Shares add up to 100%.");
  await page.getByTestId("mix-run").click();
  await expect(page.getByTestId("mix-overall")).toBeVisible({ timeout: 30_000 });

  const finished = async (index: number) => {
    const text = await mix.locator("tbody tr").nth(index).locator("td").nth(1).innerText();
    return Number(text.split("/")[1]!.replace(/\D/g, ""));
  };
  expect(await finished(0)).toBeGreaterThan(10 * (await finished(1)));
  if (routes > 2) await expect(mix.locator("tbody tr").nth(2)).toContainText("No share");

  // The split used for the run comes back with the review.
  const chosen = await shares.evaluateAll((inputs) => inputs.map((input) => (input as HTMLInputElement).value));
  await page.getByTestId("mix-apply").click();
  await page.getByTestId("review-tab-targets").click();
  await page.getByTestId("review-tab-traffic").click();
  await expect(page.getByTestId("endpoint-mix").locator("input[type=number]").nth(0)).toHaveValue(chosen[0]!);
  expect(await page.getByTestId("endpoint-mix").locator("input[type=number]").evaluateAll((inputs) => inputs.map((input) => (input as HTMLInputElement).value))).toEqual(chosen);
});

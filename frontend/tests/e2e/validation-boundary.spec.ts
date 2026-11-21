import { loadWebServiceExample } from "./helpers/templates";
import { openWorkbenchCommands } from "./helpers/commands";
import { expect, test } from "@playwright/test";

/**
 * The validation boundary, from the browser.
 *
 * A structural check in the browser cannot express the contract's referential rules, so the surface asks
 * the Rust validator and treats its three answers as three different things: valid, invalid, and
 * unknown. Unknown is never acceptance.
 */

test("applies the example only after the validator accepts it", async ({ page }) => {
  await page.goto("/");
  await loadWebServiceExample(page);

  await expect(page.getByText("Web service example opened")).toBeVisible({ timeout: 15_000 });
  await page.locator("summary.bar__menu-trigger").click();
  await expect(page.getByText("Checked by the validator")).toBeVisible();
  await expect(page.locator(".bar").getByText("8 components", { exact: true })).toBeVisible();
  await page.keyboard.press("Escape");
});

test("holds a document back when the validator cannot be reached", async ({ page }) => {
  await page.goto("/");
  // The answer is unknown, which is not the same as an accepted document.
  await page.route("**/api/graphs/validate", (route) => route.abort());

  await loadWebServiceExample(page, { strict: false });
  await expect(page.getByText("Validation unavailable, so nothing was applied")).toBeVisible();
  await page.locator("summary.bar__menu-trigger").click();
  await expect(page.getByText("Validation unavailable, not checked")).toBeVisible();
  // Nothing was applied while the answer was unknown.
  await expect(page.locator(".bar").getByText("0 components", { exact: true })).toBeVisible();

  // Only the explicit acceptance applies it, and the surface says it is unverified.
  await page.keyboard.press("Escape");
  await page.getByRole("button", { name: "Apply unverified" }).click();
  await page.locator("summary.bar__menu-trigger").click();
  await expect(page.locator(".bar").getByText("8 components", { exact: true })).toBeVisible();
  await expect(page.getByText("Opened without a full check")).toBeVisible();
});

test("does not apply a graph on a malformed HTTP-200 validation report", async ({ page }) => {
  await page.goto("/");
  await page.route("**/api/graphs/validate", (route) =>
    route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ outcome: "valid" }) }),
  );

  await loadWebServiceExample(page, { strict: false });
  await expect(page.getByText("Validation unavailable, so nothing was applied")).toBeVisible();
  await page.locator("summary.bar__menu-trigger").click();
  await expect(page.locator(".bar").getByText("0 components", { exact: true })).toBeVisible();
  await expect(page.getByText("Checked by the validator")).not.toBeVisible();
});

test("refuses to save while the validator cannot be reached", async ({ page }) => {
  await page.goto("/");
  await loadWebServiceExample(page);
  await expect(page.locator(".graph-node")).toHaveCount(8);
  await page.locator("summary.bar__menu-trigger").click();
  await expect(page.locator(".bar").getByText("8 components", { exact: true })).toBeVisible({ timeout: 15_000 });
  await page.keyboard.press("Escape");

  await page.route("**/api/graphs/validate", (route) => route.abort());
  await expect(page.getByTestId("canvas-host")).toBeVisible();
  await openWorkbenchCommands(page);
  await page.getByTestId("command-save").click();
  await expect(page.getByText("Save refused: validation unavailable")).toBeVisible();
});

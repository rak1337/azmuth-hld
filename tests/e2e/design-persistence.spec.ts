import { loadWebServiceExample } from "./helpers/templates";
import { expect, test } from "@playwright/test";

/** Current drawing File menu round-trip; Playwright contexts isolate stored user documents. */
test("Design Save/Open restores validated names after an unsaved edit", async ({ page }) => {
  await page.goto("/");
  await loadWebServiceExample(page);
  await expect(page.locator(".graph-node")).toHaveCount(8);
  const file = page.locator("summary.bar__menu-trigger");
  await file.click();
  await page.getByRole("button", { name: "Save to this browser", exact: true }).click();
  await expect(page.getByText("Accepted by the validator and stored in this browser.", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Application tier", exact: true }).dblclick();
  const name = page.getByRole("textbox", { name: "Component name", exact: true });
  await name.fill("Changed after Save");
  await name.press("Enter");
  await expect(page.getByRole("button", { name: "Changed after Save", exact: true })).toBeVisible();
  await file.click();
  await page.getByRole("button", { name: "Open saved system", exact: true }).click();
  await expect(page.getByText("Stored document loaded", { exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: "Application tier", exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: "Changed after Save", exact: true })).toHaveCount(0);
  await expect(page.locator(".graph-node")).toHaveCount(8);
});

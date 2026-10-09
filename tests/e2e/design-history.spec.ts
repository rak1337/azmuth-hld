import { expect, test } from "@playwright/test";

/** Direct Design editing uses default names and inline rename after insertion. */
test("Design rename and deletion are recoverable through drawing history", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Service Click to add", exact: true }).click();
  const original = page.getByRole("button", { name: "Service 1", exact: true });
  await expect(original).toBeVisible();
  await expect(page.getByRole("textbox", { name: "Component name", exact: true })).toHaveCount(0);
  await original.dblclick();
  const name = page.getByRole("textbox", { name: "Component name", exact: true });
  await name.fill("Checkout service");
  await name.press("Enter");
  const renamed = page.getByRole("button", { name: "Checkout service", exact: true });
  await expect(renamed).toBeVisible();
  await page.getByRole("button", { name: "Undo", exact: true }).click();
  await expect(original).toBeVisible();
  await expect(renamed).toHaveCount(0);
  await page.getByRole("button", { name: "Redo", exact: true }).click();
  await expect(renamed).toBeVisible();
  await renamed.click();
  await renamed.press("Delete");
  await expect(page.locator(".graph-node")).toHaveCount(0);
  await page.getByRole("button", { name: "Undo", exact: true }).click();
  await expect(renamed).toBeVisible();
  await expect(page.locator(".graph-node")).toHaveCount(1);
});

test("Design ports connect default-named components and retain wire history", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Service Click to add", exact: true }).click();
  await page.getByRole("button", { name: "Components", exact: true }).click();
  await page.getByRole("button", { name: "Database", exact: true }).click();
  await page.getByRole("button", { name: "Close component library", exact: true }).click();
  await expect(page.getByRole("button", { name: "Database 2", exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Outgoing connection for Service 1", exact: true }).click();
  await page.getByRole("button", { name: "Incoming connection for Database 2", exact: true }).click();
  await expect(page.locator(".react-flow__edge")).toHaveCount(1);
  await expect(page.getByTestId("design-inspector")).toHaveCount(0);
  await page.getByRole("button", { name: "Undo", exact: true }).click();
  await expect(page.locator(".react-flow__edge")).toHaveCount(0);
  await page.getByRole("button", { name: "Redo", exact: true }).click();
  await expect(page.locator(".react-flow__edge")).toHaveCount(1);
});

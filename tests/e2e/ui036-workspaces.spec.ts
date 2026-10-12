import { loadWebServiceExample } from "./helpers/templates";
import { expect, test } from "@playwright/test";

for (const width of [1440, 1280, 760]) {
  test(`Design and Simulate keep separate controls at ${width}`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.goto("/");
    await expect(page.getByTestId("component-library")).toBeHidden();
    await loadWebServiceExample(page);
    await expect(page.locator(".graph-node")).toHaveCount(8);
    const drawing = page.getByRole("toolbar", { name: "Drawing tools" });
    await expect(drawing).toBeVisible();
    await expect(page.getByTestId("open-run")).toHaveCount(0);
    await drawing.getByRole("button", { name: "Components", exact: true }).click();
    await expect(page.getByTestId("component-library")).toBeVisible();
    await page.getByTestId("view-simulate").click();
    await expect(page.getByTestId("component-library")).toBeHidden();
    await expect(drawing).toHaveCount(0);
    await expect(page.getByTestId("lens-switch")).toBeVisible();
    // Simulate changes the available canvas height; the initial drawing fit must adapt.
    await expect.poll(() => page.locator(".canvas-surface").evaluate(host => {
      const box = host.getBoundingClientRect();
      return [...host.querySelectorAll(".graph-node")].every(node => {
        const card = node.getBoundingClientRect();
        return card.top >= box.top - 1 && card.bottom <= box.bottom + 1
          && card.left >= box.left - 1 && card.right <= box.right + 1;
      });
    })).toBe(true);
    await page.getByTestId("view-design").click();
    await expect(page.getByTestId("component-library")).toBeVisible();
    await expect(page.getByTestId("transport-play")).toHaveCount(0);
    await drawing.getByRole("button", { name: "Components", exact: true }).click();
    await page.getByRole("button", { name: "Application tier", exact: true }).click();
    // Selecting is a drawing action; advanced settings require an explicit request.
    await expect(page.getByTestId("design-inspector")).toHaveCount(0);
    await page.getByRole("button", { name: "Configure Application tier", exact: true }).click();
    await expect(page.getByTestId("design-inspector")).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(page.getByTestId("design-inspector")).toHaveCount(0);
    await expect(page.locator(".graph-node")).toHaveCount(8);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
  });
}

test("File menu keys preserve drawing selection", async ({ page }) => {
  await page.goto("/");
  await loadWebServiceExample(page);
  await expect(page.locator(".graph-node")).toHaveCount(8);
  await page.getByRole("button", { name: "Application tier", exact: true }).click();
  const menu = page.locator("summary.bar__menu-trigger");
  await menu.focus();
  await menu.press("Enter");
  await expect(page.getByRole("button", { name: "Save to this browser", exact: true })).toBeVisible();
  await menu.press("Escape");
  await expect(menu).toBeFocused();
  await expect(page.locator('.graph-node[data-selected="true"] .graph-node__label')).toHaveText("Application tier");
  await expect(page.getByTestId("design-inspector")).toHaveCount(0);
});

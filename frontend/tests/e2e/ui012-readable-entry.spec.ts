import { loadWebServiceExample, selectReferenceTemplate } from "./helpers/templates";
import { expect, test } from "@playwright/test";

for (const width of [1280]) {
  test(`reference graph fits, focuses and preserves drawing geometry at ${width}`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.goto("/");
    await selectReferenceTemplate(page, "graph-arch-video-platform");
    await expect(page.locator(".graph-node")).toHaveCount(25);
    await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
    const positions = () => page.locator(".react-flow__node").evaluateAll(nodes => nodes.map(node => (node as HTMLElement).style.transform));
    const before = await positions();
    await page.getByRole("button", { name: "Fit", exact: true }).click();
    const drawing = (await page.getByTestId("canvas-surface").boundingBox())!;
    for (const card of await page.locator(".graph-node").all()) {
      const box = (await card.boundingBox())!;
      expect(box.x).toBeGreaterThanOrEqual(drawing.x);
      expect(box.y).toBeGreaterThanOrEqual(drawing.y);
      expect(box.x + box.width).toBeLessThanOrEqual(drawing.x + drawing.width + 1);
      expect(box.y + box.height).toBeLessThanOrEqual(drawing.y + drawing.height + 1);
    }
    await page.getByRole("button", { name: "Creator studio", exact: true }).click();
    await expect(page.getByTestId("design-inspector")).toHaveCount(0);
    await page.keyboard.press("f");
    await expect(page.getByRole("group", { name: "Zoom", exact: true })).toContainText("100%");
    const more = page.locator('summary[aria-label="More drawing tools"]');
    await more.click();
    await page.getByRole("button", { name: "Show all connections", exact: true }).click();
    await expect(page.getByTestId("canvas-host")).toHaveAttribute("data-links", "all");
    await more.click();
    await page.getByRole("button", { name: "Focus connections around selection", exact: true }).click();
    await expect(page.getByTestId("canvas-host")).toHaveAttribute("data-links", "quiet");
    await page.getByRole("button", { name: "Fit", exact: true }).click();
    expect(await positions()).toEqual(before);
  });
}

test("small example opens completely and uses visible links", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/");
  await loadWebServiceExample(page);
  await expect(page.locator(".graph-node")).toHaveCount(8);
  await expect(page.getByTestId("canvas-host")).toHaveAttribute("data-links", "all");
  await expect(page.getByRole("toolbar", { name: "Drawing tools" })).toBeVisible();
});

test("the home sits under the header and the dock never covers it", async ({ page }) => {
  // The run tools and transport reserve room in a document's views; the empty home has neither.
  await page.setViewportSize({ width: 1600, height: 1000 });
  await page.goto("/");
  await expect(page.getByTestId("stress-headline")).toBeVisible();
  const sheet = (await page.locator(".sheet").boundingBox())!;
  const dock = (await page.locator(".drawing-tools").boundingBox())!;
  // The 48px header and the home's own 20px margin, with nothing reserved between them.
  expect(sheet.y).toBeLessThanOrEqual(72);
  expect(dock.y).toBeGreaterThanOrEqual(sheet.y + sheet.height);
});

import { expect, test, type Page } from "@playwright/test";

async function openVideoTemplate(page: Page) {
  await page.getByRole("button", { name: "Components", exact: true }).click();
  await page.getByRole("button", { name: "Templates", exact: true }).click();
  await page.getByTestId("component-library").getByRole("button", { name: /^Video platform 25 components/ }).click();
  await expect(page.locator(".graph-node")).toHaveCount(25);
}

async function expectContainedTools(page: Page) {
  const map = (await page.locator(".canvas-map").boundingBox())!;
  for (const selector of [".drawing-tools", ".viewport-tools"]) {
    const box = (await page.locator(selector).boundingBox())!;
    expect(box.x).toBeGreaterThanOrEqual(map.x);
    expect(box.y).toBeGreaterThanOrEqual(map.y);
    expect(box.x + box.width).toBeLessThanOrEqual(map.x + map.width + 1);
    expect(box.y + box.height).toBeLessThanOrEqual(map.y + map.height + 1);
  }
}

for (const width of [390, 760, 1280, 1440]) {
  test(`drawing tools stay contained and preserve graph geometry at ${width}`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.goto("/");
    await openVideoTemplate(page);
    await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
    await expectContainedTools(page);
    const positions = () => page.locator(".react-flow__node").evaluateAll(nodes => nodes.map(node => (node as HTMLElement).style.transform));
    const before = await positions();
    const camera = await page.locator(".react-flow__viewport").getAttribute("style");
    const more = page.locator('summary[aria-label="More drawing tools"]');
    await more.click();
    await page.getByRole("button", { name: "Show minimap", exact: true }).click();
    await expect(page.locator(".react-flow__minimap")).toBeVisible();
    await expect(page.getByRole("button", { name: "Zoom in", exact: true })).toBeVisible();
    expect(await positions()).toEqual(before);
    await expect(page.locator(".react-flow__viewport")).toHaveAttribute("style", camera!);
    await more.click();
    await page.getByRole("button", { name: "Hide minimap", exact: true }).click();
    await expect(page.locator(".react-flow__minimap")).toHaveCount(0);
    await expect(page.getByRole("button", { name: "Zoom in", exact: true })).toBeVisible();
    await page.getByRole("button", { name: "Pan canvas", exact: true }).click();
    const viewportBeforePan = await page.locator(".react-flow__viewport").getAttribute("style");
    const map = (await page.locator(".canvas-map").boundingBox())!;
    await page.mouse.move(map.x + map.width / 2, map.y + map.height / 2);
    await page.mouse.down();
    await page.mouse.move(map.x + map.width / 2 + 40, map.y + map.height / 2 + 40, { steps: 8 });
    await page.mouse.up();
    await expect(page.locator(".react-flow__viewport")).not.toHaveAttribute("style", viewportBeforePan!);
    expect(await positions()).toEqual(before);
    await expectContainedTools(page);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
  });
}

test("More drawing tools supports keyboard opening and Escape focus return", async ({ page }) => {
  await page.goto("/");
  const more = page.locator('summary[aria-label="More drawing tools"]');
  await more.focus();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("button", { name: "Show minimap", exact: true })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.locator(".drawing-tools__more")).not.toHaveAttribute("open");
  await expect(more).toBeFocused();
});

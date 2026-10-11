import { selectReferenceTemplate } from "./helpers/templates";
import { expect, test } from "@playwright/test";

for (const width of [1440, 1280, 760, 390]) {
  test(`explicit Design detail leaves drawing controls clear at ${width}`, async ({ page }, info) => {
    await page.setViewportSize({ width, height: 900 });
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.goto("/");
    const tools = page.getByRole("toolbar", { name: "Drawing tools" });
    await tools.getByRole("button", { name: "Components", exact: true }).click();
    await page.getByRole("button", { name: "Templates", exact: true }).click();
    await selectReferenceTemplate(page, "graph-arch-video-platform");
    await expect(page.locator(".graph-node")).toHaveCount(25);
    await page.getByRole("button", { name: "Fit", exact: true }).click();
    const positions = await page.locator(".react-flow__node").evaluateAll(nodes => nodes.map(node => (node as HTMLElement).style.transform));
    await page.getByRole("button", { name: "Creator studio", exact: true }).click();
    const dock = page.getByTestId("design-inspector");
    await expect(dock).toHaveCount(0);
    await page.getByRole("button", { name: "Configure Creator studio", exact: true }).click();
    await expect(dock).toBeVisible();
    const drawing = (await page.getByTestId("canvas-surface").boundingBox())!;
    const detail = (await dock.boundingBox())!;
    const toolbar = (await tools.boundingBox())!;
    if (width > 800) {
      expect(drawing.x + drawing.width).toBeLessThanOrEqual(detail.x + 1);
      expect(toolbar.x + toolbar.width).toBeLessThanOrEqual(detail.x + 1);
    } else {
      expect(drawing.y + drawing.height).toBeLessThanOrEqual(detail.y + 1);
      expect(toolbar.y + toolbar.height).toBeLessThanOrEqual(detail.y + 1);
      expect(drawing.height).toBeGreaterThanOrEqual(200);
    }
    expect(detail.x + detail.width).toBeLessThanOrEqual(width);
    expect(detail.y + detail.height).toBeLessThanOrEqual(900);
    expect(await page.locator(".react-flow__node").evaluateAll(nodes => nodes.map(node => (node as HTMLElement).style.transform))).toEqual(positions);
    await page.screenshot({ path: info.outputPath(`requested-detail-${width}.png`) });
    await page.keyboard.press("Escape");
    await expect(dock).toHaveCount(0);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
  });
}

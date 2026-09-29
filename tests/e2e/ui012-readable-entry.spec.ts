import { expect, test } from "@playwright/test";
import { mkdirSync } from "node:fs";
import { join } from "node:path";

const evidence = join(process.cwd(), "test-results", "ui-012");
test.beforeAll(() => mkdirSync(evidence, { recursive: true }));

for (const viewport of [{ width: 1440, height: 900 }, { width: 1280, height: 720 }]) {
  test(`video platform opens at reading scale and returns to overview at ${viewport.width}`, async ({ page }) => {
    await page.setViewportSize(viewport);
    if (viewport.width === 1280) await page.emulateMedia({ reducedMotion: "reduce" });
    await page.goto("/");
    await page.getByTestId("template-graph-arch-video-platform").click();
    await expect(page.locator(".graph-node")).toHaveCount(25);
    await expect(page.getByRole("button", { name: "Read from start" })).toBeVisible();
    await expect(page.getByRole("button", { name: "Whole map" })).toBeVisible();
    await expect(page.locator(".react-flow__minimap-node")).toHaveCount(25);
    const navigation = await page.getByTestId("canvas-map-nav").boundingBox();
    const map = await page.locator(".react-flow__minimap").boundingBox();
    expect(navigation).not.toBeNull();
    expect(map).not.toBeNull();
    expect(navigation!.y + navigation!.height).toBeLessThanOrEqual(map!.y);
    for (const card of await page.locator(".graph-node").all()) {
      const box = await card.boundingBox();
      if (box === null) continue;
      const overlaps = navigation!.x < box.x + box.width && navigation!.x + navigation!.width > box.x &&
        navigation!.y < box.y + box.height && navigation!.y + navigation!.height > box.y;
      expect(overlaps, "map navigation must not cover a component").toBe(false);
    }
    const zoom = await page.locator(".react-flow__viewport").evaluate((node) => {
      const match = getComputedStyle(node).transform.match(/matrix\(([^)]+)\)/);
      return match ? Number(match[1]?.split(",")[0]) : 0;
    });
    expect(zoom).toBeCloseTo(1, 3);
    const first = page.locator(".graph-node").first();
    const canvas = page.getByTestId("canvas-host");
    const firstBox = await first.boundingBox();
    const canvasBox = await canvas.boundingBox();
    expect(firstBox).not.toBeNull();
    expect(canvasBox).not.toBeNull();
    expect(firstBox!.x).toBeGreaterThanOrEqual(canvasBox!.x);
    expect(firstBox!.y).toBeGreaterThanOrEqual(canvasBox!.y);
    expect(firstBox!.x + firstBox!.width).toBeLessThanOrEqual(canvasBox!.x + canvasBox!.width);
    await page.screenshot({ path: join(evidence, `video-reading-${viewport.width}-dark.png`) });
    await page.setViewportSize({ width: viewport.width - 80, height: viewport.height - 40 });
    await expect.poll(async () => Number(await page.locator(".react-flow__viewport").evaluate((node) => {
      const match = getComputedStyle(node).transform.match(/matrix\(([^)]+)\)/);
      return match ? match[1]?.split(",")[0] : "0";
    }))).toBeCloseTo(1, 3);
    await page.getByRole("button", { name: "Whole map" }).click();
    const overviewZoom = await page.locator(".react-flow__viewport").evaluate((node) => {
      const match = getComputedStyle(node).transform.match(/matrix\(([^)]+)\)/);
      return match ? Number(match[1]?.split(",")[0]) : 0;
    });
    expect(overviewZoom).toBeLessThan(zoom);
    await page.screenshot({ path: join(evidence, `video-overview-${viewport.width}-dark.png`) });
    await page.getByRole("button", { name: "Read from start" }).click();
    await expect(page.locator(".react-flow__viewport")).toHaveAttribute("style", /transform/);
    await page.getByTestId("theme-toggle").click();
    await page.screenshot({ path: join(evidence, `video-reading-${viewport.width}-light.png`) });
  });
}

test("small graph keeps its complete fit on load", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/");
  await page.getByTestId("load-example").click();
  await expect(page.locator(".graph-node")).toHaveCount(8);
  await expect(page.getByRole("button", { name: "Read from start" })).toHaveCount(0);
});

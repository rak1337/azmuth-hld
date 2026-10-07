import { expect, test } from "@playwright/test";

for (const width of [1440, 1280, 760]) for (const theme of ["dark", "light"]) {
  test(`Design inspector leaves drawing clear at ${width} ${theme}`, async ({ page }, info) => {
    await page.setViewportSize({ width, height: 900 });
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.goto("/");
    if (theme === "light") await page.getByTestId("theme-toggle").click();
    await page.getByTestId("template-graph-arch-video-platform").click();
    await expect(page.locator(".graph-node")).toHaveCount(25);
    await page.getByRole("button", { name: "Whole map", exact: true }).click();
    await page.getByText("Creator studio", { exact: true }).click();
    const dock = page.getByTestId("design-inspector");
    await expect(dock).toBeVisible();
    await expect(page.getByRole("button", { name: "Expand details" })).toBeHidden();
    const drawing = (await page.getByTestId("canvas-surface").boundingBox())!;
    const detail = (await dock.boundingBox())!;
    if (width > 800) expect(drawing.x + drawing.width).toBeLessThanOrEqual(detail.x + 1);
    else {
      expect(drawing.y + drawing.height).toBeLessThanOrEqual(detail.y + 1);
      expect(drawing.height).toBeGreaterThanOrEqual(200);
    }
    expect(detail.x + detail.width).toBeLessThanOrEqual(width);
    expect(detail.y + detail.height).toBeLessThanOrEqual(900);
    await page.screenshot({ path: info.outputPath(`selected-${width}-${theme}.png`) });
    if (width === 1440 && theme === "dark") {
      const name = dock.getByRole("textbox", { name: "Name", exact: true });
      await name.fill("Creator workspace");
      await name.press("Enter");
      await expect(page.getByTestId("selection-title")).toHaveText("Creator workspace");
      await name.fill("Creator studio");
      await name.press("Enter");
    }
    await page.getByTestId("view-simulate").click();
    await expect(dock).toHaveCount(0);
    await expect(page.getByTestId("selection-overlay")).toBeVisible();
    await page.getByTestId("view-design").click();
    await expect(dock).toBeVisible();
    await page.getByRole("button", { name: "Canvas tools", exact: true }).click();
    await page.getByRole("button", { name: "Connections", exact: true }).click();
    await expect(dock).toHaveCount(0);
    await expect(page.getByTestId("connection-explorer")).toBeVisible();
    await page.getByRole("button", { name: "Close connection explorer" }).click();
    await expect(page.getByTestId("canvas-host")).toHaveAttribute("data-inspector", "closed");
    await page.getByRole("button", { name: "Whole map", exact: true }).click();
    await page.getByText("Creator studio", { exact: true }).click();
    await page.getByTestId("selection-close").click();
    await expect(dock).toHaveCount(0);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
  });
}

for (const width of [1440, 1280]) test(`selected reading card remains in drawing at ${width}`, async ({ page }) => {
  await page.setViewportSize({ width, height: 900 });
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/");
  await page.getByTestId("template-graph-arch-video-platform").click();
  await expect(page.locator(".graph-node")).toHaveCount(25);
  await page.getByRole("button", { name: "Read from start", exact: true }).click();
  const positions = await page.locator(".react-flow__node").evaluateAll(nodes => nodes.map(node => (node as HTMLElement).style.transform));
  await page.getByText("Creator studio", { exact: true }).click();
  await expect(page.getByTestId("design-inspector")).toBeVisible();
  await expect.poll(async () => {
    const drawing = (await page.getByTestId("canvas-surface").boundingBox())!;
    const card = (await page.locator('.graph-node[data-selected="true"]').boundingBox())!;
    return card.x >= drawing.x && card.y >= drawing.y && card.x + card.width <= drawing.x + drawing.width && card.y + card.height <= drawing.y + drawing.height;
  }).toBe(true);
  expect(await page.locator(".react-flow__node").evaluateAll(nodes => nodes.map(node => (node as HTMLElement).style.transform))).toEqual(positions);
});

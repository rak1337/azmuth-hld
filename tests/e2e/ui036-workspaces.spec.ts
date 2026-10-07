import { expect, test } from "@playwright/test";

for (const width of [1440, 1280, 760]) {
  test(`Design and Simulate keep separate controls at ${width}`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.goto("/");
    await expect(page.getByTestId("component-library")).toBeHidden();
    await page.getByTestId("load-example").click();
    await expect(page.locator(".graph-node")).toHaveCount(8);
    await expect(page.getByTestId("lens-switch")).toHaveCount(0);
    await expect(page.getByTestId("open-run")).toHaveCount(0);
    await page.getByTestId("toggle-library").click();
    await expect(page.getByTestId("component-library")).toBeVisible();
    await page.getByTestId("view-simulate").click();
    await expect(page.getByTestId("component-library")).toBeHidden();
    await expect(page.getByTestId("lens-switch")).toBeVisible();
    await expect(page.getByTestId("transport-play")).toBeEnabled();
    await page.getByTestId("lens-pressure").click();
    await page.getByTestId("transport-play").click();
    await expect(page.getByTestId("transport-play")).toHaveAttribute("aria-pressed", "true");
    await page.getByTestId("view-design").click();
    await expect(page.getByTestId("component-library")).toBeVisible();
    await expect(page.getByTestId("transport-play")).toHaveCount(0);
    await page.getByTestId("toggle-library").click();
    // A chosen manual view is preserved; automatic fit may adapt to the smaller simulation stage.
    const pan = await page.locator(".react-flow__pane").evaluate((pane) => {
      const box = pane.getBoundingClientRect();
      for (let y = box.top + 30; y < box.bottom - 140; y += 40) {
        for (let x = box.left + 30; x < box.right - 200; x += 40) {
          if (document.elementFromPoint(x, y) === pane) return { x, y };
        }
      }
      return null;
    });
    expect(pan).not.toBeNull();
    await page.mouse.move(pan!.x, pan!.y);
    await page.mouse.down();
    await page.mouse.move(pan!.x + 24, pan!.y + 24, { steps: 4 });
    await page.mouse.up();
    const camera = await page.getByTestId("canvas-surface").evaluate((surface) => {
      const matrix = new DOMMatrix(getComputedStyle(surface.querySelector(".react-flow__viewport")!).transform);
      return { zoom: Number(matrix.a.toFixed(3)), x: Number(((surface.clientWidth / 2 - matrix.e) / matrix.a).toFixed(2)), y: Number(((surface.clientHeight / 2 - matrix.f) / matrix.a).toFixed(2)) };
    });
    await page.getByText("Application tier", { exact: true }).click();
    await expect(page.getByTestId("selection-overlay")).toBeVisible();
    await page.keyboard.press("Escape");
    await page.keyboard.press("k");
    await page.getByTestId("view-simulate").click();
    await expect(page.getByTestId("transport-play")).toHaveAttribute("aria-pressed", "false");
    await expect.poll(() => page.getByTestId("canvas-surface").evaluate((surface) => {
      const matrix = new DOMMatrix(getComputedStyle(surface.querySelector(".react-flow__viewport")!).transform);
      return { zoom: Number(matrix.a.toFixed(3)), x: Number(((surface.clientWidth / 2 - matrix.e) / matrix.a).toFixed(2)), y: Number(((surface.clientHeight / 2 - matrix.f) / matrix.a).toFixed(2)) };
    })).toEqual(camera);
    await expect(page.locator(".graph-node")).toHaveCount(8);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
  });
}

test("Workspace menu keys preserve selection and paused playback", async ({ page }) => {
  await page.goto("/");
  await page.getByTestId("load-example").click();
  await expect(page.locator(".graph-node")).toHaveCount(8);
  await page.getByText("Application tier", { exact: true }).click();
  const menu = page.getByText("Workspace", { exact: true });
  await menu.focus();
  await menu.press("Enter");
  await expect(page.getByTestId("bar-checks")).toBeVisible();
  await menu.press("Escape");
  await expect(menu).toBeFocused();
  await expect(page.getByTestId("selection-overlay")).toBeVisible();
  await page.getByTestId("view-simulate").click();
  await expect(page.getByTestId("transport-play")).toBeEnabled();
  await menu.focus();
  await menu.press("Enter");
  await expect(page.getByTestId("bar-checks")).toBeVisible();
  await expect(page.getByTestId("transport-play")).toHaveAttribute("aria-pressed", "false");
  await menu.press("Escape");
  await expect(menu).toBeFocused();
});

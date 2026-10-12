import { loadWebServiceExample } from "./helpers/templates";
import { expect, test } from "@playwright/test";

for (const [width, height] of [[1280, 720], [1440, 900]] as const) {
for (const motion of ["reduce", "no-preference"] as const) {
  test(`overlap recovery stays visible at ${width}x${height} with ${motion} motion`, async ({ page }, info) => {
    await page.setViewportSize({ width, height });
    await page.emulateMedia({ reducedMotion: motion });
    await page.goto("/");
    await loadWebServiceExample(page);
    const cards = page.locator(".react-flow__node");
    await expect(cards).toHaveCount(8);
    await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
    await expect(page.getByTestId("canvas-overlap-hint")).toHaveCount(0);
    const first = (await cards.nth(0).boundingBox())!;
    const second = (await cards.nth(1).boundingBox())!;
    const start = { x: first.x + first.width / 2, y: first.y + 20 };
    await page.mouse.move(start.x, start.y);
    await page.mouse.down();
    await page.mouse.move(start.x + second.x - first.x, start.y + second.y - first.y, { steps: 12 });
    await page.mouse.up();
    const hint = page.getByTestId("canvas-overlap-hint");
    await expect(hint).toBeVisible();
    await expect(hint).toContainText("overlap");
    await expect(hint.getByRole("button", { name: "Arrange" })).toBeVisible();
    await page.screenshot({ path: info.outputPath(`overlap-${motion}-${width}.png`) });
    await hint.getByRole("button", { name: "Arrange" }).focus();
    await page.keyboard.press("Enter");
    await expect(hint).toHaveCount(0);
  });
}
}

import { loadWebServiceExample } from "./helpers/templates";
import { expect, test, type Page } from "@playwright/test";

/** Space between the drawing's cards and the canvas edges, left and right. */
async function gaps(page: Page): Promise<{ left: number; right: number }> {
  const host = (await page.getByTestId("canvas-host").boundingBox())!;
  const boxes = await page.locator(".graph-node").evaluateAll((nodes) => nodes.map((node) => {
    const rect = node.getBoundingClientRect();
    return [rect.left, rect.right] as const;
  }));
  return {
    left: Math.min(...boxes.map(([left]) => left)) - host.x,
    right: host.x + host.width - Math.max(...boxes.map(([, right]) => right)),
  };
}

test("Arrange centres the drawing while designing and beside the run story while simulating", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/");
  await loadWebServiceExample(page);
  await page.getByRole("button", { name: "Arrange components", exact: true }).click();

  await expect.poll(async () => { const { left, right } = await gaps(page); return Math.abs(left - right); }).toBeLessThanOrEqual(4);

  // The run story takes the right-hand column, so the drawing centres in what is left of the canvas.
  await page.getByRole("button", { name: "Simulate", exact: true }).click();
  await expect(page.getByTestId("run-story")).toBeVisible();
  await expect.poll(async () => { const { left, right } = await gaps(page); return Math.round(right - left); }).toBeGreaterThan(300);

  await page.getByRole("button", { name: "Design", exact: true }).click();
  await expect.poll(async () => { const { left, right } = await gaps(page); return Math.abs(left - right); }).toBeLessThanOrEqual(4);
});

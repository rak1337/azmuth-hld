import { expect, test, type Page } from "@playwright/test";

/** Scratch capture pass while building UI-004. Deleted before the evidence commit. */
async function loadExampleAndRun(page: Page): Promise<void> {
  await page.goto("/");
  await page.getByTestId("load-example").click();
  const apply = page.getByRole("button", { name: "Apply unverified" });
  await apply.waitFor({ state: "visible", timeout: 5000 }).catch(() => undefined);
  if (await apply.isVisible().catch(() => false)) {
    await apply.click();
  }
  await expect(page.getByTestId("overlay-run-badge")).toBeVisible({ timeout: 30_000 });
}

test("scratch full page", async ({ page }) => {
  await loadExampleAndRun(page);
  await page.getByTestId("transport-scrubber").fill("500");
  await page.screenshot({ path: ".scratch/ui004-full-dark.png" });
  await page.locator(".react-flow").screenshot({ path: ".scratch/ui004-canvas-dark.png" });

  // Zoom in so a single card's interior can be read at its own size.
  const zoomIn = page.locator(".react-flow__controls-zoomin");
  await zoomIn.click();
  await zoomIn.click();
  await page.locator(".react-flow__node", { hasText: "Primary database" }).first().screenshot({
    path: ".scratch/ui004-card-database.png",
  });
  await page.locator(".react-flow__node", { hasText: "Job queue" }).first().screenshot({
    path: ".scratch/ui004-card-queue.png",
  });
  await page.locator(".react-flow__node", { hasText: "Application tier" }).first().screenshot({
    path: ".scratch/ui004-card-service.png",
  });

  await page.getByTestId("theme-toggle").click();
  await page.screenshot({ path: ".scratch/ui004-full-light.png" });
});

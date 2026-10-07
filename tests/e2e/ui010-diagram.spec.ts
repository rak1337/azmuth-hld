import { expect, test } from "@playwright/test";

for (const theme of ["dark", "light"] as const) {
  test(`empty workbench ${theme} has a clear start`, async ({ page }, info) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto("/");
    if (theme === "light") await page.getByTestId("theme-toggle").click();
    await expect(page.getByTestId("template-picker")).toBeVisible();
    await expect(page.getByTestId("component-library")).toBeHidden();
    await expect(page.getByTestId("transport-play")).toHaveCount(0);
    await page.screenshot({ path: info.outputPath(`empty-${theme}.png`) });
  });
}

for (const [width, height] of [[1440, 900], [1280, 720]] as const) {
  for (const theme of ["dark", "light"] as const) {
    test(`diagram-first workbench ${width}x${height} ${theme}`, async ({ page }, info) => {
      await page.setViewportSize({ width, height });
      await page.goto("/");
      if (theme === "light") await page.getByTestId("theme-toggle").click();
      await page.getByTestId("load-example").click();
      await expect(page.locator(".graph-node")).toHaveCount(8);
      await expect(page.getByTestId("view-design")).toHaveAttribute("aria-pressed", "true");
      await expect(page.getByTestId("transport-play")).toHaveCount(0);
      await page.screenshot({ path: info.outputPath(`design-${width}-${theme}.png`) });
      const library = page.getByTestId("component-library");
      await expect(library).toBeHidden();
      await page.getByTestId("toggle-library").click();
      await expect(library).toBeVisible();
      await page.getByTestId("library-search").fill("load balancer");
      await expect(page.getByTestId("library-add-load_balancer")).toBeVisible();
      await page.getByTestId("library-search").fill("");
      await page.screenshot({ path: info.outputPath(`library-${width}-${theme}.png`) });
      await page.getByTestId("view-simulate").click();
      await expect(page.getByTestId("transport-play")).toBeVisible();
      await page.screenshot({ path: info.outputPath(`simulate-${width}-${theme}.png`) });
      await expect(library).toBeHidden();
      await expect(page.getByTestId("toggle-library")).toHaveCount(0);
      await page.getByTestId("view-design").click();
      await expect(library).toBeVisible();
      await page.getByTestId("library-search").fill("vector store");
      await page.getByTestId("library-add-vector_store").click();
      await expect(page.locator(".graph-node")).toHaveCount(9);
    });
  }
}

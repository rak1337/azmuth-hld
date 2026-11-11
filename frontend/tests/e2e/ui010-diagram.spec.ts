import { loadWebServiceExample } from "./helpers/templates";
import { expect, test } from "@playwright/test";

for (const theme of ["dark"] as const) {
  test(`empty workbench ${theme} has a clear start`, async ({ page }, info) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto("/");
    await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
    await expect(page.getByRole("heading", { name: "Pick a system and see what breaks first." })).toBeVisible();
    await expect(page.getByRole("button", { name: "Add components", exact: true })).toBeVisible();
    await expect(page.getByTestId("component-library")).toBeHidden();
    await expect(page.getByTestId("transport-play")).toHaveCount(0);
    await page.screenshot({ path: info.outputPath(`empty-${theme}.png`) });
  });
}

for (const [width, height] of [[1440, 900], [1280, 720]] as const) {
  for (const theme of ["dark"] as const) {
    test(`diagram-first workbench ${width}x${height} ${theme}`, async ({ page }, info) => {
      await page.setViewportSize({ width, height });
      await page.goto("/");
      await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
      await loadWebServiceExample(page);
      await expect(page.locator(".graph-node")).toHaveCount(8);
      await expect(page.getByTestId("view-design")).toHaveAttribute("aria-pressed", "true");
      await expect(page.getByTestId("transport-play")).toHaveCount(0);
      await page.screenshot({ path: info.outputPath(`design-${width}-${theme}.png`) });
      const library = page.getByTestId("component-library");
      await expect(library).toBeHidden();
      await page.getByRole("button", { name: "Components", exact: true }).click();
      await expect(library).toBeVisible();
      await page.getByTestId("library-search").fill("load balancer");
      await expect(page.getByTestId("library-add-load_balancer")).toBeVisible();
      await page.getByTestId("library-search").fill("");
      await page.screenshot({ path: info.outputPath(`library-${width}-${theme}.png`) });
      await page.getByTestId("view-simulate").click();
  await page.getByTestId("lens-trace").click();
      await expect(page.getByTestId("transport-play")).toBeVisible();
      await page.screenshot({ path: info.outputPath(`simulate-${width}-${theme}.png`) });
      await expect(library).toBeHidden();
      await expect(page.getByRole("button", { name: "Components", exact: true })).toHaveCount(0);
      await page.getByTestId("view-design").click();
      await expect(library).toBeVisible();
      await page.getByTestId("library-search").fill("vector store");
      await page.getByTestId("library-add-vector_store").click();
      await expect(page.locator(".graph-node")).toHaveCount(9);
    });
  }
}

// An old stored preference must not resurrect the removed light theme.
test("legacy light preference still opens a dark drawing workspace", async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem("azmuth-hld.theme", "light"));
  await page.goto("/");
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
  await expect(page.getByTestId("theme-toggle")).toHaveCount(0);
  await expect(page.getByRole("heading", { name: "Pick a system and see what breaks first." })).toBeVisible();
});

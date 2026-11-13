import { loadWebServiceExample } from "./helpers/templates";
import { expect, test } from "@playwright/test";

for (const theme of ["dark"] as const) {
  test(`empty workbench ${theme} has a clear start`, async ({ page }, info) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto("/");
    await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
    await expect(page.getByTestId("stress-headline")).toBeVisible();
    await expect(page.getByRole("button", { name: "Add components", exact: true })).toBeVisible();
    await expect(page.getByTestId("component-library")).toBeHidden();
    await expect(page.getByTestId("transport-play")).toHaveCount(0);
    await page.screenshot({ path: info.outputPath(`empty-${theme}.png`) });
  });
}

for (const [width, height] of [[1280, 720]] as const) {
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

// A visitor's pick beats the system setting, and the header toggle changes it and remembers it.
test("a stored light pick opens light, and the toggle switches and remembers dark", async ({ page }) => {
  await page.addInitScript(() => { if (sessionStorage.getItem("seeded") === null) { localStorage.setItem("azmuth-hld.theme", "light"); sessionStorage.setItem("seeded", "1"); } });
  await page.goto("/");
  await expect(page.locator("html")).toHaveAttribute("data-theme", "light");
  await expect(page.getByTestId("stress-headline")).toBeVisible();
  await page.getByRole("button", { name: "Switch to dark mode" }).click();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
  await page.reload();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
  await expect(page.getByRole("button", { name: "Switch to light mode" })).toBeVisible();
});

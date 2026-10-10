import { expect, test } from "@playwright/test";

for (const width of [390, 1280, 1440]) {
  for (const theme of ["dark"]) {
    test(`overview names remain contained and detail returns at ${width} ${theme}`, async ({ page }) => {
      await page.setViewportSize({ width, height: width === 1280 ? 720 : 900 });
      await page.emulateMedia({ reducedMotion: "reduce" });
      await page.goto("/");
      await page.getByRole("button", { name: "Components", exact: true }).click();
      await page.getByRole("button", { name: "Templates", exact: true }).click();
      await page.getByTestId("component-library").getByRole("button", { name: /^Video platform 25 components/ }).click();
      await expect(page.locator(".graph-node")).toHaveCount(25);
      await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
      await page.getByRole("button", { name: "Fit", exact: true }).click();
      // Explicitly enter overview; Fit may stay at reading scale on a large viewport.
      await page.getByRole("button", { name: "Zoom out", exact: true }).click();
      await page.getByRole("button", { name: "Zoom out", exact: true }).click();
      const cards = page.locator('.graph-node[data-overview="true"]');
      expect(await cards.count()).toBeGreaterThan(0);
      const measurements = await cards.evaluateAll((nodes) => nodes.map((node) => {
        const label = node.querySelector<HTMLElement>(".graph-node__label")!;
        const rect = label.getBoundingClientRect(), box = node.getBoundingClientRect();
        const zoom = box.width / (node as HTMLElement).offsetWidth;
        return { screenFont: parseFloat(getComputedStyle(label).fontSize) * zoom,
          lineHeight: parseFloat(getComputedStyle(label).lineHeight) * zoom, labelHeight: rect.height,
          contained: rect.x >= box.x && rect.right <= box.right + 1 && rect.y >= box.y && rect.bottom <= box.bottom + 1,
          title: label.title, text: label.textContent,
          kind: getComputedStyle(node.querySelector(".graph-node__kind")!).display,
          summary: getComputedStyle(node.querySelector(".graph-node__summary")!).display };
      }));
      for (const measurement of measurements) {
        expect(measurement.screenFont).toBeGreaterThanOrEqual(10.9);
        expect(measurement.contained).toBe(true);
        expect(measurement.labelHeight).toBeGreaterThanOrEqual(measurement.lineHeight - 1);
        expect(measurement.title).toContain(measurement.text);
        // Overview prioritizes identity; kind is restored at reading scale.
        expect(measurement.summary).toBe("none");
      }
      await page.getByRole("button", { name: "Creator studio", exact: true }).click();
      await page.keyboard.press("f");
      await expect(page.locator('.graph-node[data-overview="true"]')).toHaveCount(0);
      await expect(page.getByRole("button", { name: "Creator studio", exact: true })).toBeVisible();
    });
  }
}

test("overview names never hide a lint warning", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Components", exact: true }).click();
      await page.getByRole("button", { name: "Templates", exact: true }).click();
      await page.getByTestId("component-library").getByRole("button", { name: /^Video platform 25 components/ }).click();
  await expect(page.locator(".graph-node")).toHaveCount(25);
  await page.getByRole("button", { name: "Components", exact: true }).click();
  await page.getByRole("button", { name: "Parts", exact: true }).click();
  await page.getByRole("button", { name: "Service", exact: true }).click();
  const warning = page.locator(".graph-node[data-lint]").last();
  await expect(warning).toBeVisible();
  await page.getByRole("button", { name: "Fit", exact: true }).click();
  expect(await warning.getAttribute("data-overview")).toBeNull();
  await expect(warning.locator(".graph-node__check")).toBeVisible();
  await expect(warning.locator(".graph-node__label")).toBeVisible();
});

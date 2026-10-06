import { expect, test } from "@playwright/test";

for (const width of [1280, 1440]) {
  for (const theme of ["dark", "light"]) {
    test(`overview names remain contained and detail returns at ${width} ${theme}`, async ({ page }) => {
      await page.setViewportSize({ width, height: width === 1280 ? 720 : 900 });
      await page.emulateMedia({ reducedMotion: "reduce" });
      await page.goto("/");
      await page.getByTestId("template-graph-arch-video-platform").click();
      await expect(page.locator(".graph-node")).toHaveCount(25);
      if (theme === "light") await page.getByTestId("theme-toggle").click();
      await page.getByRole("button", { name: "Whole map", exact: true }).click();
      const cards = page.locator('.graph-node[data-overview="true"]');
      expect(await cards.count()).toBeGreaterThan(0);
      const measurements = await cards.evaluateAll((nodes) => nodes.map((node) => {
        const label = node.querySelector<HTMLElement>(".graph-node__label")!;
        const rect = label.getBoundingClientRect(), box = node.getBoundingClientRect();
        const zoom = box.width / (node as HTMLElement).offsetWidth;
        return { screenFont: parseFloat(getComputedStyle(label).fontSize) * zoom,
          contained: rect.x >= box.x && rect.right <= box.right + 1 && rect.y >= box.y && rect.bottom <= box.bottom + 1,
          title: label.title, text: label.textContent,
          kind: getComputedStyle(node.querySelector(".graph-node__kind")!).display,
          summary: getComputedStyle(node.querySelector(".graph-node__summary")!).display };
      }));
      for (const measurement of measurements) {
        expect(measurement.screenFont).toBeGreaterThanOrEqual(10.9);
        expect(measurement.contained).toBe(true);
        expect(measurement.title).toBe(measurement.text);
        expect(measurement.kind).not.toBe("none");
        expect(measurement.summary).toBe("none");
      }
      await page.getByRole("button", { name: "Simulate", exact: true }).click();
      await expect(page.locator(".graph-node__summary").first()).toBeVisible();
      expect(await page.locator(".graph-node__label").first().evaluate((label) => getComputedStyle(label).fontSize)).toBe("12px");
      await page.getByRole("button", { name: "Design", exact: true }).click();
      await page.getByRole("button", { name: "Read from start", exact: true }).click();
      await expect(page.locator('.graph-node[data-overview="true"]')).toHaveCount(0);
      expect(await page.locator(".graph-node__label").first().evaluate((label) => getComputedStyle(label).fontSize)).toBe("12px");
    });
  }
}

test("overview names never hide a lint warning", async ({ page }) => {
  await page.goto("/");
  await page.getByTestId("template-graph-arch-video-platform").click();
  await expect(page.locator(".graph-node")).toHaveCount(25);
  await page.keyboard.press("/");
  await page.getByTestId("palette-kind-service").click();
  const warning = page.locator(".graph-node[data-lint]").last();
  await expect(warning).toBeVisible();
  await page.getByRole("button", { name: "Whole map", exact: true }).click();
  expect(await warning.getAttribute("data-overview")).toBeNull();
  await expect(warning.locator(".graph-node__check")).toBeVisible();
  expect(await warning.locator(".graph-node__label").evaluate((label) => getComputedStyle(label).fontSize)).toBe("12px");
});

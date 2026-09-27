import { expect, test } from "@playwright/test";
import { mkdirSync } from "node:fs";
import { join } from "node:path";

const evidence = join(process.cwd(), "test-results", "ui-013");
test.beforeAll(() => mkdirSync(evidence, { recursive: true }));

for (const width of [1280, 1440]) {
  for (const theme of ["dark", "light"] as const) {
    test(`canvas tools leave the video graph visible at ${width} ${theme}`, async ({ page }) => {
      await page.setViewportSize({ width, height: width === 1280 ? 720 : 900 });
      await page.goto("/");
      await page.getByTestId("template-graph-arch-video-platform").click();
      await expect(page.locator(".graph-node")).toHaveCount(25);
      const dismiss = page.getByRole("button", { name: "Dismiss" }).first();
      if (await dismiss.isVisible()) await dismiss.click();
      if (theme === "light") await page.getByTestId("theme-toggle").click();

      const trigger = page.getByRole("button", { name: "Canvas tools" });
      await expect(trigger).toBeVisible();
      const triggerBox = await trigger.boundingBox();
      expect(triggerBox).not.toBeNull();
      expect(triggerBox!.width).toBeLessThan(150);
      expect(triggerBox!.height).toBeLessThan(50);
      const cards = await page.locator(".graph-node").all();
      for (const card of cards) {
        const box = await card.boundingBox();
        if (!box) continue;
        const intersects = triggerBox!.x < box.x + box.width && triggerBox!.x + triggerBox!.width > box.x &&
          triggerBox!.y < box.y + box.height && triggerBox!.y + triggerBox!.height > box.y;
        expect(intersects, "collapsed control must not cover a card").toBe(false);
      }
      await page.screenshot({ path: join(evidence, `closed-${width}-${theme}.png`) });
      await trigger.click();
      for (const name of ["Add component", "Arrange", "Read from start", "Overview"]) {
        await expect(page.getByRole("button", { name })).toBeVisible();
      }
      const panelBox = await page.locator(".canvas-actions__panel").boundingBox();
      expect(panelBox).not.toBeNull();
      for (const card of cards) {
        const box = await card.boundingBox();
        if (!box) continue;
        const intersects = panelBox!.x < box.x + box.width && panelBox!.x + panelBox!.width > box.x &&
          panelBox!.y < box.y + box.height && panelBox!.y + panelBox!.height > box.y;
        expect(intersects, "expanded controls must not cover a card").toBe(false);
      }
      await page.screenshot({ path: join(evidence, `open-${width}-${theme}.png`) });
      await page.getByRole("button", { name: "Overview" }).click();
      await expect(page.locator(".canvas-actions")).not.toHaveAttribute("open");
    });
  }
}

test("Canvas tools supports keyboard opening, Escape, and focus return", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.goto("/");
  await page.getByTestId("template-graph-arch-video-platform").click();
  const trigger = page.getByRole("button", { name: "Canvas tools" });
  await trigger.focus();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("button", { name: "Overview" })).toBeVisible();
  await expect(trigger).toHaveAttribute("aria-expanded", "true");
  await page.keyboard.press("Tab");
  await expect(page.getByRole("button", { name: "Add component" })).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(page.locator(".canvas-actions")).not.toHaveAttribute("open");
  await expect(trigger).toHaveAttribute("aria-expanded", "false");
  await expect(trigger).toBeFocused();
});

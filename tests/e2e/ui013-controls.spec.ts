import { expect, test } from "@playwright/test";
import { mkdirSync } from "node:fs";
import { join } from "node:path";

const evidence = join(process.cwd(), "test-results", "ui-013");
test.beforeAll(() => mkdirSync(evidence, { recursive: true }));

async function expectReservedControls(page: import("@playwright/test").Page) {
  const toolbar = (await page.getByTestId("canvas-toolbar").boundingBox())!;
  const drawing = (await page.getByTestId("canvas-surface").boundingBox())!;
  expect(toolbar.y + toolbar.height).toBeLessThanOrEqual(drawing.y + 1);
  for (const control of await page.getByTestId("canvas-toolbar").getByRole("button").all()) {
    if (await control.evaluate((element) => element.closest(".canvas-actions__panel") !== null)) continue;
    if (!await control.isVisible()) continue;
    const box = (await control.boundingBox())!;
    expect(box.x).toBeGreaterThanOrEqual(toolbar.x - 1);
    expect(box.x + box.width).toBeLessThanOrEqual(toolbar.x + toolbar.width + 1);
    expect(box.y + box.height).toBeLessThanOrEqual(drawing.y + 1);
  }
}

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

      await page.getByRole("button", { name: "Canvas tools", exact: true }).click();
      const aidButton = page.getByRole("button", { name: "Minimap & zoom", exact: true });
      const viewportBeforeAids = await page.locator(".react-flow__viewport").getAttribute("style");
      const positionsBeforeAids = await page.locator(".react-flow__node").evaluateAll((nodes) => nodes.map((node) => (node as HTMLElement).style.transform));
      await expect(aidButton).toHaveAttribute("aria-pressed", "true");
      await aidButton.focus();
      await page.keyboard.press("Enter");
      const restoreAids = page.getByRole("button", { name: "Minimap & zoom", exact: true });
      await expect(restoreAids).toBeFocused();
      await expect(restoreAids).toHaveAttribute("aria-pressed", "false");
      await expect(page.locator(".react-flow__minimap")).toHaveCount(0);
      await expect(page.locator(".react-flow__controls")).toHaveCount(0);
      await expect(page.locator(".react-flow__viewport")).toHaveAttribute("style", viewportBeforeAids!);
      expect(await page.locator(".react-flow__node").evaluateAll((nodes) => nodes.map((node) => (node as HTMLElement).style.transform))).toEqual(positionsBeforeAids);
      await expectReservedControls(page);
      await page.screenshot({ path: join(evidence, `aids-hidden-${width}-${theme}.png`) });
      await page.keyboard.press("Space");
      await expect(aidButton).toBeFocused();
      await expect(aidButton).toHaveAttribute("aria-pressed", "true");
      await expect(page.locator(".react-flow__minimap")).toBeVisible();
      await expect(page.locator(".react-flow__controls")).toBeVisible();
      await expect(page.locator(".react-flow__viewport")).toHaveAttribute("style", viewportBeforeAids!);
      await page.screenshot({ path: join(evidence, `aids-shown-${width}-${theme}.png`) });

      await page.keyboard.press("Escape");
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
      await expectReservedControls(page);
      await page.screenshot({ path: join(evidence, `closed-${width}-${theme}.png`) });
      await trigger.click();
      for (const name of ["Add component", "Arrange"]) {
        await expect(page.getByRole("button", { name })).toBeVisible();
      }
      const panelBox = await page.locator(".canvas-actions__panel").boundingBox();
      expect(panelBox).not.toBeNull();
      expect(panelBox!.x).toBeGreaterThanOrEqual(0);
      expect(panelBox!.x + panelBox!.width).toBeLessThanOrEqual(width);
      // Secondary controls may cover drawing while requested; Escape restores the clear canvas.
      await expectReservedControls(page);
      await page.screenshot({ path: join(evidence, `open-${width}-${theme}.png`) });
      const panPoint = await page.locator(".react-flow__pane").evaluate((pane) => {
        const box = pane.getBoundingClientRect();
        for (let y = box.top + 40; y < box.bottom - 140; y += 40) {
          for (let x = box.left + 40; x < box.right - 200; x += 40) {
            if (document.elementFromPoint(x, y) === pane) return { x, y };
          }
        }
        return null;
      });
      expect(panPoint, "pan starts on empty drawing space").not.toBeNull();
      const cardPosition = await page.locator(".react-flow__node").first().evaluate((card) => (card as HTMLElement).style.transform);
      const viewportBefore = await page.locator(".react-flow__viewport").getAttribute("style");
      await page.mouse.move(panPoint!.x, panPoint!.y);
      await page.mouse.down();
      await page.mouse.move(panPoint!.x + 180, panPoint!.y + 100, { steps: 8 });
      await page.mouse.up();
      await expect(page.locator(".react-flow__viewport")).not.toHaveAttribute("style", viewportBefore!);
      expect(await page.locator(".react-flow__node").first().evaluate((card) => (card as HTMLElement).style.transform)).toBe(cardPosition);
      await expectReservedControls(page);
      await page.screenshot({ path: join(evidence, `pan-${width}-${theme}.png`) });
      await page.getByRole("button", { name: "Whole map" }).click();
      await expect(page.locator(".canvas-actions")).not.toHaveAttribute("open");
      await trigger.click();
      await page.getByRole("button", { name: "Connections", exact: true }).click();
      await expect(page.getByTestId("connection-explorer")).toBeVisible();
      await expectReservedControls(page);
      await page.screenshot({ path: join(evidence, `dock-${width}-${theme}.png`) });
      await page.getByRole("button", { name: "Close connection explorer" }).click();
      await page.setViewportSize({ width: 760, height: 900 });
      await page.emulateMedia({ reducedMotion: "reduce" });
      await trigger.click();
      await aidButton.click();
      await expect(page.locator(".react-flow__minimap")).toHaveCount(0);
      await expect(page.locator(".react-flow__controls")).toHaveCount(0);
      await page.getByRole("button", { name: "Whole map", exact: true }).click();
      await page.getByRole("button", { name: "Read from start", exact: true }).click();
      await expect(page.getByRole("button", { name: "Minimap & zoom", exact: true })).toBeHidden();
      await trigger.click();
      await expectReservedControls(page);
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(760);
      await page.screenshot({ path: join(evidence, `narrow-open-${width}-${theme}.png`) });
    });
  }
}

test("Canvas tools supports keyboard opening, Escape, and focus return", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.goto("/");
  await expect(page.locator(".react-flow__controls")).toBeVisible();
  await page.getByTestId("template-graph-arch-video-platform").click();
  const trigger = page.getByRole("button", { name: "Canvas tools" });
  await trigger.focus();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("button", { name: "Whole map" })).toBeVisible();
  await expect(trigger).toHaveAttribute("aria-expanded", "true");
  await page.keyboard.press("Tab");
  await expect(page.getByRole("button", { name: "Arrange" })).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(page.locator(".canvas-actions")).not.toHaveAttribute("open");
  await expect(trigger).toHaveAttribute("aria-expanded", "false");
  await expect(trigger).toBeFocused();
});

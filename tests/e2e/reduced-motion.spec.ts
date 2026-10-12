import { loadWebServiceExample } from "./helpers/templates";
import { seekPlayback } from "./helpers/playback";
/**
 * The reduced-motion pass.
 *
 * Criterion 8: with motion reduced the surface stays complete. Nothing is hidden and nothing is missing —
 * the particles are drawn at the position the trace reports for this instant with no interpolation, the
 * scrubber still moves, and the drill-down and the timeline are exactly as they were.
 *
 * This spec explicitly emulates reduced motion and asserts that the media query matches.
 * Browser emulation does not establish actual device reduced-motion behavior.
 */

import { expect, test } from "@playwright/test";

test("keeps the whole surface readable without motion", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/");
  const reduced = await page.evaluate(() => window.matchMedia("(prefers-reduced-motion: reduce)").matches);
  expect(reduced).toBe(true);

  await loadWebServiceExample(page);
  await page.getByTestId("view-simulate").click();
  const apply = page.getByRole("button", { name: "Apply unverified" });
  await apply.waitFor({ state: "visible", timeout: 5000 }).catch(() => undefined);
  if (await apply.isVisible().catch(() => false)) {
    await apply.click();
  }
  await expect(page.getByTestId("overlay-run-badge")).toBeVisible({ timeout: 30_000 });

  // The drawing surface is present, and the figures are all still there as numbers.
  await expect(page.getByTestId("traffic-canvas")).toBeVisible();
  await seekPlayback(page, 500);
  await expect(page.getByTestId("transport-time")).toHaveText("500 ms");
  await expect(page.getByTestId("overlay-flying")).toContainText("in flight");

  await page.locator(".react-flow__node", { hasText: "Primary database" }).first().click();
  await expect(page.getByTestId("drill-panel")).toBeVisible();
  await expect(page.getByTestId("drill-live-queue")).toContainText("queue 4");

  // The timeline is a drawer now, reached from the command palette, and it is still complete at rest.
  await page.keyboard.press("/");
  await page.getByTestId("command-timeline").click();
  await expect(page.getByTestId("timeline-host").locator("canvas")).toBeVisible();
  await expect(page.getByTestId("timeline-facts")).toContainText("events");

  await page.screenshot({ path: "test-results/ui-003-reduced-motion-1440x900.png", fullPage: false });
});

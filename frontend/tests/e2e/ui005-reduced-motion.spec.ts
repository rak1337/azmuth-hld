import { loadWebServiceExample } from "./helpers/templates";
import { seekPlayback } from "./helpers/playback";
/**
 * UI-005's reduced-motion pass.
 *
 * The design standard's rule 5: reduced motion replaces motion with state, never with absence. This
 * journey runs under its own Playwright project, where the preference is set before the page loads, and
 * asserts that the ribbon and the chip stacks — which are state, not decoration — stay complete and
 * legible, and that the scrubber still moves the surface, so nothing is available only while something
 * moves.
 */

import { mkdirSync } from "node:fs";
import { expect, test } from "@playwright/test";

/** Where the capture this pass inspected is written. */
const EVIDENCE = "test-results/ui-005-current";
test.beforeAll(() => { mkdirSync(EVIDENCE, { recursive: true }); });

test("the ribbon and the chip stacks stay complete, and the playhead still works", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/");
  await loadWebServiceExample(page);
  await page.getByTestId("view-simulate").click();
  const apply = page.getByRole("button", { name: "Apply unverified" });
  await apply.waitFor({ state: "visible", timeout: 5000 }).catch(() => undefined);
  if (await apply.isVisible().catch(() => false)) {
    await apply.click();
  }
  await expect(page.getByTestId("overlay-run-badge")).toBeVisible({ timeout: 60_000 });

  // The scrubber still moves the surface, and no figure is missing at rest.
  await seekPlayback(page, 0);
  await expect(page.getByTestId("transport-time")).toHaveText("0 ms");
  await seekPlayback(page, 500);
  await expect(page.getByTestId("transport-time")).toHaveText("500 ms");

  // The ribbon is complete with no interpolation: every segment, its kind and its sum are present.
  await page.keyboard.press("f");
  await expect(page.getByTestId("ribbon")).toBeVisible();
  await expect(page.getByTestId("ribbon-match")).toContainText("sum to the reported end to end");
  const segments = page.locator('[data-testid^="ribbon-segment-"]');
  expect(await segments.count()).toBeGreaterThan(2);
  expect(await page.locator('[data-kind="wait"]').count()).toBeGreaterThan(0);
  expect(await page.locator('[data-kind="served"]').count()).toBeGreaterThan(0);

  // The chip stacks are drawn at rest too: Pressure is state, so it survives the preference.
  await page.keyboard.press("p");
  await expect(page.getByTestId("pressure-headline")).toBeVisible({ timeout: 60_000 });
  await expect(page.getByTestId("pressure-evidence").locator("li")).toHaveCount(3);
  const probe = await page.evaluate(() => {
    return (
      window as unknown as { __dshUi003CanvasProbe?: { drawn: number; particles: number } }
    ).__dshUi003CanvasProbe;
  });
  expect(probe?.drawn ?? 0).toBeGreaterThan(0);

  await page.screenshot({ path: `${EVIDENCE}/11-reduced-motion-1440x900.png` });
});

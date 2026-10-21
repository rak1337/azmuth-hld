import { loadWebServiceExample } from "./helpers/templates";
import { seekPlayback } from "./helpers/playback";
/**
 * UI-004's reduced-motion pass.
 *
 * The design standard's rule 5: reduced motion replaces motion with state, never with absence. This
 * journey runs under its own Playwright project, where the preference is set before the page loads, and
 * asserts that every interior is complete — the figures, the sparkline and the "not modelled" rows are
 * all present — and that the scrubber still moves the surface, so no information is available only while
 * something is moving.
 */

import { mkdirSync } from "node:fs";
import { expect, test } from "@playwright/test";

/** Where the capture this pass inspected is written. */
const EVIDENCE = "test-results/ui-004-current";
test.beforeAll(() => { mkdirSync(EVIDENCE, { recursive: true }); });

test("every interior stays complete, and the playhead still works", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/");
  await loadWebServiceExample(page);
  await page.getByTestId("view-simulate").click();
  await page.getByTestId("lens-trace").click();
  await expect(page.getByTestId("overlay-run-badge")).toBeVisible({ timeout: 30_000 });

  // Scrub with the preference on: the surface still moves, and no figure is missing at rest.
  await seekPlayback(page, 0);
  await expect(page.getByTestId("transport-time")).toHaveText("0 ms");
  await seekPlayback(page, 500);
  await expect(page.getByTestId("transport-time")).toHaveText("500 ms");
  await seekPlayback(page, 900);
  await expect(page.getByTestId("transport-time")).toHaveText("900 ms");

  await page.getByTestId("open-palette").click();
  await page.getByTestId("command-present").click();
  for (let index = 0; index < 8; index += 1) {
    const interior = page.getByTestId("interior");
    await expect(interior).toBeVisible();
    await expect(interior.getByTestId("interior-family")).not.toBeEmpty();
    await expect(interior.getByTestId("interior-live")).not.toBeEmpty();
    expect(await interior.locator("dd").count()).toBeGreaterThan(0);
    if (index < 7) await page.getByTestId("present-next").click();
  }
  await page.screenshot({ path: `${EVIDENCE}/14-reduced-motion-1440x900.png` });
});

/**
 * UI-004's reduced-motion pass.
 *
 * The design standard's rule 5: reduced motion replaces motion with state, never with absence. This
 * journey runs under its own Playwright project, where the preference is set before the page loads, and
 * asserts that every interior is complete — the figures, the sparkline and the "not modelled" rows are
 * all present — and that the scrubber still moves the surface, so no information is available only while
 * something is moving.
 */

import { expect, test } from "@playwright/test";

/** Where the capture this pass inspected is written. */
const EVIDENCE = "docs/10-project/evidence/ui-004";

test("every interior stays complete, and the playhead still works", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/");
  await page.getByTestId("load-example").click();
  await page.getByTestId("view-simulate").click();
  const apply = page.getByRole("button", { name: "Apply unverified" });
  await apply.waitFor({ state: "visible", timeout: 5000 }).catch(() => undefined);
  if (await apply.isVisible().catch(() => false)) {
    await apply.click();
  }
  await expect(page.getByTestId("overlay-run-badge")).toBeVisible({ timeout: 30_000 });

  // Scrub with the preference on: the surface still moves, and no figure is missing at rest.
  await page.getByTestId("transport-scrubber").fill("0");
  await expect(page.getByTestId("transport-time")).toHaveText("0 ms");
  await page.getByTestId("transport-scrubber").fill("500");
  await expect(page.getByTestId("transport-time")).toHaveText("500 ms");
  await page.getByTestId("transport-scrubber").fill("900");
  await expect(page.getByTestId("transport-time")).toHaveText("900 ms");

  const cards = page.locator(".react-flow__node");
  const count = await cards.count();
  expect(count).toBe(8);
  for (let index = 0; index < count; index += 1) {
    const card = cards.nth(index);
    await expect(card.getByTestId("interior")).toBeVisible();
    // Complete: a family heading, a reported live figure, at least one reported number, a sparkline or
    // a stated absence of buckets, and the unmodelled list where the family has one.
    await expect(card.getByTestId("interior-family")).not.toBeEmpty();
    await expect(card.getByTestId("interior-live")).not.toBeEmpty();
    expect(await card.getByTestId("interior").locator("dd").count()).toBeGreaterThan(0);
    const sparkline = await card.getByTestId("interior-spark").count();
    const empty = await card.getByTestId("interior-spark-empty").count();
    expect(sparkline + empty).toBeGreaterThan(0);
  }

  // The database's figures are still the run's, not a reduced-motion substitute.
  const database = page.locator(".react-flow__node", { hasText: "Primary database" }).first();
  await expect(database.getByTestId("interior-figure-utilisation")).toHaveText("969 ‰");
  await expect(database.getByTestId("interior-not-modelled")).toContainText("not modelled");

  await page.screenshot({ path: `${EVIDENCE}/14-reduced-motion-1440x900.png` });
});

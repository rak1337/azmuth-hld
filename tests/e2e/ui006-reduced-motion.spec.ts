import { expect, test, type Page } from "@playwright/test";

/**
 * The reduced-motion pass, under its own Playwright project where the preference is set before the page
 * loads — which is the only way to test it honestly, because the surface reads it at first paint.
 *
 * DESIGN_STANDARD rule 5: reduced motion **replaces motion with state**, not with absence. So the checks
 * here are that everything is still there and still means the same thing: every interior complete, the walk
 * walkable, the spotlight still applied, and every duration collapsed to zero rather than every state
 * removed.
 */

async function loadExample(page: Page): Promise<void> {
  await page.getByTestId("load-example").click();
  await page.getByTestId("view-simulate").click();
  await expect.poll(async () => await page.locator(".graph-node").count(), { timeout: 30_000 }).toBe(8);
  await expect.poll(async () => await page.locator(".interior__figure").count(), { timeout: 60_000 }).toBeGreaterThan(0);
}

/**
 * Opens the command palette, which is where UI-006's header tools live now.
 *
 * UI-005 removed the header cluster, so the presentation walk is entered through the palette's `present`
 * command rather than a header toggle. The walk itself, and the reduced-motion contract it keeps, are
 * unchanged.
 */
async function startPresenting(page: Page): Promise<void> {
  await page.getByTestId("open-palette").click();
  await expect(page.getByTestId("command-palette")).toBeVisible();
  await page.getByTestId("command-present").click();
  await expect(page.locator(".present")).toBeVisible();
}

test.describe("reduced motion", () => {
  test("keeps every interior complete and legible", async ({ page }) => {
    await page.goto("/");
    expect(await page.evaluate(() => matchMedia("(prefers-reduced-motion: reduce)").matches)).toBe(true);
    await loadExample(page);

    const interiors = await page.evaluate(() =>
      [...document.querySelectorAll(".graph-node")].map((card) => {
        const interior = card.querySelector(".interior");
        const figures = interior?.querySelectorAll(".interior__figure").length ?? 0;
        const missing = interior?.querySelectorAll(".interior__missing").length ?? 0;
        const declarations = [...(interior?.querySelectorAll("dt") ?? [])].map((element) => element.textContent ?? "");
        return {
          label: card.querySelector(".graph-node__label")?.textContent ?? null,
          family: interior?.querySelector(".interior__family")?.textContent ?? null,
          live: interior?.querySelector(".interior__live")?.textContent ?? null,
          figures,
          missing,
          declarations,
        };
      }),
    );

    expect(interiors).toHaveLength(8);
    for (const interior of interiors) {
      expect(interior.family, interior.label ?? "").not.toBeNull();
      expect(interior.live, interior.label ?? "").not.toBeNull();
      // A reported figure, or a stated absence of one — never an empty interior.
      expect(interior.figures + interior.missing, interior.label ?? "").toBeGreaterThan(0);
      for (const declaration of interior.declarations) {
        expect(declaration.trim().length, interior.label ?? "").toBeGreaterThan(2);
      }
    }
  });

  test("walks the document with the dimming intact and every duration collapsed", async ({ page }) => {
    await page.goto("/");
    await loadExample(page);
    await startPresenting(page);
    await expect(page.locator('.react-flow__node[data-spotlight="dimmed"]')).toHaveCount(7);

    // Motion is collapsed, not removed: the transition is still declared, at zero.
    const durations = await page.evaluate(() => {
      const dimmed = document.querySelector('.react-flow__node[data-spotlight="dimmed"]');
      const card = document.querySelector(".present");
      return {
        dimmed: dimmed === null ? null : getComputedStyle(dimmed).transitionDuration,
        panel: card === null ? null : getComputedStyle(card.querySelector(".present__body") ?? card).animationDuration,
        opacity: dimmed === null ? null : getComputedStyle(dimmed).opacity,
      };
    });
    expect(durations.dimmed).toBe("0s");
    expect(durations.panel).toBe("0s");
    // The state the motion would have carried is present without it.
    expect(Number(durations.opacity)).toBeLessThan(0.5);

    // The walk reads: title, ordinal, relationships, and the run's own figures.
    await expect(page.locator(".present__title")).toHaveText("Edge CDN");
    await expect(page.locator(".present__ordinal")).toHaveText("1 of 8");
    await expect(page.locator(".present__links li").first()).toContainText("Application tier");
    await expect(page.locator(".present .ui-badge", { hasText: "from the run" })).toBeVisible();
    await expect(page.locator(".present .interior__family")).toBeVisible();

    // And it still walks, forwards and by jump.
    await page.getByTestId("present-next").click();
    await expect(page.locator(".present__title")).toHaveText("Edge load balancer");
    await page.getByTestId("present-jump").selectOption("5");
    await expect(page.locator(".present__ordinal")).toHaveText("6 of 8");
    await page.keyboard.press("ArrowLeft");
    await expect(page.locator(".present__ordinal")).toHaveText("5 of 8");

    // Leaving restores the surface. The `aria-pressed` toggle is gone with the header; the card's own
    // absence is the state that survives, and the dimming is still removed.
    await page.keyboard.press("Escape");
    await expect(page.locator(".present")).toHaveCount(0);
    await expect(page.locator('.react-flow__node[data-spotlight="dimmed"]')).toHaveCount(0);
  });

  test("still reports the run it is showing, and its own playback clock", async ({ page }) => {
    await page.goto("/");
    await loadExample(page);
    // Rule 7: a truncated trace is labelled as truncated wherever it is rendered, motion or not.
    const overlay = await page.getByTestId("sim-overlay").textContent();
    expect(overlay).toMatch(/in system|completed/i);
    // The scrubber still moves the surface without any interpolation.
    const before = await page.getByTestId("transport-time").textContent();
    await page.keyboard.press("ArrowRight");
    await expect.poll(async () => await page.getByTestId("transport-time").textContent()).not.toBe(before);
  });

  test("switches theme without smearing, because a theme is a token swap", async ({ page }) => {
    await page.goto("/");
    await loadExample(page);
    await page.getByRole("button", { name: /theme|dark|light/i }).first().click();
    await expect(page.locator("html")).toHaveAttribute("data-theme", "light");
    // The canvas keeps every card and every interior across the flip.
    await expect(page.locator(".graph-node")).toHaveCount(8);
    await expect(page.locator(".interior__family").first()).toBeVisible();
  });
});

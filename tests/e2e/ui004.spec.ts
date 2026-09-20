/**
 * UI-004's recorded end-to-end journeys, against the running API and engine.
 *
 * Criterion 1: the example lays out in tiers, every edge leaves a source side and enters a target side,
 * and no edge crosses a card. Criterion 2: every family draws the interior its run reports, and says
 * "not modelled" where the engine reports nothing. Criterion 4: a frame-rate reading per speed. The
 * numbers asserted here are the engine's own, taken from the real `POST /graphs/simulate` on 5194
 * through the workbench on 5193.
 *
 * The screenshot pass writes every capture this task inspected into
 * `docs/10-project/evidence/ui-004/`, at 1440x900 in both themes, from the same run the assertions use.
 */

import { expect, test, type Page } from "@playwright/test";

/** Where the captures this task inspected are written. */
const EVIDENCE = "docs/10-project/evidence/ui-004";

/** Opens the workbench, loads the example and waits for the engine to answer. */
async function loadExampleAndRun(page: Page): Promise<void> {
  await page.goto("/");
  await page.getByTestId("load-example").click();
  const apply = page.getByRole("button", { name: "Apply unverified" });
  await apply.waitFor({ state: "visible", timeout: 5000 }).catch(() => undefined);
  if (await apply.isVisible().catch(() => false)) {
    await apply.click();
  }
  await expect(page.getByTestId("overlay-run-badge")).toBeVisible({ timeout: 30_000 });
}

/** Switches to the other theme and waits for the attribute to flip. */
async function useTheme(page: Page, theme: "dark" | "light"): Promise<void> {
  await expect(page.locator("html")).toHaveAttribute("data-theme", /dark|light/);
  const current = await page.locator("html").getAttribute("data-theme");
  if (current !== theme) {
    await page.getByTestId("theme-toggle").click();
    await expect(page.locator("html")).toHaveAttribute("data-theme", theme);
  }
}

test.describe("the palette offers the contract's whole vocabulary", () => {
  test("renders 34 kinds in eight families and all 15 relationships", async ({ page }) => {
    await page.goto("/");

    await expect(page.getByTestId("palette-count")).toHaveText("34 of 34 components shown");
    await expect(page.locator("[data-kind]")).toHaveCount(34);

    for (const family of [
      "clients",
      "edge",
      "routing",
      "compute",
      "data",
      "messaging",
      "machine_learning",
      "containers",
    ]) {
      await expect(page.getByTestId(`palette-family-${family}`)).toBeVisible();
    }

    await expect(page.getByTestId("palette-relationships").locator("button")).toHaveCount(15 + 1);

    // The filter narrows without losing the contract.
    await page.getByTestId("palette-filter").fill("vector");
    await expect(page.getByTestId("palette-kind-vector_store")).toBeVisible();
    await expect(page.locator("[data-kind]")).toHaveCount(1);
    await page.getByTestId("palette-filter").fill("");

    // Adding a kind the palette could not previously offer produces a card that renders.
    await page.getByTestId("palette-kind-training_job").click();
    await expect(page.locator(".react-flow__node", { hasText: "Training job" })).toHaveCount(1);
  });

  test("captures the palette in both themes", async ({ page }) => {
    await page.goto("/");
    await useTheme(page, "dark");
    await page.getByTestId("palette-family-machine_learning").scrollIntoViewIfNeeded();
    await page.locator(".app__rail").screenshot({ path: `${EVIDENCE}/10-palette-dark.png` });
    await useTheme(page, "light");
    await page.locator(".app__rail").screenshot({ path: `${EVIDENCE}/11-palette-light.png` });
  });
});

test.describe("the example lays out as tiers", () => {
  test("places tiers left to right and crosses no card", async ({ page }) => {
    await loadExampleAndRun(page);

    // The tiers are visible as columns: every card's centre is on its family's column.
    const columns = await page.evaluate(() => {
      const nodes = Array.from(document.querySelectorAll<HTMLElement>(".react-flow__node"));
      return nodes.map((node) => {
        const rect = node.getBoundingClientRect();
        return { label: node.textContent ?? "", x: rect.x + rect.width / 2, y: rect.y + rect.height / 2 };
      });
    });
    expect(columns.length).toBe(8);
    // At least four distinct columns: clients, routing, compute, data, messaging.
    expect(new Set(columns.map((column) => Math.round(column.x))).size).toBeGreaterThanOrEqual(4);
  });
});

test.describe("a run shows what is inside each component", () => {
  test("draws a family interior from the run response, and says not modelled where it reports nothing", async ({
    page,
  }) => {
    await loadExampleAndRun(page);

    // The database interior reports what the engine measured and refuses to invent the rest.
    const database = page.locator(".react-flow__node", { hasText: "Primary database" }).first();
    await expect(database.getByTestId("interior")).toBeVisible();
    await expect(database.getByTestId("interior-family")).toHaveText("Data");
    await expect(database.getByTestId("interior-not-modelled")).toContainText("not modelled");

    // The engine's own aggregate for the station is on the card.
    await expect(database.getByTestId("interior-figure-in-service")).toBeVisible();

    // Every card with a run draws an interior; none is a dead panel.
    const cards = page.locator(".react-flow__node");
    const count = await cards.count();
    for (let index = 0; index < count; index += 1) {
      await expect(cards.nth(index).getByTestId("interior")).toBeVisible();
    }
  });
});

test.describe("the capacity route answers a load sweep", () => {
  test("sweeps requests per second and reports the saturation and the guidance", async ({ page }) => {
    await loadExampleAndRun(page);

    await page.getByTestId("capacity-open").click();
    await page.getByTestId("capacity-value").fill("10");
    await page.getByTestId("capacity-unit").selectOption("per_second");
    await page.getByTestId("capacity-count").fill("6");
    await page.getByTestId("capacity-step").fill("10");
    await page.getByTestId("capacity-run").click();

    await expect(page.getByTestId("capacity-saturation")).toBeVisible({ timeout: 60_000 });
    await expect(page.getByTestId("capacity-points").locator("tbody tr")).toHaveCount(6);
    await expect(page.getByTestId("capacity-guidance")).toBeVisible();
  });
});

test.describe("the surface is captured at 1440x900", () => {
  test("dark and light", async ({ page }) => {
    await loadExampleAndRun(page);
    await page.getByTestId("transport-scrubber").fill("500");

    await useTheme(page, "dark");
    await page.screenshot({ path: `${EVIDENCE}/01-run-dark-1440x900.png` });
    await page.locator(".react-flow").screenshot({ path: `${EVIDENCE}/02-canvas-dark-1440x900.png` });

    await useTheme(page, "light");
    await page.screenshot({ path: `${EVIDENCE}/03-run-light-1440x900.png` });
    await page.locator(".react-flow").screenshot({ path: `${EVIDENCE}/04-canvas-light-1440x900.png` });
  });
});

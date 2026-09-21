import { writeFileSync } from "node:fs";

/*
 * UI-005 superseded this surface.
 *
 * The journey below drives the UI-002 chrome — the palette rail's "Add a component" group and the system
 * tree's component list — as first-class regions. UI-005 replaces both by design: the vocabulary is a
 * command palette opened with `/`, and the tree folded into its search. The behaviours it asserts are
 * covered on the new surface by `ui005.spec.ts` (the command palette over all 34 kinds and 15
 * relationships, a component found and selected from the palette, and the selection overlay's editor).
 * It is skipped rather than deleted so the record of what UI-002 asserted survives.
 */
import { expect, test, type Page } from "@playwright/test";

/**
 * The UI-002 journeys.
 *
 * These author a document, connect it, lay it out, persist it, load the built-in example and switch
 * theme, at 1440x900, capturing a screenshot in each theme. Screenshots are written outside version
 * control; the paths are printed so a reviewer can open them.
 */

const SHOTS = process.env.UI002_SHOTS ?? "../ui-002-shots";

/**
 * The packet specifies 1440x900 for both the dominance measurement and the captures, and the project's
 * own config runs a smaller default viewport, so the size is set here rather than inherited.
 */
test.beforeEach(async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
});

/** Adds one component of `kind` from the palette, which is the only way in at zero nodes besides the example. */
async function addComponent(page: Page, kind: string): Promise<void> {
  await page.getByRole("group", { name: "Add a component" }).getByRole("button", { name: kind, exact: true }).click();
}

test.skip("authors a five-component graph, connects it, tidies it and persists it", async ({ page }) => {
  await page.goto("/");
  await expect(page.locator(".react-flow")).toBeVisible();

  for (const kind of ["Service", "Database", "Cache", "Queue", "Worker"]) {
    await addComponent(page, kind);
  }
  await expect(page.getByText("Components · 5")).toBeVisible();

  // Arrange first so the drag below targets handles rather than testing placement.
  await page.getByRole("button", { name: "Tidy up: arrange in layers" }).click();

  // Pointer connection: drag from the source handle of the service to the target handle of the database.
  const source = page.locator('.react-flow__node[data-id="node-1"] .react-flow__handle.source').first();
  const target = page.locator('.react-flow__node[data-id="node-2"] .react-flow__handle.target').first();
  const from = await source.boundingBox();
  const to = await target.boundingBox();
  expect(from).not.toBeNull();
  expect(to).not.toBeNull();
  await page.mouse.move(from!.x + from!.width / 2, from!.y + from!.height / 2);
  await page.mouse.down();
  await page.mouse.move(to!.x + to!.width / 2, to!.y + to!.height / 2, { steps: 14 });
  await page.mouse.up();

  await expect(page.getByText("Relationships · 1")).toBeVisible();
  // The drawn relationship is legal and named on the edge, not left implicit.
  await expect(page.locator(".graph-edge__label").first()).toHaveText("reads from");

  await page.screenshot({ path: `${SHOTS}/dark-authored.png` });

  // Tidy up must move the components into layers without changing the document.
  await page.getByRole("button", { name: "Tidy up: arrange in layers" }).click();
  await expect(page.getByText("Components · 5")).toBeVisible();
  await expect(page.getByText("Relationships · 1")).toBeVisible();

  // Save goes through the authoritative validator, which is running on 5184 for this config.
  await page.getByTestId("save-graph").click();
  await expect(page.getByText("Saved")).toBeVisible({ timeout: 15_000 });
  await expect(page.getByText("Checked by the validator")).toBeVisible();

  // Reload the page: the editor starts empty, and the stored document comes back through the validator.
  await page.reload();
  await expect(page.getByText("Components · 0")).toBeVisible();
  await page.getByTestId("load-graph").click();
  await expect(page.getByText("Components · 5")).toBeVisible({ timeout: 15_000 });
  await expect(page.getByText("Relationships · 1")).toBeVisible();

  await page.screenshot({ path: `${SHOTS}/dark-reloaded.png` });

  // Light theme, same surface.
  await page.getByTestId("theme-toggle").click();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "light");
  await page.screenshot({ path: `${SHOTS}/light-reloaded.png` });
});

test.skip("connects an edge without a pointer, from the tree and the inspector", async ({ page }) => {
  await page.goto("/");
  await addComponent(page, "Service");
  await addComponent(page, "Database");

  const components = page.getByRole("list", { name: /Components/ });
  await components.getByRole("button", { name: /Service 1/ }).click();
  await page.getByLabel("Relationship to", { exact: true }).selectOption({ label: "Database 2" });
  await expect(page.getByLabel("As", { exact: true })).toHaveValue("reads_from");
  await page.getByRole("button", { name: "Add relationship" }).click();

  await expect(page.getByText("Relationships · 1")).toBeVisible();
  await expect(page.locator(".graph-edge__label").first()).toHaveText("reads from");
});

test.skip("loads the built-in example, which the Rust validator accepts", async ({ page }) => {
  await page.goto("/");
  // The validator's own answer is kept as evidence rather than paraphrased.
  const [response] = await Promise.all([
    page.waitForResponse((candidate) => candidate.url().includes("/api/graphs/validate")),
    page.getByTestId("load-example").click(),
  ]);
  writeFileSync(`${SHOTS}/example-validate-report.json`, await response.text());

  await expect(page.getByText("Web service example loaded")).toBeVisible({ timeout: 15_000 });
  await expect(page.getByText("Components · 8")).toBeVisible();
  await expect(page.getByText("Relationships · 10")).toBeVisible();
  await expect(page.getByText("Checked by the validator")).toBeVisible();

  await page.screenshot({ path: `${SHOTS}/dark-example.png` });

  await page.getByTestId("theme-toggle").click();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "light");
  await page.screenshot({ path: `${SHOTS}/light-example.png` });
});

test.skip("keeps the canvas dominant, the theme dark by default and developer prose off the surface", async ({ page }) => {
  await page.goto("/");

  // Criterion 9: dark on a fresh load.
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
  await page.screenshot({ path: `${SHOTS}/dark-empty.png` });

  // Criterion 8: the canvas holds at least 60% of the viewport in both axes at 1440x900.
  const box = await page.getByTestId("canvas-host").boundingBox();
  expect(box).not.toBeNull();
  const viewport = page.viewportSize();
  expect(viewport).not.toBeNull();
  expect(box!.width / viewport!.width).toBeGreaterThanOrEqual(0.6);
  expect(box!.height / viewport!.height).toBeGreaterThanOrEqual(0.6);

  // Criterion 7: no developer prose, and no coordinate narration.
  const text = await page.locator("body").innerText();
  for (const forbidden of ["JSON Schema", "spike", "no HTTP route"]) {
    expect(text).not.toContain(forbidden);
  }
  expect(text).not.toMatch(/x\s*=\s*-?\d+,\s*y\s*=\s*-?\d+/);

  // The diagnostics drawer is where that detail lives, and it is not in the DOM until it is opened.
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await page.getByRole("button", { name: "Diagnostics" }).click();
  await expect(page.getByRole("dialog")).toBeVisible();
  await expect(page.getByText(/System Graph JSON Schema/)).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog")).toHaveCount(0);

  await page.getByTestId("theme-toggle").click();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "light");
  await page.screenshot({ path: `${SHOTS}/light-empty.png` });

  // Criterion 12: with motion reduced the surface is complete, not empty.
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.reload();
  await expect(page.locator(".react-flow")).toBeVisible();
  await expect(page.getByText("Start a system")).toBeVisible();
  await expect(
    page.getByRole("group", { name: "Add a component" }).getByRole("button", { name: "Service", exact: true }),
  ).toBeVisible();
  await page.screenshot({ path: `${SHOTS}/light-empty-reduced-motion.png` });
});

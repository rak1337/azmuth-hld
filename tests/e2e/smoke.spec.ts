import { expect, test } from "@playwright/test";

/**
 * BOOT-001/UI-001 smoke journey.
 *
 * Both servers are real: Playwright starts the Rust API and the Vite dev server from
 * playwright.config.ts, and the health assertion only passes if the browser reached the API through
 * the dev proxy.
 *
 * The shell is no longer four placeholder panes. It is a real editor that starts with no graph, so
 * the empty regions are genuine empty states of working regions rather than stand-ins for missing
 * features. Adding a node must fill the tree, the canvas and the inspector.
 */
test("workbench shell renders the real regions with explicit empty states and no console errors", async ({
  page,
}) => {
  const consoleErrors: string[] = [];
  page.on("console", (message) => {
    if (message.type() === "error") {
      consoleErrors.push(message.text());
    }
  });
  page.on("pageerror", (error) => consoleErrors.push(error.message));

  await page.goto("/");

  await expect(page.getByRole("heading", { level: 1, name: "Azmuth HLD" })).toBeVisible();
  for (const heading of ["System tree", "Canvas", "Inspector", "Causal timeline", "Status"]) {
    await expect(page.getByRole("heading", { name: heading })).toBeVisible();
  }

  // A fresh editor holds no graph, and every empty region says so in text.
  await expect(page.getByText("Empty. No nodes in the graph yet.")).toBeVisible();
  await expect(page.getByText(/^Empty\. No nodes to draw/)).toBeVisible();
  await expect(page.getByText(/^Empty\. Select a node/)).toBeVisible();
  await expect(page.getByText(/^Empty\. No simulation has run/)).toBeVisible();

  await expect(page.getByRole("status", { name: "API health" })).toContainText(
    "API reached: azmuth-hld-api",
    { timeout: 20_000 },
  );

  // The regions are real editors: adding a node populates three of them.
  await page.getByRole("button", { name: "Add node" }).click();
  await expect(page.getByRole("treeitem", { name: /Service 1/ })).toBeVisible();
  await expect(page.getByTestId("graph-canvas")).toBeVisible();
  await expect(page.locator(".react-flow__node")).toHaveCount(1);
  await expect(page.getByRole("status", { name: "Workbench status" })).toContainText(
    "Added a Service node",
  );

  expect(consoleErrors).toEqual([]);
});

test("the toolbar and the primary control are reachable and operable by keyboard", async ({ page }) => {
  await page.goto("/");

  await page.keyboard.press("Tab");
  await expect(page.getByLabel("New node kind")).toBeFocused();

  await page.keyboard.press("Tab");
  await expect(page.getByRole("button", { name: "Add node" })).toBeFocused();

  // The primary health control is still keyboard operable.
  const recheck = page.getByRole("button", { name: "Recheck API" });
  await recheck.focus();
  await expect(recheck).toBeFocused();

  await page.keyboard.press("Enter");
  await expect(page.getByRole("status", { name: "API health" })).toContainText(
    "API reached: azmuth-hld-api",
    { timeout: 20_000 },
  );
});

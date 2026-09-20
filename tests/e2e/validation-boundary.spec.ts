import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

import { expect, test, type Page } from "@playwright/test";

/**
 * Browser journeys for the semantic validation boundary (GRAPH-002).
 *
 * These are the cross-process evidence the Codex review asked for: the bytes a browser sends are the
 * committed fixture bytes, and the verdict asserted here is produced by the real Rust validator over
 * the real route. A verdict the browser invents locally could not satisfy these assertions.
 */

function fixture(kind: string, name: string): unknown {
  const path = fileURLToPath(
    new URL(`../../packages/contracts/fixtures/${kind}/${name}`, import.meta.url),
  );
  return JSON.parse(readFileSync(path, "utf8")) as unknown;
}

async function storeGraph(page: Page, graph: unknown): Promise<void> {
  await page.evaluate((value) => {
    window.localStorage.setItem("azmuth-hld.system-graph.0.1.0", JSON.stringify(value));
  }, graph);
}

async function pressEnter(page: Page, name: string): Promise<void> {
  const button = page.getByRole("button", { name });
  await button.focus();
  await expect(button).toBeFocused();
  await page.keyboard.press("Enter");
}

test("a document only Rust can reject is refused across the boundary", async ({ page }) => {
  await page.goto("/");
  // `duplicate_id` passes the committed JSON Schema: only the Rust validator can reject it.
  await storeGraph(page, fixture("invalid", "validate__duplicate_id.json"));

  await pressEnter(page, "Load");

  const status = page.getByLabel("Workbench status");
  await expect(status).toContainText("Load refused", { timeout: 15_000 });
  await expect(status).toContainText("DUPLICATE_ID");
  await expect(status).toContainText("/nodes/1/id");
  // The rejected document was not applied.
  await expect(page.getByText(/Empty\. No nodes in the graph yet/)).toBeVisible();
});

test("a valid document is accepted by the boundary and then loaded", async ({ page }) => {
  await page.goto("/");
  await storeGraph(page, fixture("valid", "minimal.json"));

  await pressEnter(page, "Load");

  const status = page.getByLabel("Workbench status");
  await expect(status).toContainText("authoritative validator accepted", { timeout: 15_000 });
  await expect(page.getByRole("treeitem", { name: /Public API/ })).toBeVisible();
});

test("an unreachable validator is never treated as acceptance", async ({ page }) => {
  // Simulate the boundary being down without touching any other request.
  await page.route("**/api/graphs/validate", (route) => route.abort());
  await page.goto("/");
  await storeGraph(page, fixture("valid", "minimal.json"));

  await pressEnter(page, "Load");

  const status = page.getByLabel("Workbench status");
  await expect(status).toContainText("NOT verified", { timeout: 15_000 });
  // Unknown is not acceptance: the document was not applied.
  await expect(page.getByText(/Empty\. No nodes in the graph yet/)).toBeVisible();
  await expect(page.getByRole("alert")).toContainText("Semantic rules were NOT verified");

  // The user may still choose to proceed, and the result is labelled as unverified.
  await pressEnter(page, "Load without semantic verification");
  await expect(status).toContainText("WITHOUT semantic verification");
  await expect(page.getByRole("treeitem", { name: /Public API/ })).toBeVisible();
});

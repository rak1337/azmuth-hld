import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

import { expect, test, type Page } from "@playwright/test";

/**
 * Browser regressions for Codex review findings R04, R05 and R06.
 *
 * These exercise the triggers the reviewer reproduced in Chromium: a container deletion, a kind change
 * that would break the relationship matrix, and an unsubmitted kind draft leaking between nodes.
 */

/** Focuses a named button and activates it from the keyboard. No pointer events are used. */
async function pressEnter(page: Page, name: string): Promise<void> {
  const button = page.getByRole("button", { name });
  await button.focus();
  await expect(button).toBeFocused();
  await page.keyboard.press("Enter");
}

/** Writes a document into the storage the Load control reads. */
async function storeGraph(page: Page, graph: unknown): Promise<void> {
  await page.evaluate((value) => {
    window.localStorage.setItem("azmuth-hld.system-graph.0.1.0", JSON.stringify(value));
  }, graph);
}

function validFixture(name: string): unknown {
  const path = fileURLToPath(
    new URL(`../../packages/contracts/fixtures/valid/${name}`, import.meta.url),
  );
  return JSON.parse(readFileSync(path, "utf8")) as unknown;
}

test("R04 deleting a node that contains others is refused and nothing changes", async ({ page }) => {
  await page.goto("/");
  await storeGraph(page, validFixture("hierarchy.json"));
  await pressEnter(page, "Load");

  const container = page.getByRole("treeitem", { name: /Public API/ });
  await container.focus();
  await page.keyboard.press("Enter");
  await expect(container).toHaveAttribute("aria-selected", "true");

  await pressEnter(page, "Delete node");

  await expect(page.getByRole("alert")).toContainText("MissingParent");
  // The container and both contained nodes are still there.
  await expect(container).toBeVisible();
  await expect(page.getByRole("treeitem", { name: /Indexer/ })).toBeVisible();
  await expect(page.getByRole("treeitem", { name: /Session cache/ })).toBeVisible();
});

test("R05 a kind change that would break the relationship matrix is refused", async ({ page }) => {
  await page.goto("/");
  await storeGraph(page, {
    schema_version: "0.1.0",
    graph_id: "graph-r05",
    revision: "rev-0001",
    nodes: [
      { id: "svc-a", kind: "service", label: "Alpha", configuration: {} },
      { id: "svc-b", kind: "service", label: "Beta", configuration: {} },
    ],
    edges: [{ id: "e-a-b", source: "svc-a", target: "svc-b", relationship: "calls" }],
    provenance: {},
  });
  await pressEnter(page, "Load");

  const target = page.getByRole("treeitem", { name: /Beta/ });
  await target.focus();
  await page.keyboard.press("Enter");
  await expect(page.locator("#inspector-kind")).toHaveValue("service");

  await page.locator("#inspector-kind").selectOption("queue");
  await pressEnter(page, "Change kind");

  await expect(page.getByRole("alert")).toContainText("permitted matrix");
  // The node is unchanged and its relationships were not reinterpreted.
  await expect(page.locator("#inspector-kind")).toHaveValue("service");
  await expect(page.getByText(/Kind:/)).toContainText("Service");
});

test("R06 an unsubmitted kind draft cannot leak to another node", async ({ page }) => {
  await page.goto("/");

  // Node A, a service, becomes selected.
  await page.getByLabel("New node kind").selectOption("service");
  await pressEnter(page, "Add node");
  await expect(page.locator("#inspector-kind")).toHaveValue("service");

  // Choose Queue for A but deliberately do not submit it.
  await page.locator("#inspector-kind").selectOption("queue");
  await expect(page.locator("#inspector-kind")).toHaveValue("queue");

  // Node B is added and becomes the selection.
  await pressEnter(page, "Add node");
  await expect(page.getByText(/Node id:/)).toContainText("node-2");

  // B's control must show B's real kind, not A's unsubmitted draft.
  await expect(page.locator("#inspector-kind")).toHaveValue("service");

  // Submitting must not apply A's draft to B.
  await pressEnter(page, "Change kind");
  await expect(page.locator("#inspector-kind")).toHaveValue("service");
  await expect(page.getByText(/Kind:/)).toContainText("Service");
});

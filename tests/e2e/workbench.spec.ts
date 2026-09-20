import { expect, test, type Page } from "@playwright/test";

/**
 * UI-001 workbench journey, driven without any pointer input.
 *
 * Every control is activated by focusing it and pressing Enter, and the graph is edited through the
 * accessible system tree and the inspector. The canvas is never clicked or dragged here: the tree is
 * the accessible path to the same graph.
 */

/** Focuses a named button and activates it from the keyboard. No pointer events are used. */
async function pressEnter(page: Page, name: string): Promise<void> {
  const button = page.getByRole("button", { name });
  await button.focus();
  await expect(button).toBeFocused();
  await page.keyboard.press("Enter");
}

test("keyboard-only add, select, rename, delete, undo, redo, save and load", async ({ page }) => {
  const consoleErrors: string[] = [];
  page.on("console", (message) => {
    if (message.type() === "error") {
      consoleErrors.push(message.text());
    }
  });
  page.on("pageerror", (error) => consoleErrors.push(error.message));

  await page.goto("/");

  // 1. Add a node of a chosen kind from the toolbar.
  await page.getByLabel("New node kind").selectOption("queue");
  await pressEnter(page, "Add node");
  await expect(page.getByRole("treeitem", { name: /Queue 1/ })).toBeVisible();

  // 2. Select it from the tree with the keyboard, then confirm the inspector follows.
  const item = page.getByRole("treeitem", { name: /Queue 1/ });
  await item.focus();
  await page.keyboard.press("Enter");
  await expect(item).toHaveAttribute("aria-selected", "true");
  await expect(page.getByText(/Node id:/)).toContainText("node-1");

  // 3. Rename it in the inspector.
  await page.getByLabel("Label").fill("Renamed queue");
  await pressEnter(page, "Rename node");
  await expect(page.getByRole("treeitem", { name: /Renamed queue/ })).toBeVisible();
  await expect(page.getByRole("status", { name: "Workbench status" })).toContainText(
    "Renamed node-1",
  );

  // 4. Delete it and assert focus lands somewhere sensible: the accessible tree.
  await pressEnter(page, "Delete node");
  await expect(page.getByRole("tree")).toBeFocused();
  await expect(page.getByRole("treeitem")).toHaveCount(0);
  await expect(page.getByText("Empty. No nodes in the graph yet.")).toBeVisible();

  // 5. Undo restores it, redo deletes it again.
  await pressEnter(page, "Undo");
  await expect(page.getByRole("treeitem", { name: /Renamed queue/ })).toBeVisible();

  await pressEnter(page, "Redo");
  await expect(page.getByRole("treeitem")).toHaveCount(0);

  // Undo once more so the saved document is the renamed node rather than an empty graph; this makes
  // the reload-and-load assertion below meaningful.
  await pressEnter(page, "Undo");
  await expect(page.getByRole("treeitem", { name: /Renamed queue/ })).toBeVisible();

  // 6. Save, reload the page and load the saved document back.
  await pressEnter(page, "Save");
  await expect(page.getByRole("status", { name: "Workbench status" })).toContainText(
    "Saved 1 nodes and 0 edges",
  );

  await page.reload();
  await expect(page.getByText("Empty. No nodes in the graph yet.")).toBeVisible();

  await pressEnter(page, "Load");
  await expect(page.getByRole("status", { name: "Workbench status" })).toContainText(
    "Loaded 1 nodes and 0 edges",
  );
  await expect(page.getByRole("treeitem", { name: /Renamed queue/ })).toBeVisible();
  await expect(page.locator(".react-flow__node")).toHaveCount(1);

  expect(consoleErrors).toEqual([]);
});

test("a corrupted stored document is refused instead of half-loaded", async ({ page }) => {
  await page.goto("/");
  await page.evaluate(() => {
    window.localStorage.setItem("azmuth-hld.system-graph.0.1.0", "{ not json");
  });
  await page.reload();

  await pressEnter(page, "Load");

  await expect(page.getByRole("status", { name: "Workbench status" })).toContainText(
    "Load failed. The editor is unchanged.",
  );
  await expect(page.getByText("Empty. No nodes in the graph yet.")).toBeVisible();
  await expect(page.getByRole("treeitem")).toHaveCount(0);
});

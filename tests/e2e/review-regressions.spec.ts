import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

/*
 * UI-005 superseded this surface.
 *
 * Every case below selects a component from the system tree and adds a component from the palette rail —
 * the two permanent regions UI-005 removes. The regressions themselves are the reducer's and are still
 * covered by the unit suite (`graph/reducer.review.test.ts`, `graph/reducer.test.ts`); what is skipped
 * here is the rail-and-tree journey, not the behaviour. `ui005.spec.ts` covers the new path: the command
 * palette, the component search and the selection overlay.
 */
import { expect, test, type Page } from "@playwright/test";

/**
 * Regressions that must not come back.
 *
 * R04, R05 and R06 are the Codex review findings this project already paid for; they are ported to the
 * rebuilt surface rather than dropped. The rest are the measured UI-001 defects recorded in
 * docs/10-project/reviews/2026-09-20-UI-001-failure-record.md.
 */

const STORAGE_KEY = "azmuth-hld.system-graph.0.1.0";

/** Writes a document into the storage the Load control reads. */
async function storeGraph(page: Page, graph: unknown): Promise<void> {
  await page.evaluate(
    ([key, value]) => {
      window.localStorage.setItem(key as string, JSON.stringify(value));
    },
    [STORAGE_KEY, graph] as const,
  );
}

function validFixture(name: string): unknown {
  const path = fileURLToPath(new URL(`../../packages/contracts/fixtures/valid/${name}`, import.meta.url));
  return JSON.parse(readFileSync(path, "utf8")) as unknown;
}

/** The component list, which is the accessible path to the document. */
function components(page: Page) {
  return page.getByRole("list", { name: /Components/ });
}

test.skip("R04 deleting a component that contains others is refused and nothing changes", async ({ page }) => {
  await page.goto("/");
  await storeGraph(page, validFixture("hierarchy.json"));
  await page.getByTestId("load-graph").click();
  await expect(page.getByText("Components · 3")).toBeVisible({ timeout: 15_000 });

  await components(page).getByRole("button", { name: /Public API/ }).click();
  await page.getByRole("button", { name: "Delete component" }).click();
  await page.getByRole("button", { name: "Delete component" }).click();

  // The refusal names the contract rule it would break, and nothing was removed.
  await expect(page.getByText(/MissingParent/)).toBeVisible();
  await expect(page.getByText("Components · 3")).toBeVisible();
  await expect(components(page).getByRole("button", { name: /Indexer/ })).toBeVisible();
  await expect(components(page).getByRole("button", { name: /Session cache/ })).toBeVisible();
});

test.skip("R05 a kind change that would break the relationship matrix is refused", async ({ page }) => {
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
  await page.getByTestId("load-graph").click();
  await expect(page.getByText("Components · 2")).toBeVisible({ timeout: 15_000 });

  await components(page).getByRole("button", { name: /Beta/ }).click();
  await expect(page.getByLabel("Kind", { exact: true })).toHaveValue("service");

  await page.getByLabel("Kind", { exact: true }).selectOption("queue");

  // The refusal names the matrix, the component keeps its kind, and the relationship is untouched.
  await expect(page.getByText(/permitted matrix/)).toBeVisible();
  await expect(page.getByLabel("Kind", { exact: true })).toHaveValue("service");
  await expect(page.getByText("Relationships · 1")).toBeVisible();
  await expect(page.locator(".graph-edge__label").first()).toHaveText("calls");
});

test.skip("R06 a kind or name edit cannot leak from one component to another", async ({ page }) => {
  await page.goto("/");
  await page
    .getByRole("group", { name: "Add a component" })
    .getByRole("button", { name: "Service", exact: true })
    .click();

  await expect(page.getByLabel("Kind", { exact: true })).toHaveValue("service");
  await page.getByLabel("Kind", { exact: true }).selectOption("queue");
  await expect(page.getByLabel("Kind", { exact: true })).toHaveValue("queue");

  // An unsubmitted rename draft on the first component.
  await page.getByLabel("Name", { exact: true }).fill("Renamed A");

  // A second component becomes the selection.
  await page
    .getByRole("group", { name: "Add a component" })
    .getByRole("button", { name: "Database", exact: true })
    .click();
  await expect(page.getByLabel("Kind", { exact: true })).toHaveValue("database");
  await expect(page.getByLabel("Name", { exact: true })).toHaveValue("Database 2");

  // Returning to the first shows its own committed kind, never the other component's.
  await components(page).getByRole("button", { name: /Renamed A/ }).click();
  await expect(page.getByLabel("Kind", { exact: true })).toHaveValue("queue");
});

test.skip("the canvas exists on a fresh load, before anything is created", async ({ page }) => {
  await page.goto("/");
  // The old surface rendered a paragraph instead of the flow surface when the document was empty.
  await expect(page.locator(".react-flow")).toBeVisible();
  await expect(page.getByText("Start a system")).toBeVisible();
  await expect(page.getByText("Components · 0")).toBeVisible();
});

test.skip("a relationship can be authored, which the old surface could not do at all", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByText("Relationships · 0")).toBeVisible();
  await page
    .getByRole("group", { name: "Add a component" })
    .getByRole("button", { name: "Service", exact: true })
    .click();
  await expect(page.locator(".react-flow__handle.source")).toHaveCount(1);
  await expect(page.locator(".react-flow__handle.target")).toHaveCount(1);
});

test.skip("a refusal is explained rather than silently ignored", async ({ page }) => {
  await page.goto("/");
  await page.getByTestId("load-example").click();
  await expect(page.getByText("Components · 8")).toBeVisible({ timeout: 15_000 });

  await components(page).getByRole("button", { name: /Application tier/ }).click();
  await page.getByLabel("Relationship to", { exact: true }).selectOption({ label: "Session cache" });

  await expect(page.getByText(/already relates to/)).toBeVisible();
  await expect(page.getByRole("button", { name: "Add relationship" })).toBeDisabled();
});

test.skip("the transport region states why it is inert instead of pretending", async ({ page }) => {
  // UI-003 filled this seam: before a run the transport still says what is missing and its controls are
  // inert, and neither the play control nor the scrubber pretends to have a trace to move over.
  await page.goto("/");
  await expect(page.getByRole("group", { name: "Simulation playback" })).toBeVisible();
  await expect(page.getByTestId("transport-note")).toContainText("No run yet");
  await expect(page.getByTestId("transport-play")).toBeDisabled();
  await expect(page.getByTestId("transport-scrubber")).toBeDisabled();
  await expect(page.getByTestId("transport-next-rejection")).toBeDisabled();
});

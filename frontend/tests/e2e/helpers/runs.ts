import { expect, type Page } from "@playwright/test";

import { loadWebServiceExample } from "./templates";

/** Opens the workbench, loads the example and waits for the engine to answer. */
export async function loadExampleAndRun(page: Page): Promise<void> {
  await page.goto("/");
  await expect(page.getByTestId("canvas-host")).toBeVisible();
  await loadWebServiceExample(page);
  await page.getByTestId("view-simulate").click();
  await page.getByTestId("lens-trace").click();
  await expect(page.getByTestId("overlay-run-badge")).toBeVisible({ timeout: 60_000 });
}

/** Opens the run panel drawer, which is where the engine's own figures are read. */
export async function openRunPanel(page: Page): Promise<void> {
  await expect(page.getByTestId("canvas-host")).toBeVisible();
  await page.getByTestId("view-simulate").click();
  await page.getByTestId("lens-trace").click();
  await page.getByTestId("open-run").click();
  await expect(page.getByTestId("run-panel")).toBeVisible();
}

/** The canvas card for a component, by the label it shows. */
export function canvasNode(page: Page, label: string) {
  return page.locator(".react-flow__node", { hasText: label }).first();
}

import { selectReferenceTemplate } from "./helpers/templates";
import { expect, test } from "@playwright/test";
import { mkdirSync } from "node:fs";
import { join } from "node:path";

const evidence = join(process.cwd(), "test-results", "ui-020");
const dockEvidence = join(process.cwd(), "test-results", "ui-022");
const hierarchyEvidence = join(process.cwd(), "test-results", "ui-021");
test.beforeAll(() => {
  mkdirSync(dockEvidence, { recursive: true });
  mkdirSync(evidence, { recursive: true });
  mkdirSync(hierarchyEvidence, { recursive: true });
});

async function camera(page: import("@playwright/test").Page) {
  return page.getByTestId("canvas-surface").evaluate((surface) => {
    const viewport = surface.querySelector(".react-flow__viewport")!;
    const matrix = new DOMMatrix(getComputedStyle(viewport).transform);
    return { zoom: matrix.a, x: (surface.clientWidth / 2 - matrix.e) / matrix.a, y: (surface.clientHeight / 2 - matrix.f) / matrix.a };
  });
}

async function expectDock(page: import("@playwright/test").Page, stacked = false) {
  const map = (await page.getByTestId("canvas-surface").boundingBox())!;
  const rail = (await page.getByTestId("connection-explorer").boundingBox())!;
  expect(map.width).toBeGreaterThan(300);
  expect(map.height).toBeGreaterThanOrEqual(200);
  if (stacked) expect(map.y + map.height).toBeLessThanOrEqual(rail.y + 1);
  else expect(map.x + map.width).toBeLessThanOrEqual(rail.x + 1);
  const toolbar = (await page.getByTestId("canvas-toolbar").boundingBox())!;
  expect(toolbar.y + toolbar.height).toBeLessThanOrEqual(map.y + 1);
  const minimap = (await page.locator(".react-flow__minimap").boundingBox())!;
  expect(minimap.x).toBeGreaterThanOrEqual(map.x);
  expect(minimap.x + minimap.width).toBeLessThanOrEqual(map.x + map.width + 1);
  expect(minimap.y + minimap.height).toBeLessThanOrEqual(map.y + map.height + 1);
}

for (const viewport of [{ width: 1440, height: 900 }, { width: 1280, height: 720 }]) {
  test(`declared connection explorer reads the video graph at ${viewport.width}`, async ({ page }) => {
    await page.setViewportSize(viewport);
    if (viewport.width === 1280) await page.emulateMedia({ reducedMotion: "reduce" });
    await page.goto("/");
    await selectReferenceTemplate(page, "graph-arch-video-platform");
    await expect(page.locator(".graph-node")).toHaveCount(25);
    const dismiss = page.getByRole("button", { name: "Dismiss" }).first();
    if (await dismiss.isVisible()) await dismiss.click();
    await page.getByRole("button", { name: "Canvas tools", exact: true }).click();
    const trigger = page.getByRole("button", { name: "Connections", exact: true });
    await expect(trigger).toBeVisible();
    // Overview adapts to a requested rail; choosing a component enters readable detail.
    await trigger.click();
    await expect(page.getByTestId("connection-explorer")).toBeVisible();
    const overviewDrawing = (await page.getByTestId("canvas-surface").boundingBox())!;
    for (const card of await page.locator(".graph-node").all()) {
      const box = (await card.boundingBox())!;
      expect(box.x).toBeGreaterThanOrEqual(overviewDrawing.x);
      expect(box.y).toBeGreaterThanOrEqual(overviewDrawing.y);
      expect(box.x + box.width).toBeLessThanOrEqual(overviewDrawing.x + overviewDrawing.width + 1);
      expect(box.y + box.height).toBeLessThanOrEqual(overviewDrawing.y + overviewDrawing.height + 1);
    }
    await page.getByTestId("connection-explorer").getByLabel("To", { exact: true }).selectOption("dns-edge");
    await page.getByTestId("connection-explorer").getByRole("button", { name: "Public name service", exact: true }).click();
    await expect.poll(async () => (await camera(page)).zoom).toBeGreaterThanOrEqual(1);
    await expect(page.getByTestId("design-inspector")).toBeVisible();
    await page.keyboard.press("Escape");
    await page.getByRole("button", { name: "Read from start", exact: true }).click();
    await page.getByRole("button", { name: "Canvas tools", exact: true }).click();
    const beforeDock = await camera(page);
    const flowElement = await page.locator(".react-flow__viewport").elementHandle();
    await trigger.focus();
    await trigger.press("Enter");
    const explorer = page.getByTestId("connection-explorer");
    await expect(explorer).toBeVisible();
    await expect.poll(async () => (await camera(page)).x).toBeCloseTo(beforeDock.x, 2);
    await expect.poll(async () => (await camera(page)).y).toBeCloseTo(beforeDock.y, 2);
    expect((await camera(page)).zoom).toBeCloseTo(beforeDock.zoom, 3);
    expect(await flowElement!.evaluate((element) => element.isConnected)).toBe(true);
    await expectDock(page);
    await expect(explorer.getByLabel("From", { exact: true })).toBeFocused();
    await page.screenshot({ path: join(dockEvidence, `empty-chain-${viewport.width}-dark.png`) });
    await expect(explorer.getByLabel("From", { exact: true })).toHaveValue("web-viewer");
    await explorer.getByLabel("To", { exact: true }).selectOption("dns-edge");
    await expect(explorer.getByRole("button", { name: "Public name service", exact: true })).toBeVisible();
    await expect(explorer.getByText("This is a declared connection chain.", { exact: false })).toBeVisible();
    await expect(page.locator('.graph-edge__path[data-selected="true"]')).not.toHaveCount(0);
    const rect = await explorer.boundingBox();
    expect(rect).not.toBeNull();
    expect(rect!.x + rect!.width).toBeLessThanOrEqual(viewport.width);
    expect(rect!.y + rect!.height).toBeLessThanOrEqual(viewport.height);
    await page.screenshot({ path: join(evidence, `declared-chain-${viewport.width}-dark.png`) });
    const twoHops = explorer.locator("details").first();
    await expect(twoHops.locator("summary")).toContainText("2 hops");
    await twoHops.locator("summary").focus();
    await twoHops.locator("summary").press("Enter");
    await expect(twoHops).toHaveAttribute("open", "");
    await twoHops.locator("summary").press("Enter");
    await expect(twoHops).not.toHaveAttribute("open", "");
    await twoHops.locator("summary").press("Space");
    await expect(twoHops).toHaveAttribute("open", "");
    await twoHops.getByRole("button", { name: /Video metadata/ }).click();
    await expect(explorer.getByLabel("To", { exact: true })).toHaveValue("svc-metadata");
    await expect(explorer.locator(".connection-explorer__chain button")).toHaveCount(3);
    await expect(page.locator('.graph-node[data-connection-muted="true"]')).toHaveCount(22);
    await expect(page.locator('.graph-node[data-connection-muted="true"]').first()).toHaveCSS("opacity", "0.5");
    await page.screenshot({ path: join(hierarchyEvidence, `reachable-chain-${viewport.width}-dark.png`) });
    await page.screenshot({ path: join(dockEvidence, `docked-chain-${viewport.width}-dark.png`) });
    await page.getByTestId("theme-toggle").click();
    await expect(explorer).toBeVisible();
    await page.screenshot({ path: join(evidence, `declared-chain-${viewport.width}-light.png`) });
    await page.screenshot({ path: join(hierarchyEvidence, `reachable-chain-${viewport.width}-light.png`) });
    await expectDock(page);
    await page.screenshot({ path: join(dockEvidence, `docked-chain-${viewport.width}-light.png`) });
    await explorer.getByLabel("From", { exact: true }).selectOption("dns-edge");
    await explorer.getByLabel("To", { exact: true }).selectOption("web-viewer");
    await expect(explorer.getByText("No directed chain is declared between these components.")).toBeVisible();
    await page.screenshot({ path: join(dockEvidence, `no-chain-${viewport.width}-light.png`) });
    await explorer.getByLabel("To", { exact: true }).selectOption("dns-edge");
    await expect(explorer.getByRole("button", { name: "Public name service", exact: true })).toBeVisible();
    const beforeClose = await camera(page);
    await explorer.getByLabel("From", { exact: true }).press("Escape");
    await expect(explorer).toHaveCount(0);
    await expect(page.locator('.graph-node[data-connection-muted="true"]')).toHaveCount(0);
    await expect(page.getByRole("button", { name: "Canvas tools", exact: true })).toBeFocused();
    await expect.poll(async () => (await camera(page)).x).toBeCloseTo(beforeClose.x, 2);
    expect((await camera(page)).zoom).toBeCloseTo(beforeDock.zoom, 3);
    await page.getByRole("button", { name: "Canvas tools", exact: true }).click();
    await trigger.click();
    if (await page.getByTestId("toggle-library").getAttribute("aria-expanded") === "false") await page.getByTestId("toggle-library").click();
    await page.setViewportSize({ width: 760, height: 900 });
    await expectDock(page, true);
    // Visibility alone does not detect an overlapping component library.
    await explorer.getByLabel("From", { exact: true }).click();
    await explorer.getByLabel("From", { exact: true }).press("Escape");
    await expect(page.getByRole("button", { name: "Canvas tools", exact: true })).toBeFocused();
    await page.getByRole("button", { name: "Canvas tools", exact: true }).click();
    await trigger.click();
    await expectDock(page, true);
    await expect(explorer.getByRole("button", { name: "Close connection explorer" })).toBeVisible();
    await expect(explorer.getByLabel("To", { exact: true })).toBeVisible();
    await explorer.getByText("This is a declared connection chain.", { exact: false }).scrollIntoViewIfNeeded();
    await expect(explorer.getByText("This is a declared connection chain.", { exact: false })).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
    await page.screenshot({ path: join(dockEvidence, `stacked-reader-${viewport.width}-light.png`) });
    await explorer.getByRole("button", { name: "Close connection explorer" }).click();
    await expect(page.getByRole("button", { name: "Canvas tools", exact: true })).toBeFocused();
    await page.setViewportSize(viewport);
    await page.getByRole("button", { name: "Canvas tools", exact: true }).click();
    await trigger.click();
    await explorer.getByLabel("From", { exact: true }).selectOption("web-viewer");
    await explorer.getByRole("button", { name: "Public name service", exact: true }).click();
    await expect(explorer).toHaveCount(0);
    await expect(page.locator('.react-flow__node[data-id="dns-edge"]')).toHaveClass(/selected/);
    const mapAfterPick = (await page.getByTestId("canvas-surface").boundingBox())!;
    const selected = (await page.locator('.react-flow__node[data-id="dns-edge"]').boundingBox())!;
    await expect.poll(async () => {
      const box = (await page.locator('.react-flow__node[data-id="dns-edge"]').boundingBox())!;
      return box.x + box.width / 2;
    }).toBeCloseTo(mapAfterPick.x + mapAfterPick.width / 2, 0);
    expect(selected.width).toBeGreaterThan(100);
  });
}

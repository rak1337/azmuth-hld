import { selectReferenceTemplate } from "./helpers/templates";
import { expect, test } from "@playwright/test";
import { mkdirSync } from "node:fs";
import { join } from "node:path";

const evidence = join(process.cwd(), "test-results", "ui-012");
test.beforeAll(() => mkdirSync(evidence, { recursive: true }));

async function expectReadingHeadings(page: import("@playwright/test").Page) {
  const drawing = (await page.getByTestId("canvas-surface").boundingBox())!;
  let visible = 0;
  for (const heading of await page.locator(".canvas-group > span").all()) {
    const box = (await heading.boundingBox())!;
    if (box.x + box.width <= drawing.x || box.x >= drawing.x + drawing.width) continue;
    visible += 1;
    const paint = await heading.evaluate((label) => {
      const group = label.closest(".canvas-group")!;
      const decorations = label.closest(".canvas-groups")!;
      const host = label.closest(".canvas-host")!;
      const ctx = document.createElement("canvas").getContext("2d")!;
      const rgba = (color: string) => {
        ctx.clearRect(0, 0, 1, 1);
        ctx.fillStyle = color;
        ctx.fillRect(0, 0, 1, 1);
        return [...ctx.getImageData(0, 0, 1, 1).data];
      };
      const backdrop = rgba(getComputedStyle(host).backgroundColor);
      const surface = rgba(getComputedStyle(group).backgroundColor);
      const text = rgba(getComputedStyle(label).color);
      const opacity = Number(getComputedStyle(decorations).opacity) * Number(getComputedStyle(group).opacity);
      const alpha = surface[3]! / 255 * opacity;
      const bg = backdrop.slice(0, 3).map((v, i) => v * (1 - alpha) + surface[i]! * alpha);
      const fg = backdrop.slice(0, 3).map((v, i) => v * (1 - opacity) + text[i]! * opacity);
      const luminance = (rgb: number[]) => rgb.map((v) => {
        const n = v / 255;
        return n <= 0.04045 ? n / 12.92 : ((n + 0.055) / 1.055) ** 2.4;
      }).reduce((sum, v, i) => sum + v * [0.2126, 0.7152, 0.0722][i]!, 0);
      const a = luminance(fg), b = luminance(bg);
      return { contrast: (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05), size: getComputedStyle(label).fontSize };
    });
    expect(paint.contrast, "family text against its composited plain canvas backdrop").toBeGreaterThanOrEqual(4.5);
    expect(paint.size).toBe("12px");

    expect(box.y, `visible family ${await heading.textContent()} starts inside drawing`).toBeGreaterThanOrEqual(drawing.y);
    expect(box.y + box.height).toBeLessThanOrEqual(drawing.y + drawing.height);
  }
  expect(visible).toBeGreaterThanOrEqual(3);
}

async function expectOverviewHeadings(page: import("@playwright/test").Page) {
  await expect.poll(async () => (await page.locator(".canvas-group > span").first().boundingBox())!.height).toBeGreaterThanOrEqual(14.9);
  const zoom = await page.locator(".react-flow__viewport").evaluate((node) => Number(getComputedStyle(node).transform.match(/matrix\(([^)]+)\)/)![1]!.split(",")[0]));
  const headings = await page.locator(".canvas-group > span").evaluateAll((labels) => labels.map((label) => {
    const box = label.getBoundingClientRect();
    const group = label.closest(".canvas-group")!.getBoundingClientRect();
    return { x: box.x, y: box.y, width: box.width, height: box.height, groupTop: group.y };
  }));
  for (const [index, box] of headings.entries()) {
    expect(box.height, "overview caption remains reading size").toBeGreaterThanOrEqual(14.9);
    expect(box.y + box.height, "caption clears first card").toBeLessThanOrEqual(box.groupTop + 40 * zoom);
    for (const other of headings.slice(index + 1)) {
      expect(box.x < other.x + other.width && box.x + box.width > other.x && box.y < other.y + other.height && box.y + box.height > other.y, "overview captions do not intersect").toBe(false);
    }
  }
}

for (const viewport of [{ width: 1440, height: 900 }, { width: 1280, height: 720 }]) {
  test(`video platform opens as a whole system, then supports reading and overview at ${viewport.width}`, async ({ page }) => {
    await page.setViewportSize(viewport);
    if (viewport.width === 1280) await page.emulateMedia({ reducedMotion: "reduce" });
    await page.goto("/");
    await selectReferenceTemplate(page, "graph-arch-video-platform");
    await expect(page.locator(".graph-node")).toHaveCount(25);
    const dismiss = page.getByRole("button", { name: "Dismiss" }).first();
    if (await dismiss.isVisible()) await dismiss.click();
    await expect(page.getByRole("button", { name: "Read from start" })).toBeVisible();
    await expect(page.getByRole("button", { name: "Whole map" })).toBeVisible();
    await expectOverviewHeadings(page);
    const drawing = (await page.getByTestId("canvas-surface").boundingBox())!;
    for (const card of await page.locator(".graph-node").all()) {
      const box = (await card.boundingBox())!;
      expect(box.x).toBeGreaterThanOrEqual(drawing.x);
      expect(box.y).toBeGreaterThanOrEqual(drawing.y);
      expect(box.x + box.width).toBeLessThanOrEqual(drawing.x + drawing.width + 1);
      expect(box.y + box.height).toBeLessThanOrEqual(drawing.y + drawing.height + 1);
    }
    await page.screenshot({ path: join(evidence, `video-entry-${viewport.width}-dark.png`) });
    await page.getByTestId("theme-toggle").click();
    await expectOverviewHeadings(page);
    await page.screenshot({ path: join(evidence, `video-entry-${viewport.width}-light.png`) });
    await page.getByTestId("theme-toggle").click();
    await page.getByRole("button", { name: "Read from start", exact: true }).click();
    await expectReadingHeadings(page);
    const nodePositions = await page.locator(".react-flow__node").evaluateAll((nodes) => nodes.map((node) => (node as HTMLElement).style.transform));
    const links = page.locator('.graph-edge__path:not([data-selected="true"])');
    await expect(page.getByTestId("canvas-host")).toHaveAttribute("data-links", "quiet");
    await expect(links.first()).toHaveCSS("opacity", "0.2");
    await page.getByRole("button", { name: "Canvas tools", exact: true }).click();
    await page.getByRole("button", { name: "Show all links" }).click();
    await expect(page.getByTestId("canvas-host")).toHaveAttribute("data-links", "all");
    await expect(links.first()).toHaveCSS("opacity", "0.65");
    await page.getByRole("button", { name: "Quiet links" }).click();
    await expect(page.getByTestId("canvas-host")).toHaveAttribute("data-links", "quiet");
    await expect(page.locator(".react-flow__minimap-node")).toHaveCount(25);
    await page.keyboard.press("Escape");
    const navigation = await page.getByTestId("canvas-toolbar").boundingBox();
    const map = await page.locator(".react-flow__minimap").boundingBox();
    expect(navigation).not.toBeNull();
    expect(map).not.toBeNull();
    expect(navigation!.y + navigation!.height).toBeLessThanOrEqual(map!.y);
    for (const card of await page.locator(".graph-node").all()) {
      const box = await card.boundingBox();
      if (box === null) continue;
      const overlaps = navigation!.x < box.x + box.width && navigation!.x + navigation!.width > box.x &&
        navigation!.y < box.y + box.height && navigation!.y + navigation!.height > box.y;
      expect(overlaps, "map navigation must not cover a component").toBe(false);
    }
    for (const heading of await page.locator(".canvas-group > span").all()) {
      const box = await heading.boundingBox();
      if (box === null) continue;
      const overlaps = navigation!.x < box.x + box.width && navigation!.x + navigation!.width > box.x &&
        navigation!.y < box.y + box.height && navigation!.y + navigation!.height > box.y;
      expect(overlaps, "map navigation must not cover a group heading").toBe(false);
    }
    const zoom = await page.locator(".react-flow__viewport").evaluate((node) => {
      const match = getComputedStyle(node).transform.match(/matrix\(([^)]+)\)/);
      return match ? Number(match[1]?.split(",")[0]) : 0;
    });
    expect(zoom).toBeCloseTo(1, 3);
    const first = page.locator(".graph-node").first();
    const canvas = page.getByTestId("canvas-host");
    const firstBox = await first.boundingBox();
    const canvasBox = await canvas.boundingBox();
    expect(firstBox).not.toBeNull();
    expect(canvasBox).not.toBeNull();
    expect(firstBox!.x).toBeGreaterThanOrEqual(canvasBox!.x);
    expect(firstBox!.y).toBeGreaterThanOrEqual(canvasBox!.y);
    expect(firstBox!.x + firstBox!.width).toBeLessThanOrEqual(canvasBox!.x + canvasBox!.width);
    await page.screenshot({ path: join(evidence, `video-reading-${viewport.width}-dark.png`) });
    await page.setViewportSize({ width: viewport.width - 80, height: viewport.height - 40 });
    await expect.poll(async () => Number(await page.locator(".react-flow__viewport").evaluate((node) => {
      const match = getComputedStyle(node).transform.match(/matrix\(([^)]+)\)/);
      return match ? match[1]?.split(",")[0] : "0";
    }))).toBeCloseTo(1, 3);
    const beforePan = await page.locator(".react-flow__viewport").getAttribute("style");
    await page.getByTestId("canvas-surface").hover();
    await page.mouse.wheel(0, 180);
    await expect(page.locator(".react-flow__viewport")).not.toHaveAttribute("style", beforePan!);
    await page.getByRole("button", { name: "Read from start" }).click();
    await expectReadingHeadings(page);
    await page.setViewportSize(viewport);
    await page.getByRole("button", { name: "Whole map" }).click();
    const overviewZoom = await page.locator(".react-flow__viewport").evaluate((node) => {
      const match = getComputedStyle(node).transform.match(/matrix\(([^)]+)\)/);
      return match ? Number(match[1]?.split(",")[0]) : 0;
    });
    expect(overviewZoom).toBeLessThan(zoom);
    await expectOverviewHeadings(page);
    await page.screenshot({ path: join(evidence, `video-overview-${viewport.width}-dark.png`) });
    await page.getByRole("button", { name: "Read from start" }).click();
    await expect(page.locator(".react-flow__viewport")).toHaveAttribute("style", /transform/);
    await expectReadingHeadings(page);
    await page.getByRole("button", { name: "Canvas tools", exact: true }).click();
    await page.getByRole("button", { name: "Read from start" }).click();
    await expectReadingHeadings(page);
    if (!await page.getByRole("button", { name: "Connections", exact: true }).isVisible()) await page.getByRole("button", { name: "Canvas tools", exact: true }).click();
    await page.getByRole("button", { name: "Connections", exact: true }).click();
    await page.getByRole("button", { name: "Close connection explorer" }).click();
    await page.getByRole("button", { name: "Read from start" }).click();
    await expectReadingHeadings(page);
    expect(await page.locator(".react-flow__node").evaluateAll((nodes) => nodes.map((node) => (node as HTMLElement).style.transform))).toEqual(nodePositions);
    await page.setViewportSize(viewport);
    await page.getByRole("button", { name: "Read from start" }).click();
    await page.getByTestId("theme-toggle").click();
    await expectReadingHeadings(page);
    await page.screenshot({ path: join(evidence, `video-reading-${viewport.width}-light.png`) });
    await page.getByRole("button", { name: "Whole map", exact: true }).click();
    await expectOverviewHeadings(page);
    await page.screenshot({ path: join(evidence, `video-overview-${viewport.width}-light.png`) });
    await page.getByRole("button", { name: "Read from start", exact: true }).click();
    await page.getByText("Creator studio", { exact: true }).click();
    await expect(page.locator('.graph-edge__path[data-selected="true"]').first()).toHaveCSS("opacity", "1");
    await page.getByRole("button", { name: "Whole map", exact: true }).click();
    const overviewCamera = await page.locator(".react-flow__viewport").getAttribute("style");
    await page.getByRole("button", { name: "Explore components" }).click();
    await expect.poll(() => page.locator(".react-flow__viewport").evaluate((node) =>
      Number(getComputedStyle(node).transform.match(/matrix\(([^)]+)\)/)![1]!.split(",")[0]))).toBeCloseTo(1, 3);
    await expect(page.getByRole("region", { name: "Component presentation" })).toBeVisible();
    await expect(page.getByTestId("canvas-map-nav")).toHaveCount(0);
    await expect(page.getByText("1 of 25", { exact: true })).toBeVisible();
    await page.locator(".present").evaluate(async (panel) => {
      await Promise.all(panel.getAnimations({ subtree: true }).map((animation) => animation.finished));
    });
    await page.screenshot({ path: join(evidence, `video-component-walk-${viewport.width}-light.png`) });
    const linked = page.getByRole("button", { name: "Open Public name service" });
    await linked.focus();
    await page.keyboard.press("Enter");
    await expect(page.locator(".present__title")).toHaveText("Public name service");
    await expect(page.locator(".present__title")).toBeFocused();
    await page.getByRole("button", { name: "Exit" }).click();
    await expect(page.getByRole("button", { name: "Read from start" })).toBeVisible();
    await expect(page.locator(".react-flow__viewport")).toHaveAttribute("style", overviewCamera!);
    await page.getByTestId("theme-toggle").click();
    await page.getByRole("button", { name: "Explore components" }).click();
    await expect(page.getByTestId("canvas-map-nav")).toHaveCount(0);
    await page.locator(".present").evaluate(async (panel) => {
      await Promise.all(panel.getAnimations({ subtree: true }).map((animation) => animation.finished));
    });
    await page.screenshot({ path: join(evidence, `video-component-walk-${viewport.width}-dark.png`) });
    await page.getByRole("button", { name: "Exit" }).click();
  });
}

test("small graph keeps its complete fit on load", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/");
  await page.getByTestId("load-example").click();
  await expect(page.locator(".graph-node")).toHaveCount(8);
  await expect(page.getByRole("button", { name: "Read from start" })).toHaveCount(0);
  await expect(page.getByTestId("canvas-host")).toHaveAttribute("data-links", "all");
});

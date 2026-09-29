import { expect, test } from "@playwright/test";
import { mkdirSync } from "node:fs";
import { join } from "node:path";

const evidence = join(process.cwd(), "test-results", "ui-020");
test.beforeAll(() => mkdirSync(evidence, { recursive: true }));

for (const viewport of [{ width: 1440, height: 900 }, { width: 1280, height: 720 }]) {
  test(`declared connection explorer reads the video graph at ${viewport.width}`, async ({ page }) => {
    await page.setViewportSize(viewport);
    if (viewport.width === 1280) await page.emulateMedia({ reducedMotion: "reduce" });
    await page.goto("/");
    await page.getByTestId("template-graph-arch-video-platform").click();
    await expect(page.locator(".graph-node")).toHaveCount(25);
    const trigger = page.getByRole("button", { name: "Connections", exact: true });
    await expect(trigger).toBeVisible();
    await trigger.click();
    const explorer = page.getByTestId("connection-explorer");
    await expect(explorer).toBeVisible();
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
    await page.getByTestId("theme-toggle").click();
    await expect(explorer).toBeVisible();
    await page.screenshot({ path: join(evidence, `declared-chain-${viewport.width}-light.png`) });
    await explorer.getByLabel("From", { exact: true }).selectOption("dns-edge");
    await explorer.getByLabel("To", { exact: true }).selectOption("web-viewer");
    await expect(explorer.getByText("No directed chain is declared between these components.")).toBeVisible();
    await explorer.getByLabel("To", { exact: true }).selectOption("dns-edge");
    await expect(explorer.getByRole("button", { name: "Public name service", exact: true })).toBeVisible();
    await explorer.getByLabel("From", { exact: true }).press("Escape");
    await expect(explorer).toHaveCount(0);
    await expect(trigger).toBeFocused();
    await trigger.click();
    await explorer.getByLabel("From", { exact: true }).selectOption("web-viewer");
    await explorer.getByRole("button", { name: "Public name service", exact: true }).click();
    await expect(explorer).toHaveCount(0);
    await expect(page.locator('.react-flow__node[data-id="dns-edge"]')).toHaveClass(/selected/);
  });
}

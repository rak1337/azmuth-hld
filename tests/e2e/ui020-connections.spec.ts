import { selectReferenceTemplate } from "./helpers/templates";
import { expect, test } from "@playwright/test";

for (const width of [390, 760, 1280, 1440]) {
  test(`declared connection reader remains usable at ${width}`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.goto("/");
    await selectReferenceTemplate(page, "graph-arch-video-platform");
    await expect(page.locator(".graph-node")).toHaveCount(25);
    const positions = () => page.locator(".react-flow__node").evaluateAll(nodes => nodes.map(node => (node as HTMLElement).style.transform));
    const before = await positions();
    const more = page.locator('summary[aria-label="More drawing tools"]');
    await more.press("Enter");
    await page.getByRole("button", { name: "Explore connections", exact: true }).click();
    const reader = page.getByTestId("connection-explorer");
    await expect(reader).toBeVisible();
    await expect(reader.getByLabel("From", { exact: true })).toBeFocused();
    await reader.getByLabel("To", { exact: true }).selectOption("dns-edge");
    await expect(reader.locator(".connection-explorer__chain")).toContainText("Public name service");
    await expect(page.locator('.graph-edge__path[data-selected="true"]')).not.toHaveCount(0);
    const branches = reader.locator("details").first();
    await branches.locator("summary").press("Enter");
    await expect(branches).toHaveAttribute("open", "");
    await branches.getByRole("button", { name: /^Video metadata via/ }).click();
    await expect(reader.getByLabel("To", { exact: true })).toHaveValue("svc-metadata");
    await expect(reader.locator(".connection-explorer__chain button")).toHaveCount(3);
    await reader.getByLabel("From", { exact: true }).selectOption("dns-edge");
    await reader.getByLabel("To", { exact: true }).selectOption("web-viewer");
    await expect(reader.getByText("No directed chain is declared between these components.")).toBeVisible();
    const box = (await reader.boundingBox())!;
    expect(box.x).toBeGreaterThanOrEqual(0);
    expect(box.x + box.width).toBeLessThanOrEqual(width + 1);
    expect(box.y + box.height).toBeLessThanOrEqual(901);
    await reader.getByLabel("From", { exact: true }).press("Escape");
    await expect(reader).toHaveCount(0);
    await expect(more).toBeFocused();
    await expect(page.locator('.graph-node[data-connection-muted="true"]')).toHaveCount(0);
    expect(await positions()).toEqual(before);
    await more.press("Enter");
    await page.getByRole("button", { name: "Explore connections", exact: true }).click();
    await reader.getByRole("button", { name: "Close connection explorer", exact: true }).click();
    await expect(more).toBeFocused();
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
  });
}

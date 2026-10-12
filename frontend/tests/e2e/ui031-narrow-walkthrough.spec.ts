import { selectReferenceTemplate } from "./helpers/templates";
import { expect, test } from "@playwright/test";

// Presentation now starts from explicit component details.
for (const width of [390, 700, 900]) {
  test(`narrow graph supports focused reading and explicit details at ${width}`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.goto("/");
    await selectReferenceTemplate(page, "graph-arch-video-platform");
    await expect(page.locator(".graph-node")).toHaveCount(25);
    await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
    await page.getByRole("button", { name: "Creator studio", exact: true }).click();
    await expect(page.getByTestId("design-inspector")).toHaveCount(0);
    await page.keyboard.press("f");
    await expect(page.getByRole("group", { name: "Zoom", exact: true })).toContainText("100%");
    await page.getByRole("button", { name: "Configure Creator studio", exact: true }).click();
    const details = page.getByTestId("design-inspector");
    await expect(details).toBeVisible();
    const box = (await details.boundingBox())!;
    expect(box.x).toBeGreaterThanOrEqual(0);
    expect(box.x + box.width).toBeLessThanOrEqual(width + 1);
    expect(box.y + box.height).toBeLessThanOrEqual(901);
    const camera = await page.locator(".react-flow__viewport").getAttribute("style");
    await page.getByRole("button", { name: "Present", exact: true }).click();
    const presentation = page.getByRole("region", { name: "Component presentation", exact: true });
    await expect(presentation).toBeVisible();
    await expect(presentation.getByRole("heading", { name: "Creator studio", exact: true })).toBeVisible();
    const content = presentation.getByRole("region", { name: "Component details", exact: true });
    await content.focus();
    await content.press("End");
    await expect.poll(() => content.evaluate(node => node.scrollHeight - node.clientHeight - node.scrollTop)).toBeLessThanOrEqual(2);
    await presentation.getByRole("button", { name: "Open Public name service", exact: true }).press("Enter");
    await expect(presentation.getByRole("heading", { name: "Public name service", exact: true })).toBeFocused();
    await presentation.getByRole("button", { name: "Exit", exact: true }).click();
    await expect(presentation).toHaveCount(0);
    await expect(page.locator(".react-flow__viewport")).toHaveAttribute("style", camera!);
    await page.keyboard.press("Escape");
    await expect(details).toHaveCount(0);
    await expect(page.locator(".graph-node")).toHaveCount(25);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
  });
}

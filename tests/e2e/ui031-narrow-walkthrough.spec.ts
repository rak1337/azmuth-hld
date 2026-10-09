import { selectReferenceTemplate } from "./helpers/templates";
import { expect, test } from "@playwright/test";

for (const width of [700, 900]) {
  for (const theme of ["dark", "light"]) {
    test(`narrow walkthrough keeps focus and scrolls details at ${width} ${theme}`, async ({ page }) => {
      await page.setViewportSize({ width, height: 720 });
      await page.emulateMedia({ reducedMotion: "reduce" });
      await page.goto("/");
      await selectReferenceTemplate(page, "graph-arch-video-platform");
      await expect(page.locator(".graph-node").first()).toBeVisible();
      const dismiss = page.getByRole("button", { name: "Dismiss" }).first();
      if (await dismiss.isVisible()) await dismiss.click();
      if (theme === "light") await page.getByTestId("theme-toggle").click();
      if (await page.locator(".app__stage").getAttribute("data-library") !== "open") {
        await page.getByTestId("toggle-library").click();
      }
      for (const entry of ["Read from start", "Whole map"]) {
        await page.getByRole("button", { name: entry, exact: true }).click();
        const camera = await page.locator(".react-flow__viewport").getAttribute("style");
        await page.getByRole("button", { name: "Explore components", exact: true }).click();
        const focused = page.locator(".react-flow__node").filter({ has: page.getByText("Creator studio", { exact: true }) });
        await expect.poll(async () => (await focused.boundingBox())!.width).toBeCloseTo(192, 1);
        const panel = (await page.locator(".present").boundingBox())!;
        const card = (await focused.boundingBox())!;
        expect(card.y + card.height).toBeLessThan(panel.y);
        const details = page.getByRole("region", { name: "Component details", exact: true });
        await details.focus();
        await page.keyboard.press("End");
        await expect(page.locator(".present__title")).toHaveText("Creator studio");
        await expect.poll(() => details.evaluate((node) => node.scrollHeight - node.clientHeight - node.scrollTop)).toBeLessThanOrEqual(2);
        await page.getByRole("button", { name: "Exit", exact: true }).click();
        await expect(page.locator(".react-flow__viewport")).toHaveAttribute("style", camera!);
      }
    });
  }
}

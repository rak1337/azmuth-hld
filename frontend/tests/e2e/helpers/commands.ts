import { type Page } from "@playwright/test";

/** Commands are in Design's File menu and Simulate's visible Commands button. */
export async function openWorkbenchCommands(page: Page): Promise<void> {
  if (await page.getByTestId("view-design").getAttribute("aria-pressed") === "true") {
    await page.locator("summary.bar__menu-trigger").click();
    await page.getByRole("button", { name: "Export & more commands", exact: true }).click();
  } else {
    await page.getByTestId("open-palette").click();
  }
}

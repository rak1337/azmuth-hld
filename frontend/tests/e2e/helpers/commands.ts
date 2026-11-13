import { type Page } from "@playwright/test";

/** Commands are in Design's File menu and Simulate's visible Commands button. */
export async function openWorkbenchCommands(page: Page): Promise<void> {
  // The view switch is absent on an empty document, so read the view from the shell itself.
  if (await page.locator(".app").getAttribute("data-view") === "design") {
    await page.locator("summary.bar__menu-trigger").click();
    await page.getByRole("button", { name: "Export & more commands", exact: true }).click();
  } else {
    await page.getByTestId("open-palette").click();
  }
}

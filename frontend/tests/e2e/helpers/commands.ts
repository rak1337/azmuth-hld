import { expect, type Page } from "@playwright/test";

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

/** Opens the command palette from Simulate, where every command lives. */
export async function openPalette(page: Page): Promise<void> {
  await page.getByTestId("open-palette").click();
  await expect(page.getByTestId("command-palette")).toBeVisible();
}

/** Runs one palette command; clicking it closes the palette it ran from. */
export async function runCommand(page: Page, id: string): Promise<void> {
  await openPalette(page);
  await page.getByTestId(`command-${id}`).click();
  await expect(page.getByTestId("command-palette")).toHaveCount(0);
}

import { type Page } from "@playwright/test";

/** Open the current drawer before selecting a reference; validation remains the caller's responsibility. */
export async function selectReferenceTemplate(page: Page, id: string): Promise<void> {
  const library = page.getByTestId("component-library");
  if (!await library.isVisible()) {
    await page.getByRole("button", { name: "Components", exact: true }).click();
  }
  await page.getByRole("button", { name: "Templates", exact: true }).click();
  await library.getByTestId(`template-${id}`).click();
}

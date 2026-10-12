import { type Page } from "@playwright/test";

/** Open the current drawer before selecting a reference; validation remains the caller's responsibility. */
export async function selectReferenceTemplate(page: Page, id: string): Promise<void> {
  await page.getByRole("button", { name: "Example systems", exact: true }).click();
  await page.getByTestId("component-library").getByTestId(`template-${id}`).click();
}

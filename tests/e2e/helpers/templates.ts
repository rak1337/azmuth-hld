import { type Page } from "@playwright/test";

/** Open the current drawer before selecting a reference; validation remains the caller's responsibility. */
export async function selectReferenceTemplate(page: Page, id: string): Promise<void> {
  await page.getByTestId("toggle-library").click();
  await page.getByRole("button", { name: "Examples", exact: true }).click();
  await page.getByTestId("component-library").getByTestId(`template-${id}`).click();
}

/** Choose the basic example explicitly; opening the gallery alone never changes the graph. */
export async function loadWebServiceExample(page: Page): Promise<void> {
  await page.getByTestId("load-example").click();
  await page.getByRole("button", { name: "Web service example 8 components · 10 relationships", exact: true }).click();
}

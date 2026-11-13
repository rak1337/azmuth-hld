import { type Page, type Request } from "@playwright/test";

/**
 * The local API sheds CPU work with a 503 once its job budget is full, and with two workers a validation can
 * land while the other worker's run holds that budget. The surface reports that honestly and applies nothing,
 * so a setup step that meant to open an example would go on against an empty document. Only that answer is
 * retried; an aborted, malformed or invalid answer is returned to the caller unchanged.
 */
async function chooseThroughValidator(page: Page, choose: () => Promise<void>): Promise<void> {
  const attempts = 4;
  for (let attempt = 1; attempt <= attempts; attempt++) {
    const isValidate = (request: Request) => request.url().includes("/graphs/validate");
    const settled = Promise.race([
      page.waitForEvent("requestfinished", { predicate: isValidate, timeout: 20_000 }),
      page.waitForEvent("requestfailed", { predicate: isValidate, timeout: 20_000 }),
    ]);
    await choose();
    const request = await settled;
    const status = (await request.response())?.status();
    if (status !== 503 || attempt === attempts) return;
    await page.waitForTimeout(200 * attempt);
  }
}

/** Open the current drawer before selecting a reference; validation remains the caller's responsibility. */
export async function selectReferenceTemplate(page: Page, id: string): Promise<void> {
  await chooseThroughValidator(page, async () => {
    await page.locator("summary.bar__menu-trigger").click();
    await page.getByRole("button", { name: "Load example system", exact: true }).click();
    await page.getByTestId("component-library").getByTestId(`template-${id}`).click();
  });
}

/** Choose the basic example explicitly; opening the gallery alone never changes the graph. */
export async function loadWebServiceExample(page: Page): Promise<void> {
  await chooseThroughValidator(page, async () => {
    await page.getByTestId("load-example").click();
    await page.getByRole("button", { name: "Web service example 8 components · 10 relationships", exact: true }).click();
  });
}

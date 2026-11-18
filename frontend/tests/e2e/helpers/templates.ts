import { type Page, type Request } from "@playwright/test";

/**
 * The local API sheds CPU work with a 503 once its job budget is full, and with two workers a validation can
 * land while the other worker's run holds that budget. The surface reports that honestly and applies nothing,
 * so a setup step that meant to open an example would go on against an empty document. Only that answer is
 * retried; an aborted, malformed or invalid answer is returned to the caller unchanged. The static build
 * validates in a Web Worker and sends no request, so there is nothing to wait for or retry.
 */
async function chooseThroughValidator(page: Page, choose: () => Promise<void>): Promise<void> {
  const attempts = 4;
  const isValidate = (request: Request) => request.url().includes("/graphs/validate");
  for (let attempt = 1; attempt <= attempts; attempt++) {
    const sent = page.waitForEvent("request", { predicate: isValidate, timeout: 3_000 }).catch(() => null);
    const settled = Promise.race([
      page.waitForEvent("requestfinished", { predicate: isValidate, timeout: 20_000 }),
      page.waitForEvent("requestfailed", { predicate: isValidate, timeout: 20_000 }),
    ]).catch(() => null);
    await choose();
    if (!(await sent)) return;
    const request = await settled;
    const status = request ? (await request.response())?.status() : undefined;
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

/**
 * Open the video platform from the Components drawer's Examples tab, the way a first-time visitor would.
 * Choosing an example closes the drawer before validation answers, so each attempt opens it again.
 */
export async function openVideoPlatformFromComponents(page: Page): Promise<void> {
  await chooseThroughValidator(page, async () => {
    await page.getByRole("button", { name: "Components", exact: true }).click();
    await page.getByRole("button", { name: "Examples", exact: true }).click();
    await page.getByTestId("component-library").getByRole("button", { name: /^Video platform 25 components/ }).click();
  });
}

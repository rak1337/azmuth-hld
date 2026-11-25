import { expect, test } from '@playwright/test';
import { loadWebServiceExample } from '../e2e/helpers/templates';
import { seekPlayback } from '../e2e/helpers/playback';
import { traceFile } from '../e2e/helpers/traces';

test('validates, simulates, replays and analyzes capacity with every API call blocked', async ({ page, context }) => {
  test.setTimeout(120_000);
  const apiRequests: string[] = [];
  const errors: string[] = [];
  let wasmLoaded = false, workerStarts = 0;
  await context.route(/\/(?:api\/)?graphs\/(?:validate|simulate|capacity)(?:\?|$)/, route => {
    apiRequests.push(route.request().url());
    return route.abort();
  });
  page.on('pageerror', error => errors.push(error.message));
  page.on('worker', () => { workerStarts += 1; });
  page.on('response', response => {
    if (new URL(response.url()).pathname.endsWith('.wasm') && response.ok()) wasmLoaded = true;
  });
  await page.goto('/');
  await expect(page.getByTestId('canvas-host')).toBeVisible();
  await expect(page.locator('.react-flow__node')).toHaveCount(0);
  await loadWebServiceExample(page);
  await expect(page.getByText('Web service example opened')).toBeVisible({ timeout: 30_000 });
  await expect(page.locator('.react-flow__node')).toHaveCount(8);
  await expect(page.getByRole('button', { name: 'Apply unverified', exact: true })).toHaveCount(0);
  expect(wasmLoaded).toBe(true);
  expect(workerStarts).toBeGreaterThan(0);

  await page.getByTestId('view-simulate').click();
  await expect(page.getByTestId('overlay-run-badge')).toBeVisible({ timeout: 30_000 });
  await page.getByTestId('lens-trace').click();
  await page.getByTestId('open-run').click();
  const panel = page.getByTestId('run-panel');
  await expect(panel).toBeVisible();
  await expect(page.getByTestId('run-stop')).toHaveText(/drained|duration_reached/);
  const entered = Number(await panel.getByText('Ingress arrivals', { exact: true }).locator('..').locator('dd').textContent());
  const outcomes = (await panel.getByText('Completed / rejected / in system', { exact: true }).locator('..').locator('dd').textContent())!.split('/').map(Number);
  expect(entered).toBeGreaterThan(0);
  expect(outcomes[0]).toBeGreaterThan(0);
  expect(outcomes.reduce((sum, count) => sum + count, 0)).toBe(entered);
  await page.keyboard.press('Escape');
  await expect(panel).toHaveCount(0);
  await seekPlayback(page, 500);
  await expect(page.getByTestId('traffic-canvas')).toBeVisible();
  await page.getByTestId('lens-flow').click();
  await expect(page.getByTestId('flow-replay')).toBeVisible();
  const contour = await page.evaluate(() => {
    const card = document.querySelector('.graph-node');
    const halo = document.querySelector('.flow-replay__halo');
    if (!card || !halo) throw new Error('Replay must highlight an actual component');
    return {
      card: parseFloat(getComputedStyle(card).borderTopLeftRadius),
      halo: parseFloat(getComputedStyle(halo).rx),
    };
  });
  expect(contour.halo).toBe(contour.card - 2); // The outline is inset two canvas pixels.


  await page.getByTestId('open-run').click();
  await page.getByTestId('capacity-shell').locator('summary').click();
  await page.getByTestId('capacity-run').click();
  await expect(page.getByTestId('capacity-result')).toBeVisible({ timeout: 60_000 });
  expect(workerStarts).toBeGreaterThanOrEqual(3);
  expect(apiRequests).toEqual([]);
  expect(errors).toEqual([]);
});

/** The shipped engine, not the API, replays an imported trace: every arrival it read is one the run sent. */
test('replays an imported trace through the browser engine', async ({ page, context }) => {
  test.setTimeout(120_000);
  const apiRequests: string[] = [];
  await context.route(/\/(?:api\/)?graphs\/(?:validate|simulate|capacity)(?:\?|$)/, route => {
    apiRequests.push(route.request().url());
    return route.abort();
  });
  await page.goto('/');
  await page.getByTestId('import-file').setInputFiles({ name: 'checkout-trace.json', mimeType: 'application/json', buffer: Buffer.from(traceFile()) });
  await expect(page.locator('.graph-node')).toHaveCount(4, { timeout: 30_000 });
  await expect(page.getByText(/Run set to replay 20 user requests on 1 route/)).toBeVisible();

  await page.getByTestId('view-simulate').click();
  await expect(page.getByTestId('overlay-run-badge')).toBeVisible({ timeout: 30_000 });
  await page.getByTestId('open-run').click();
  const panel = page.getByTestId('run-panel');
  await expect(panel).toBeVisible();
  await expect(page.getByTestId('run-stop')).toHaveText(/drained|duration_reached/);
  await expect(page.getByTestId('run-stopped-early')).toHaveCount(0);
  const entered = Number(await panel.getByText('Ingress arrivals', { exact: true }).locator('..').locator('dd').textContent());
  expect(entered).toBe(20);
  expect(apiRequests).toEqual([]);
});

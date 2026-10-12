/* global localStorage -- only inside serialized browser callbacks */
import { Buffer } from 'node:buffer';
import { performance } from 'node:perf_hooks';
import { URL } from 'node:url';
import assert from 'node:assert/strict';
import { readFile, readdir } from 'node:fs/promises';
import { gzipSync } from 'node:zlib';
import { chromium } from '@playwright/test';

const base = process.argv[2] ?? 'http://127.0.0.1:5198';
assert.ok(['127.0.0.1', 'localhost', '[::1]'].includes(new URL(base).hostname), 'Use a local production preview');
const browser = await chromium.launch();
const samples = [];
try {
  for (let trial = 1; trial <= 3; trial += 1) {
    const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    const page = await context.newPage();
    const errors = [];
    page.on('pageerror', (error) => errors.push(error.message));
    let headers = [];
    let pending = [];
    page.on('response', (response) => {
      const destination = headers;
      pending.push(response.allHeaders().then((values) => destination.push({
        path: new URL(response.url()).pathname, status: response.status(),
        encoding: values['content-encoding'] ?? 'identity', cacheControl: values['cache-control'] ?? null,
      })));
    });
    for (const cache of ['cold', 'warm']) {
      headers = []; pending = [];
      if (cache === 'warm') await page.evaluate(() => localStorage.clear());
      const started = performance.now();
      if (cache === 'cold') await page.goto(base); else await page.reload();
      await page.getByTestId('template-graph-arch-video-platform').waitFor();
      const readyMs = performance.now() - started;
      await page.waitForLoadState('networkidle');
      await Promise.all(pending);
      const navigation = await page.evaluate(() => {
        const n = performance.getEntriesByType('navigation')[0];
        return { domContentLoadedMs: n.domContentLoadedEventEnd, loadMs: n.loadEventEnd, transferBytes: n.transferSize, encodedBytes: n.encodedBodySize, decodedBytes: n.decodedBodySize };
      });
      const resources = await page.evaluate(() => performance.getEntriesByType('resource').map((r) => ({
        path: new URL(r.name).pathname, type: r.initiatorType,
        transferBytes: r.transferSize, encodedBytes: r.encodedBodySize, decodedBytes: r.decodedBodySize,
      })));
      samples.push({ trial, cache, phase: 'empty', readyMs, navigation, resources, headers });
      await page.evaluate(() => performance.clearResourceTimings());
      headers = []; pending = [];
      const templateStarted = performance.now();
      await page.getByTestId('template-graph-arch-video-platform').click();
      await page.locator('.graph-node').first().waitFor();
      const templateReadyMs = performance.now() - templateStarted;
      await page.waitForLoadState('networkidle');
      await Promise.all(pending);
      const templateResources = await page.evaluate(() => performance.getEntriesByType('resource').map((r) => ({
        path: new URL(r.name).pathname, type: r.initiatorType,
        transferBytes: r.transferSize, encodedBytes: r.encodedBodySize, decodedBytes: r.decodedBodySize,
      })));
      samples.push({ trial, cache, phase: 'template', readyMs: templateReadyMs, resources: templateResources, headers });
    }
    assert.deepEqual(errors, [], 'Production page errors');
    assert.ok(samples.filter((s) => s.trial === trial).every((s) => s.headers.every((h) => h.status < 400)), 'HTTP errors');
    await context.close();
  }
} finally { await browser.close(); }

const assets = 'frontend/dist/assets';
const bundles = [];
for (const name of await readdir(assets)) {
  if (!name.endsWith('.js')) continue;
  const bytes = await readFile(`${assets}/${name}`);
  const map = JSON.parse(await readFile(`${assets}/${name}.map`, 'utf8'));
  const sources = map.sources.map((source, i) => ({ source, originalSourceBytes: Buffer.byteLength(map.sourcesContent[i] ?? '') }));
  const groups = {};
  for (const entry of sources) {
    const match = entry.source.match(/node_modules\/(?:\.pnpm\/[^/]+\/node_modules\/)?(@[^/]+\/[^/]+|[^/]+)/);
    const group = match?.[1] ?? 'application/workspace';
    groups[group] = (groups[group] ?? 0) + entry.originalSourceBytes;
  }
  bundles.push({ name, bytes: bytes.length, gzipBytes: gzipSync(bytes).length,
    attributionBoundary: 'Original sourcemap source-content bytes, not minified contribution or runtime cost',
    groups: Object.entries(groups).sort((a, b) => b[1] - a[1]),
    largestSources: sources.sort((a, b) => b.originalSourceBytes - a.originalSourceBytes).slice(0, 15),
  });
}
process.stdout.write(`${JSON.stringify({ base, cacheBoundary: 'Cold=fresh browser context; warm=reload in same context, isolated localStorage cleared', timingBoundary: 'Local browser observations; readiness is template button or first card visible, not LCP or remote-user experience', samples, bundles }, null, 2)}\n`);

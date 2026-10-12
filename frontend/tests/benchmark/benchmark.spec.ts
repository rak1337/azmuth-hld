import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { cpus, totalmem } from "node:os";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

import { expect, test } from "@playwright/test";

/**
 * Canvas 500-node benchmark.
 *
 * This is a measurement, not a gate: the only assertions are that the deterministic seed really
 * produced the expected graph and that the browser rendered it. The numbers are written to stdout and
 * to frontend/test-results/benchmark.md, where they are explicitly labelled as a single
 * local measurement on one machine and NOT as a release budget or a promise.
 */

declare global {
  interface Window {
    __azmuthBenchmark?: {
      readonly startedAt: number;
      readonly nodeCountReachedAt: number | null;
    };
  }
}

const NODE_COUNT = 500;
const EDGE_COUNT = NODE_COUNT - 1;
const INTERACTION_FRAME_SAMPLES = 12;

const outputPath = resolve(
  fileURLToPath(new URL("../../../frontend/test-results/benchmark.md", import.meta.url)),
);

interface FrameStats {
  readonly samples: number;
  readonly minMs: number;
  readonly medianMs: number;
  readonly meanMs: number;
  readonly maxMs: number;
}

function frameStats(values: readonly number[]): FrameStats {
  const sorted = [...values].sort((a, b) => a - b);
  const sum = sorted.reduce((total, value) => total + value, 0);
  const middle = sorted[Math.floor(sorted.length / 2)] ?? 0;
  return {
    samples: sorted.length,
    minMs: sorted[0] ?? 0,
    medianMs: middle,
    meanMs: sorted.length === 0 ? 0 : sum / sorted.length,
    maxMs: sorted[sorted.length - 1] ?? 0,
  };
}

function ms(value: number): string {
  return `${value.toFixed(2)} ms`;
}

/** Playwright's own version, so the browser build can be identified. Reported as `unknown` if absent. */
function playwrightVersion(): string {
  try {
    const text = readFileSync(
      fileURLToPath(new URL("../../../node_modules/@playwright/test/package.json", import.meta.url)),
      "utf8",
    );
    const parsed: unknown = JSON.parse(text);
    if (typeof parsed === "object" && parsed !== null && "version" in parsed) {
      const value = (parsed as { version: unknown }).version;
      return typeof value === "string" ? value : "unknown";
    }
    return "unknown";
  } catch {
    return "unknown";
  }
}

test.setTimeout(240_000);

test("measures a deterministic 500-node graph", async ({ page, browser }) => {
  await page.addInitScript((expectedNodeCount: number) => {
    window.__azmuthBenchmark = { startedAt: performance.now(), nodeCountReachedAt: null };
    const poll = (): void => {
      if (document.querySelectorAll(".react-flow__node").length >= expectedNodeCount) {
        window.__azmuthBenchmark = {
          startedAt: window.__azmuthBenchmark?.startedAt ?? performance.now(),
          nodeCountReachedAt: performance.now(),
        };
        return;
      }
      requestAnimationFrame(poll);
    };
    requestAnimationFrame(poll);
  }, NODE_COUNT);

  await page.goto(`/?benchmark=${String(NODE_COUNT)}`);

  // Assert the rendered graph directly; presentation copy is not a graph-shape contract.
  await expect(page.locator(".react-flow__node")).toHaveCount(NODE_COUNT, { timeout: 60_000 });
  await expect(page.locator(".react-flow__edge")).toHaveCount(EDGE_COUNT);

  await page.waitForFunction(() => window.__azmuthBenchmark?.nodeCountReachedAt != null, undefined, {
    timeout: 120_000,
  });

  const render = await page.evaluate(() => {
    const bench = window.__azmuthBenchmark;
    if (bench === undefined || bench.nodeCountReachedAt === null) {
      return null;
    }
    return {
      timeToNodesMs: bench.nodeCountReachedAt - bench.startedAt,
      renderedNodes: document.querySelectorAll(".react-flow__node").length,
      renderedEdges: document.querySelectorAll(".react-flow__edge").length,
    };
  });

  if (render === null) {
    throw new Error("the in-page benchmark instrumentation recorded no render");
  }

  expect(render.renderedNodes).toBe(NODE_COUNT);
  // React Flow keeps every edge of a fully-rendered graph; assert presence rather than an exact DOM
  // count so the measurement survives an internal rendering-strategy change.
  expect(render.renderedEdges).toBeGreaterThan(0);

  const interaction = await page.evaluate(async (sampleCount: number) => {
    const pane = document.querySelector(".react-flow__pane");
    if (!(pane instanceof HTMLElement)) {
      return null;
    }
    const rect = pane.getBoundingClientRect();
    const centreX = rect.left + rect.width / 2;
    const centreY = rect.top + rect.height / 2;

    const deltas: number[] = [];
    let previous = 0;
    const nextFrame = (): Promise<void> =>
      new Promise((resolveFrame) => {
        requestAnimationFrame((now) => {
          if (previous !== 0) {
            deltas.push(now - previous);
          }
          previous = now;
          resolveFrame();
        });
      });

    await nextFrame();
    for (let index = 0; index < sampleCount; index += 1) {
      pane.dispatchEvent(
        new WheelEvent("wheel", {
          deltaY: index % 2 === 0 ? 160 : -160,
          clientX: centreX,
          clientY: centreY,
          bubbles: true,
          cancelable: true,
        }),
      );
      await nextFrame();
    }
    return deltas;
  }, INTERACTION_FRAME_SAMPLES);

  if (interaction === null) {
    throw new Error("the canvas pane was not found, so interaction could not be measured");
  }

  const frames = frameStats(interaction);
  const cpuList = cpus();
  const cpuModel = cpuList[0]?.model ?? "unknown";
  const cpuCount = cpuList.length;
  const totalRamGiB = totalmem() / 1024 / 1024 / 1024;
  const viewport = page.viewportSize();
  const devicePixelRatio = await page.evaluate(() => window.devicePixelRatio);
  const date = new Date().toISOString();

  const lines = [
    "# Canvas benchmark: deterministic 500-node graph",
    "",
    "This file is written by `tests/benchmark/benchmark.spec.ts`.",
    "",
    "> **This is a single local measurement on one machine. It is NOT a release budget, a",
    "> performance target or a promise.** No comparison across machines, browsers or code",
    "> revisions is implied, and no acceptance threshold is derived from it.",
    "",
    "## How to reproduce",
    "",
    "```sh",
    "pnpm --filter @azmuth-hld/web benchmark",
    "```",
    "",
    `The journey opens \`/?benchmark=${String(NODE_COUNT)}\`, which seeds a deterministic graph built by`,
    "`createSeededGraph` in `frontend/src/graph/model.ts`: no randomness and no clock input.",
    "",
    `- Nodes: ${String(NODE_COUNT)} (every node kind \`service\`, configuration \`replicas=1\`)`,
    `- Edges: ${String(EDGE_COUNT)} (every edge relationship \`calls\`, a linear chain)`,
    `- Edge count rendered in the DOM at measurement time: ${String(render.renderedEdges)}`,
    "",
    "## Environment",
    "",
    "| Item | Value |",
    "| --- | --- |",
    `| Date (UTC) | ${date} |`,
    `| Command | pnpm --filter @azmuth-hld/web benchmark |`,
    `| Node.js | ${process.version} |`,
    `| Browser | ${browser.browserType().name()} ${browser.version()} |`,
    `| Playwright | ${playwrightVersion()} |`,
    `| CPU | ${cpuModel} |`,
    `| CPU cores | ${String(cpuCount)} |`,
    `| Total RAM | ${totalRamGiB.toFixed(1)} GiB |`,
    `| Viewport | ${viewport === null ? "unset" : `${String(viewport.width)}x${String(viewport.height)}`} (devicePixelRatio ${String(devicePixelRatio)}) |`,
    "",
    "## Measurements",
    "",
    "`time to 500 node elements` polls with `requestAnimationFrame` from document start until the",
    "canvas contains 500 `.react-flow__node` elements, so it includes script evaluation, graph seeding,",
    "React render and React Flow's first layout. It is not a first-paint or first-contentful-paint",
    "number.",
    "",
    "| Measurement | Value |",
    "| --- | --- |",
    `| Time from document start to ${String(NODE_COUNT)} rendered node elements | ${ms(render.timeToNodesMs)} |`,
    `| Interaction frame samples (one zoom step each) | ${String(frames.samples)} |`,
    `| Frame delta min | ${ms(frames.minMs)} |`,
    `| Frame delta median | ${ms(frames.medianMs)} |`,
    `| Frame delta mean | ${ms(frames.meanMs)} |`,
    `| Frame delta max | ${ms(frames.maxMs)} |`,
    "",
    "Frame deltas are `requestAnimationFrame`-to-`requestAnimationFrame` intervals measured while",
    "dispatching alternating zoom wheel events on the canvas pane. Chromium in headless mode does not",
    "wait for a display refresh, so these intervals are not equal to a display frame budget and must not",
    "be read as frames-per-second on real hardware.",
    "",
    "## What this does not establish",
    "",
    "- It does not validate contract semantics or simulation behaviour: the seed is a rendering fixture.",
    "- It does not cover a second browser, a second machine or a cold cache on a different host.",
    "- It does not measure drag latency, tree interaction with 500 nodes, or memory.",
    "- It is not evidence for any release budget; those require repeated, controlled measurement.",
    "",
  ];

  const markdown = lines.join("\n");
  process.stdout.write(markdown);

  mkdirSync(dirname(outputPath), { recursive: true });
  writeFileSync(outputPath, markdown, "utf8");
});

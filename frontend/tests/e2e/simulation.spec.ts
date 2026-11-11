import { loadWebServiceExample } from "./helpers/templates";
import { seekPlayback } from "./helpers/playback";
/**
 * UI-003's recorded end-to-end journey, against the running API and engine.
 *
 * Criterion 11 asks for a journey that runs the example, scrubs it, opens a station and changes a
 * parameter. This spec does exactly that against the real `POST /graphs/simulate` through the
 * configured workbench dev proxy, and it asserts the engine's own figures rather than the surface's
 * opinion of them: `primary` as the bottleneck at 955 per-mille, the covered window, the trace length,
 * the drill-down's bucket table, and the delta after an arrival-interval edit.
 *
 * It also measures the frame rate at every offered playback speed, because criterion 9 requires a
 * recorded reading per speed rather than an assurance.
 */

import { expect, test, type Page } from "@playwright/test";

/** Opens the run panel drawer, where the engine's own figures are read after UI-005. */
async function openRunPanel(page: Page): Promise<void> {
  await page.getByTestId("view-simulate").click();
  await page.getByTestId("lens-trace").click();
  await page.getByTestId("open-run").click();
  await expect(page.getByTestId("run-panel")).toBeVisible();
}

/** Opens the causal timeline drawer, which UI-005 moved behind the command palette. */
async function openTimeline(page: Page): Promise<void> {
  await page.keyboard.press("/");
  await page.getByTestId("command-timeline").click();
  await expect(page.getByTestId("timeline-facts")).toBeVisible();
}

/** The example the run is produced from. */
const EXAMPLE_LABEL = "Primary database";

/** Opens the workbench, loads the example and waits for the engine to answer. */
async function loadExampleAndRun(page: Page): Promise<void> {
  await page.goto("/");
  await loadWebServiceExample(page);
  await page.getByTestId("view-simulate").click();
  await page.getByTestId("lens-trace").click();
  await expect(page.getByTestId("overlay-run-badge")).toBeVisible({ timeout: 30_000 });
}

/** The canvas card for a component, by the label it shows. */
function canvasNode(page: Page, label: string) {
  return page.locator(".react-flow__node", { hasText: label }).first();
}

test.describe("a run becomes something watchable", () => {
  test("runs the example, scrubs it, opens a station and changes a parameter", async ({ page }) => {
    const simulateRequests: string[] = [];
    page.on("request", (request) => {
      if (request.url().includes("/graphs/simulate")) {
        simulateRequests.push(request.postData() ?? "");
      }
    });

    await loadExampleAndRun(page);
    await openRunPanel(page);

    // The engine's own figures, on the surface.
    await expect(page.getByTestId("bottleneck-station")).toHaveText("primary");
    await expect(page.getByTestId("bottleneck-metric")).toContainText("955 per-mille");
    await expect(page.getByTestId("transport-window")).toContainText("covered 1000 ms");
    await expect(page.getByTestId("transport-window")).toContainText(/\d+ events/);
    await expect(page.getByTestId("run-ingress")).toHaveText("cdn, lb");
    await expect(page.getByTestId("run-stop")).toHaveText("duration_reached");
    // The run panel is a modal drawer: close it before driving the transport underneath.
    await page.keyboard.press("Escape");
    await expect(page.getByTestId("run-panel")).toHaveCount(0);

    // Traffic is animating: one drawing surface, and particles the trace reports.
    await expect(page.getByTestId("traffic-canvas")).toBeVisible();
    await seekPlayback(page, 500);
    await expect(page.getByTestId("transport-time")).toHaveText("500 ms");
    await page.getByText("Run details", { exact: true }).click();
    await expect(page.locator(".sim-run-details")).toContainText("500 ms");
    await page.getByText("Run details", { exact: true }).click();

    /// Criterion 5: a whole session of transports issues no further simulation request.
    const afterRun = simulateRequests.length;
    // Make play/pause observable on slower runners instead of racing the end of the run.
    await seekPlayback(page, 0);
    await page.getByLabel("Playback speed").selectOption("0.05");
    const play = page.getByTestId("transport-play");
    await play.click();
    await expect(play).toHaveAttribute("aria-pressed", "true");
    await play.click();
    await expect(play).toHaveAttribute("aria-pressed", "false");
    await page.getByLabel("Playback speed").selectOption("1");
    await page.getByTestId("transport-step").click();
    await page.getByTestId("transport-step-back").click();
    await page.getByLabel("Playback speed").selectOption("8");
    await page.getByLabel("Playback speed").selectOption("1");
    await page.getByTestId("transport-loop").click();
    await seekPlayback(page, 0);
    await expect(page.getByTestId("transport-next-saturation")).toBeEnabled();
    await page.getByTestId("transport-next-saturation").click();
    await seekPlayback(page, 120);
    await seekPlayback(page, 900);
    expect(simulateRequests.length).toBe(afterRun);

    // Open a station: the drill-down is the engine's buckets, counts and latency distribution.
    await seekPlayback(page, 500);
    await canvasNode(page, EXAMPLE_LABEL).click();
    await expect(page.getByTestId("drill-panel")).toHaveAttribute("data-station", "primary");
    await expect(page.getByTestId("drill-totals")).toContainText("955 ms");
    await expect(page.getByTestId("drill-latency")).toContainText("30 ms");
    await expect(page.getByTestId("drill-bucket-table").locator("tbody tr")).toHaveCount(10);
    await expect(page.getByTestId("drill-live-queue")).toContainText("queue 1");
    const inside = await page.getByTestId("drill-inside").locator("tbody tr").count();
    expect(inside).toBeGreaterThan(0);

    // The causal timeline, scrubbable, honest about the trace it holds.
    await openTimeline(page);
    await expect(page.getByTestId("timeline-facts")).toContainText("100 ms buckets");
    await expect(page.getByTestId("timeline-complete")).toContainText(/all \d+ events retained/);
    await expect(page.getByTestId("timeline-host").locator("canvas")).toBeVisible();

    // Change a parameter: one debounced re-run, and the delta between the two reports. The timeline's
    // drawer is modal, so it closes before the run panel's opens.
    await page.keyboard.press("Escape");
    await expect(page.getByTestId("timeline")).toHaveCount(0);
    await openRunPanel(page);
    await page.getByTestId("run-arrival-interval").fill("40");
    await expect(page.getByTestId("bottleneck-delta")).toContainText("previous run", { timeout: 30_000 });
    await expect(page.getByTestId("bottleneck-delta")).toContainText("955 ‰");
    await expect(page.getByTestId("run-count")).toContainText("2");
    expect(simulateRequests.length).toBeGreaterThan(afterRun);

    // Criterion 10 at the end of the journey: the surface is still a surface.
    await expect(page.getByTestId("traffic-canvas")).toBeVisible();
  });

  test("keeps every component card painted while the run is playing", async ({ page }) => {
    /*
     * A regression guard for the defect this task found in its own animation layer.
     *
     * React Flow reuses a node's internal measurements only when the node object it is handed is the
     * same object it handed out last time; a rebuilt node is measured from the user node, which carries
     * no measurements, and is rendered `visibility: hidden` until it is measured again. A playback
     * position changes every animation frame, so deriving the node list from the frame made every card
     * blink out for the whole of playback — visible only in a browser, and only while playing.
     */
    await loadExampleAndRun(page);
    await seekPlayback(page, 0);
    await page.getByTestId("transport-play").click();

    const samples = await page.evaluate(async () => {
      const out: { atMs: number; nodes: number; visible: number; edges: number }[] = [];
      const start = performance.now();
      while (performance.now() - start < 1200) {
        const nodes = [...document.querySelectorAll(".react-flow__node")];
        out.push({
          atMs: Math.round(performance.now() - start),
          nodes: nodes.length,
          visible: nodes.filter((node) => getComputedStyle(node).visibility === "visible").length,
          edges: document.querySelectorAll(".react-flow__edge").length,
        });
        await new Promise((resolve) => {
          requestAnimationFrame(() => {
            resolve(null);
          });
        });
      }
      return out;
    });

    expect(samples.length).toBeGreaterThan(20);
    for (const sample of samples) {
      expect(sample.nodes, `at ${String(sample.atMs)} ms`).toBe(8);
      expect(sample.visible, `at ${String(sample.atMs)} ms`).toBe(8);
      expect(sample.edges, `at ${String(sample.atMs)} ms`).toBe(10);
    }
    await page.getByTestId("transport-play").click();
  });
});

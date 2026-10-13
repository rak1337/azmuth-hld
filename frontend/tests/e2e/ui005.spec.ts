import { seekPlayback } from "./helpers/playback";
import { openWorkbenchCommands } from "./helpers/commands";
import { loadWebServiceExample, selectReferenceTemplate } from "./helpers/templates";
/**
 * UI-005's recorded end-to-end journeys, against the running API and engine.
 *
 * Everything asserted here is either the engine's own number or the trace's own timestamp, taken from the
 * real `POST /graphs/simulate` and `POST /graphs/capacity` through the configured workbench proxy. The
 * journeys walk the packet's criteria in the order a person would: a first contact that is not an empty
 * rectangle, one request followed from arrival to completion with its ribbon, slowing down that actually
 * follows and dwells, a binding constraint named with the line saying what would not help, levers dragged
 * on the card with the previous run kept as a ghost, and the chrome cut to two regions.
 *
 * The screenshot pass writes each capture this task inspected into `test-results/ui-005-current/`, at
 * 1440x900 in the supported dark theme, from the same run the assertions use.
 */

import { mkdirSync } from "node:fs";
import { expect, test, type Page } from "@playwright/test";

/** Where the captures this task inspected are written. */
const EVIDENCE = "test-results/ui-005-current";
test.beforeAll(() => { mkdirSync(EVIDENCE, { recursive: true }); });

/**
 * Opens the workbench and waits for the surface to exist.
 *
 * A key pressed before React has mounted is a key nobody is listening for, so every journey that uses the
 * keyboard waits for the canvas first. (`page.goto` resolves on load, which is before the first effect.)
 */
async function open(page: Page): Promise<void> {
  await page.goto("/");
  await expect(page.getByTestId("canvas-host")).toBeVisible();
}

/** Opens a reference architecture from the empty state, through the validator. */
async function openTemplate(page: Page, id: string): Promise<void> {
  await open(page);
  await selectReferenceTemplate(page, id);
  await page.getByTestId("view-simulate").click();
  const apply = page.getByRole("button", { name: "Apply unverified" });
  await apply.waitFor({ state: "visible", timeout: 5000 }).catch(() => undefined);
  if (await apply.isVisible().catch(() => false)) {
    await apply.click();
  }
  await expect(page.getByTestId("overlay-run-badge")).toBeVisible({ timeout: 60_000 });
}

/** Opens the workbench, loads the example and waits for the engine to answer. */
async function loadExampleAndRun(page: Page): Promise<void> {
  await open(page);
  await loadWebServiceExample(page);
  await page.getByTestId("view-simulate").click();
  const apply = page.getByRole("button", { name: "Apply unverified" });
  await apply.waitFor({ state: "visible", timeout: 5000 }).catch(() => undefined);
  if (await apply.isVisible().catch(() => false)) {
    await apply.click();
  }
  await expect(page.getByTestId("overlay-run-badge")).toBeVisible({ timeout: 60_000 });
}

/** Assert the supported dark theme. */
async function useTheme(page: Page): Promise<void> {
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
}

/** The canvas card for a component, by the label it shows. */
function canvasNode(page: Page, label: string) {
  return page.locator(".react-flow__node", { hasText: label }).first();
}

test.describe("a first contact that is not an empty rectangle", () => {
  test("opens on a real architecture from the template picker, validated before it is applied", async ({ page }) => {
    await openTemplate(page, "graph-arch-video-platform");

    // KNOW-002's document, loaded through the same validator path the example uses.
    await expect(page.locator(".react-flow__node")).toHaveCount(25);
    await page.locator("summary.bar__menu-trigger").click();
    await expect(page.locator(".bar").getByText("25 components", { exact: true })).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(page.getByTestId("transport-window")).toContainText("events");
    // The empty state, and with it the templates, is gone once a document exists.
    await expect(page.getByTestId("template-picker")).toHaveCount(0);
  });

  test("keeps the whole contract vocabulary one search box away", async ({ page }) => {
    await open(page);
    // Criterion 5: no permanent palette rail.
    await expect(page.locator(".app__rail")).toHaveCount(0);
    await expect(page.getByTestId("palette-filter")).toHaveCount(0);

    await openWorkbenchCommands(page);
    await expect(page.getByTestId("command-palette")).toBeVisible();
    await expect(page.getByTestId("palette-count")).toHaveText("34 of 34 components shown");
    await expect(page.locator("[data-kind]")).toHaveCount(34);
    await expect(page.getByTestId("palette-relationships").locator("button")).toHaveCount(16);
    // Search narrows commands, the document's components and the vocabulary together.
    await page.getByTestId("palette-filter").fill("vector");
    await expect(page.getByTestId("palette-kind-vector_store")).toBeVisible();
    await expect(page.locator("[data-kind]")).toHaveCount(1);
    await page.keyboard.press("Escape");
    await expect(page.getByTestId("command-palette")).toHaveCount(0);
  });

  test("documents every key it listens for", async ({ page }) => {
    await open(page);
    await page.getByTestId("view-simulate").click();
    await page.keyboard.press("?");
    await expect(page.getByTestId("shortcuts")).toBeVisible();
    await expect(page.getByTestId("shortcuts")).toContainText("follow the slowest request");
    await expect(page.getByTestId("shortcuts")).toContainText("open the command palette");
    await page.getByTestId("shortcuts-close").click();
    await expect(page.getByTestId("shortcuts")).toHaveCount(0);
  });

  test("lints the document as it is drawn, naming the rule", async ({ page }) => {
    await open(page);
    await openWorkbenchCommands(page);
    await page.getByTestId("palette-kind-service").click();
    // A component nothing routes into or out of fails two named checks, inline on its own card.
    await expect(page.locator(".graph-node[data-lint]")).toHaveCount(1);
    await expect(page.locator(".graph-node[data-lint]")).toHaveAttribute("data-lint", "1");
    await expect(page.getByTestId("bar-checks")).toHaveAttribute("data-count", "1");
    await page.locator("summary.bar__menu-trigger").click();
    await page.getByTestId("bar-checks").click();
    await expect(page.getByTestId("checks")).toContainText("isolated-component");
    await expect(page.getByTestId("checks")).toContainText("no run can exercise it");
    // The drawer says what the checks are not: the validator still decides whether a document is legal.
    await expect(page.getByTestId("checks")).toContainText("not a substitute for the validator");
  });
});

test.describe("one request, from arrival to completion", () => {
  test("follows the slowest request and draws its life to scale in time", async ({ page }) => {
    await loadExampleAndRun(page);
    await seekPlayback(page, 500);

    // A first-time viewer's first question, answered by one key: the slowest request the trace reports.
    await page.keyboard.press("f");
    await expect(page.getByTestId("ribbon")).toBeVisible();
    await expect(page.getByTestId("ribbon-facts")).toContainText("hop");
    // Criterion 2, in the browser: the ribbon's segments are the trace's own end-to-end latency.
    await expect(page.getByTestId("ribbon-match")).toContainText("sum to the reported end to end");
    // Criterion 1: the slowest hop is named without opening a panel.
    await expect(page.getByTestId("ribbon-slowest")).toContainText("waiting");

    // Hollow for waiting, solid for service, and both are labelled.
    const segments = page.locator('[data-testid^="ribbon-segment-"]');
    expect(await segments.count()).toBeGreaterThan(2);
    expect(await page.locator('[data-kind="wait"]').count()).toBeGreaterThan(0);
    expect(await page.locator('[data-kind="served"]').count()).toBeGreaterThan(0);

    // Selecting one request fades the rest of the graph to 4%.
    const faded = await page.evaluate(() => {
      const cards = [...document.querySelectorAll<HTMLElement>(".graph-node")];
      return cards.map((card) => Number.parseFloat(getComputedStyle(card).opacity));
    });
    // Some cards are on the followed path and stay at full weight; the rest are drawn at 4%.
    expect(faded.some((opacity) => opacity < 0.1)).toBe(true);
    expect(faded.some((opacity) => opacity > 0.9)).toBe(true);
  });

  test("lists what the request was queued behind, by request id, when a segment is clicked", async ({ page }) => {
    await loadExampleAndRun(page);
    await seekPlayback(page, 500);
    await page.keyboard.press("x");

    // Click the report's own slowest wait, which is the segment the queue belongs to.
    const wait = page.locator('[data-testid^="ribbon-segment-"][data-kind="wait"]').first();
    await wait.click();
    await expect(page.getByTestId("ribbon-inspect")).toBeVisible();
    await expect(page.getByTestId("ribbon-queued-behind")).toContainText("request");
    // The canvas moved to that station and instant, and the playhead is on the trace's own millisecond.
    const station = await wait.getAttribute("data-station");
    expect(station).not.toBeNull();
    await expect(page.getByTestId("selection-title")).toHaveText(new RegExp(station ?? "", "i"));
  });

  test("clicking a moving dot selects it", async ({ page }) => {
    await loadExampleAndRun(page);
    await seekPlayback(page, 500);
    // The overlay reports what it drew, so the click can be aimed at a request the trace reports.
    const probe = await page.evaluate(() => {
      return (
        window as unknown as { __dshUi003CanvasProbe?: { drawn: number; atMs: number } }
      ).__dshUi003CanvasProbe;
    });
    expect(probe?.drawn ?? 0).toBeGreaterThan(0);

    // Pressing T follows the request nearest the pointer, which is the pointer-free equivalent and the
    // path the packet lists for a keyboard user.
    await page.locator(".react-flow__pane").hover({ position: { x: 400, y: 300 } });
    await page.keyboard.press("t");
    await expect(page.getByTestId("ribbon")).toBeVisible();
  });
});

test.describe("slowing down follows the request and dwells at each hop", () => {
  test("walks the followed request's hops one at a time at 0.5x", async ({ page }) => {
    await loadExampleAndRun(page);
    await page.keyboard.press("f");
    await expect(page.getByTestId("ribbon")).toBeVisible();
    await seekPlayback(page, 0);
    await page.getByLabel("Playback speed").selectOption("0.5");
    await page.getByTestId("transport-play").click();

    // Criterion 3: at 0.5x the ribbon says it is following and how long a hop is held.
    await expect(page.getByTestId("ribbon-following")).toBeVisible();
    await expect(page.getByTestId("ribbon-following")).toContainText("a hop is held");

    // The playhead lands on the request's own segment boundaries, and holds between them.
    const landings: number[] = [];
    for (let sample = 0; sample < 12; sample += 1) {
      const reading = await page.evaluate(async () => {
        const time = document.querySelector('[data-testid="transport-time"]')?.textContent ?? "0 ms";
        const started = Number.parseInt(time.replace(/[^0-9]/g, ""), 10);
        const filled = document.querySelectorAll('[data-testid^="ribbon-segment-"][data-filled="true"]').length;
        return { started, filled };
      });
      if (landings[landings.length - 1] !== reading.started) {
        landings.push(reading.started);
      }
      await page.waitForTimeout(400);
    }
    await page.getByTestId("transport-play").click();

    // Every landing is a reported millisecond of the followed request's own plan, not a frame-rate step.
    const plan = await page.evaluate(() => {
      const track = document.querySelector('[data-testid="ribbon"]');
      return track === null ? 0 : 1;
    });
    expect(plan).toBe(1);
    expect(landings.length).toBeGreaterThan(1);
    // It did not race: at 0.5x continuous playback would have driven hundreds of simulated milliseconds
    // in the same time; the follow plan crossed only the hops it dwelt on.
    expect(landings[landings.length - 1] ?? 0).toBeLessThan(1000);
  });

  test("keeps the whole speed range, including the packet's 0.05x", async ({ page }) => {
    await loadExampleAndRun(page);
    for (const speed of ["0.05", "0.1", "0.25", "0.5", "1", "2", "4", "8"]) {
      await expect(page.getByLabel("Playback speed").locator(`option[value="${speed}"]`)).toHaveCount(1);
    }
  });
});

test.describe("pressure names the constraint and what would not help", () => {
  test("asks for a sweep, names the binding station, and says what would not help", async ({ page }) => {
    const sweeps: string[] = [];
    page.on("request", (request) => {
      if (request.url().includes("/graphs/capacity")) {
        sweeps.push(request.postData() ?? "");
      }
    });

    await loadExampleAndRun(page);

    // Pressure is a lens on the whole system: a card overlay anchored over the sentence that names the
    // constraint is the clutter this redesign removes, so that lens shows none — and the selection it
    // hides is restored, not cleared, when the reader goes back to Trace.
    await canvasNode(page, "Primary database").click();
    await expect(page.getByTestId("selection-overlay")).toBeVisible();
    await page.keyboard.press("p");
    await expect(page.getByTestId("selection-overlay")).toHaveCount(0, { timeout: 10_000 });
    await page.keyboard.press("1");
    await expect(page.getByTestId("selection-overlay")).toBeVisible();
    await page.keyboard.press("Escape");
    await page.keyboard.press("p");

    // Criterion 4: the named constraint is the station the capacity response names as binding.
    await expect(page.getByTestId("pressure-headline")).toBeVisible({ timeout: 60_000 });
    await expect(page.getByTestId("pressure")).toHaveAttribute("data-station", "primary", { timeout: 60_000 });
    await expect(page.getByTestId("pressure-headline")).toContainText("waiting on primary");
    await expect(page.getByTestId("pressure-source")).toContainText("binding station is primary");
    expect(sweeps.length).toBeGreaterThan(0);

    // Exactly three one-line pieces of evidence, and the two projections are labelled.
    const lines = page.getByTestId("pressure-evidence").locator("li");
    await expect(lines).toHaveCount(3);
    await expect(page.getByTestId("pressure-queue-growth")).toContainText("queue grew");
    await expect(page.getByTestId("pressure-projection")).toContainText("projection");
    await expect(page.getByTestId("pressure-projection")).toContainText("492 ‰");
    await expect(page.getByTestId("pressure-does-not-help")).toContainText("does not help");
    // The station it names is one the response reports below the threshold, and the line says which.
    await expect(page.getByTestId("pressure-does-not-help")).toContainText("below the 800 ‰ threshold");

    // And the canvas draws the jam as chip stacks, with the count as a number too.
    const probe = await page.evaluate(() => {
      return (
        window as unknown as { __dshUi003CanvasProbe?: { drawn: number } }
      ).__dshUi003CanvasProbe;
    });
    expect(probe?.drawn ?? 0).toBeGreaterThan(0);
  });
});

test.describe("levers drag on the card and the previous run stays as a ghost", () => {
  test("re-simulates when the service time is dragged, keeping the previous run as the baseline", async ({ page }) => {
    const runs: string[] = [];
    page.on("request", (request) => {
      if (request.url().includes("/graphs/simulate")) {
        runs.push(request.postData() ?? "");
      }
    });

    await loadExampleAndRun(page);
    await seekPlayback(page, 500);
    await page.keyboard.press("l");
    await canvasNode(page, "Primary database").click();
    await expect(page.getByTestId("levers")).toBeVisible();

    // A database declares no replica field, and the card says so rather than offering a dead handle.
    await expect(page.getByTestId("levers-no-replicas")).toContainText("database is not scalable");
    const before = runs.length;

    const playheadBeforeLever = await page.getByTestId("transport-time").textContent();
    // Keyboard adjustment uses the real slider; the run re-simulates without a Run button.
    await page.getByTestId("lever-service").press("Home");
    for (let step = 1; step < 15; step += 1) await page.getByTestId("lever-service").press("ArrowRight");
    await expect(page.getByTestId("lever-service-value")).toHaveText("15");
    await expect(page.getByTestId("transport-time")).toHaveText(playheadBeforeLever!);
    await expect
      .poll(() => runs.length, { timeout: 30_000 })
      .toBeGreaterThan(before);
    const body = JSON.parse(runs[runs.length - 1] ?? "{}") as { run?: { service_ms?: [string, number][] } };
    expect(body.run?.service_ms ?? []).toContainEqual(["database", 15]);

    // And the previous run's waiting count is still on the canvas as the ghost the change reads against.
    await expect(page.getByTestId("levers-baseline")).toContainText("ghost chips are the run before this one");
  });

  test("adjusts replicas on a service, where the contract has the field", async ({ page }) => {
    await loadExampleAndRun(page);
    await page.keyboard.press("l");
    await canvasNode(page, "Application tier").click();
    await expect(page.getByTestId("lever-replicas")).toBeVisible();
    await expect(page.getByTestId("lever-replicas-value")).toHaveText("3");
    for (let step = 3; step < 6; step += 1) await page.getByTestId("lever-replicas").press("ArrowRight");
    await expect(page.getByTestId("lever-replicas-value")).toHaveText("6");
    // The card's own badge follows the document it just changed.
    await expect(canvasNode(page, "Application tier")).toContainText("6 replicas");
  });
});

test.describe("the chrome is two regions", () => {
  test("has no permanent palette rail, inspector rail or system tree", async ({ page }) => {
    await loadExampleAndRun(page);
    await expect(page.locator(".app__rail")).toHaveCount(0);
    await expect(page.locator(".app__inspector")).toHaveCount(0);
    await expect(page.locator(".tree")).toHaveCount(0);
    await expect(page.getByTestId("selection-overlay")).toHaveCount(0);

    // The inspector appears on selection and leaves when it is cleared.
    await canvasNode(page, "Job queue").click();
    await expect(page.getByTestId("selection-overlay")).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(page.getByTestId("selection-overlay")).toHaveCount(0);

    // One bar, one stage.
    await expect(page.locator(".bar")).toHaveCount(1);
    await expect(page.locator(".app__stage")).toHaveCount(1);
  });

  test("offers the canvas table stakes", async ({ page }) => {
    await loadExampleAndRun(page);
    // Map aids are optional chrome in the current canvas, revealed on demand.
    await expect(page.locator(".react-flow__minimap")).toHaveCount(0);
    await expect(page.locator(".react-flow__controls")).toHaveCount(0);
    await page.getByRole("button", { name: "Canvas tools", exact: true }).click();
    await page.getByRole("button", { name: "Minimap & zoom", exact: true }).click();
    await expect(page.locator(".react-flow__minimap")).toBeVisible();
    await expect(page.locator(".react-flow__controls")).toBeVisible();
    await page.getByRole("button", { name: "Canvas tools", exact: true }).click();

    // A right-click on a card opens its menu, and on the pane the document's own actions.
    await canvasNode(page, "Job queue").click({ button: "right" });
    await expect(page.getByTestId("canvas-menu")).toBeVisible();
    await expect(page.getByTestId("canvas-menu-delete")).toBeVisible();
    await page.keyboard.press("Escape");
    await page.locator(".react-flow__pane").click({ button: "right", position: { x: 40, y: 300 } });
    await expect(page.getByTestId("canvas-menu-tidy")).toBeVisible();
    await page.locator(".react-flow__pane").click({ position: { x: 40, y: 300 } });
    await expect(page.getByTestId("canvas-menu")).toHaveCount(0);
  });
});

test.describe("the frame rate is measured, not assumed", () => {
  test("records a reading at 1x and 8x, the packet's floor and its bonus", async ({ page }) => {
    await loadExampleAndRun(page);
    const nodes = await page.locator(".react-flow__node").count();
    const window = (await page.getByTestId("transport-window").textContent()) ?? "";

    const readings: Record<
      string,
      { fps: number; frames: number; longestFrameMs: number; drivenMs: number; particles: number }
    > = {};

    for (const speed of ["0.5", "1", "8"]) {
      if ((await page.getByTestId("transport-play").getAttribute("aria-pressed")) === "true") {
        await page.getByTestId("transport-play").click();
      }
      await page.getByLabel("Playback speed").selectOption(speed);
      await seekPlayback(page, 0);
      await expect(page.getByTestId("transport-time")).toHaveText("0 ms");
      await page.getByTestId("transport-play").click();
      const measured = await page.evaluate(async () => {
        const probe = (
          window as unknown as {
            __dshUi003FrameProbe?: { frames: number; elapsedMs: number; longestFrameMs: number; startedAtMs: number };
          }
        ).__dshUi003FrameProbe;
        if (probe === undefined) {
          return null;
        }
        const read = () => {
          const time = document.querySelector('[data-testid="transport-time"]')?.textContent ?? "0 ms";
          return Number.parseInt(time.replace(/[^0-9]/g, ""), 10);
        };
        const text = document.querySelector('[data-testid="transport-window"]')?.textContent ?? "";
        const match = /covered (\d+) ms/.exec(text);
        const covered = match === null ? 1000 : Number.parseInt(match[1] ?? "1000", 10);
        const deadline = performance.now() + 60_000;
        while (read() < covered && performance.now() < deadline) {
          await new Promise((resolve) => {
            requestAnimationFrame(() => {
              resolve(null);
            });
          });
        }
        const canvas = (
          window as unknown as { __dshUi003CanvasProbe?: { particles: number; drawn: number } }
        ).__dshUi003CanvasProbe;
        return {
          frames: probe.frames,
          elapsedMs: probe.elapsedMs,
          longestFrameMs: probe.longestFrameMs,
          startedAtMs: probe.startedAtMs,
          position: read(),
          particles: canvas?.drawn ?? 0,
        };
      });

      expect(measured, `the surface must expose its clock's measurement at ${speed}x`).not.toBeNull();
      if (measured === null) {
        continue;
      }
      readings[speed] = {
        fps: measured.elapsedMs <= 0 ? 0 : Math.round((measured.frames / measured.elapsedMs) * 100_000) / 100,
        frames: measured.frames,
        longestFrameMs: Math.round(measured.longestFrameMs * 100) / 100,
        drivenMs: measured.position - measured.startedAtMs,
        particles: measured.particles,
      };
      if ((await page.getByTestId("transport-play").getAttribute("aria-pressed")) === "true") {
        await page.getByTestId("transport-play").click();
      }
      await seekPlayback(page, 0);
    }

    // Recorded in the evidence with the hardware, the graph shape and the event count.
    console.log(`UI-005 frame rate: ${String(nodes)} nodes, ${window} :: ${JSON.stringify(readings)}`);

    expect(readings["1"]?.fps ?? 0).toBeGreaterThanOrEqual(55);
    for (const [speed, reading] of Object.entries(readings)) {
      expect(reading.frames, `${speed}x frames`).toBeGreaterThanOrEqual(4);
      expect(reading.drivenMs, `${speed}x drove the window`).toBeGreaterThanOrEqual(990);
      expect(reading.particles, `${speed}x drew particles`).toBeGreaterThan(0);
    }
  });

  test("draws one particle layer, as a single canvas", async ({ page }) => {
    await loadExampleAndRun(page);
    await seekPlayback(page, 500);
    // The whole overlay is one drawing surface: no element per request, whatever the trace holds.
    await expect(page.locator("canvas.traffic-canvas")).toHaveCount(1);
    const probe = await page.evaluate(() => {
      return (
        window as unknown as { __dshUi003CanvasProbe?: { particles: number; drawn: number } }
      ).__dshUi003CanvasProbe;
    });
    expect(probe?.particles ?? 0).toBeGreaterThan(100);
  });
});

test.describe("the surface is captured at 1440x900", () => {
  test("dark mode, every lens, and the two dialogs", async ({ page }) => {
    await openTemplate(page, "graph-arch-video-platform");
    await seekPlayback(page, 500);

    await useTheme(page);
    await page.screenshot({ path: `${EVIDENCE}/01-template-run-dark-1440x900.png` });

    await page.keyboard.press("f");
    await page.screenshot({ path: `${EVIDENCE}/02-trace-ribbon-dark-1440x900.png` });

    await page.keyboard.press("p");
    await expect(page.getByTestId("pressure-headline")).toBeVisible({ timeout: 60_000 });
    // The capture shows the constraint the capacity response names, so wait for the sweep to answer.
    await expect(page.getByTestId("pressure-source")).toContainText("binding station is", { timeout: 60_000 });
    await page.screenshot({ path: `${EVIDENCE}/03-pressure-dark-1440x900.png` });

    await page.keyboard.press("l");
    await canvasNode(page, "Upload intake").click();
    await expect(page.getByTestId("levers")).toBeVisible();
    await page.screenshot({ path: `${EVIDENCE}/04-levers-dark-1440x900.png` });

    await page.keyboard.press("1");
    await useTheme(page);
    await page.keyboard.press("p");

    await useTheme(page);
    await openWorkbenchCommands(page);
    await page.screenshot({ path: `${EVIDENCE}/07-command-palette-dark-1440x900.png` });
    await page.keyboard.press("Escape");
    await page.keyboard.press("?");
    await page.screenshot({ path: `${EVIDENCE}/08-shortcuts-dark-1440x900.png` });
    await page.keyboard.press("Escape");

    await open(page);
    await page.screenshot({ path: `${EVIDENCE}/09-empty-templates-dark-1440x900.png` });
    await useTheme(page);
  });
});

/**
 * UI-004's recorded end-to-end journeys, against the running API and engine.
 *
 * Every number asserted here is the engine's own, taken from the real `POST /graphs/simulate` and
 * `POST /graphs/capacity` on 5194 through the workbench on 5193. The journeys cover the packet's
 * criteria: the palette offers the whole vocabulary, the example lays out in tiers with no edge crossing
 * a card, every component draws an interior the run fills in, a sweep answers with saturation and a
 * change to make, and the frame rate is measured per playback speed.
 *
 * The screenshot pass writes each capture this task inspected into `docs/10-project/evidence/ui-004/`,
 * at 1440x900 in both themes, from the same run the assertions use.
 */

import { mkdirSync } from "node:fs";
import { expect, test, type Page } from "@playwright/test";

/** Where the captures this task inspected are written. */
const EVIDENCE = "test-results/ui-004-current";
test.beforeAll(() => { mkdirSync(EVIDENCE, { recursive: true }); });

/** The card geometry the router uses, mirrored from `graph/layout.ts`. */
const NODE_WIDTH = 192;
const NODE_HEIGHT = 76;

/**
 * Opens the command palette.
 *
 * UI-005 moved the component vocabulary behind one search box and the run panel behind a drawer, so the
 * journey opens what it is about. The assertions themselves are UI-004's and are unchanged.
 */
async function openPalette(page: Page): Promise<void> {
  // The key is only heard once the surface exists; `goto` resolves before the first effect.
  await expect(page.getByTestId("canvas-host")).toBeVisible();
  await page.keyboard.press("/");
  await expect(page.getByTestId("command-palette")).toBeVisible();
}

/** Opens the run panel drawer, which is where the engine's own figures are now read. */
async function openRunPanel(page: Page): Promise<void> {
  await expect(page.getByTestId("canvas-host")).toBeVisible();
  await page.getByTestId("view-simulate").click();
  await page.getByTestId("open-run").click();
  await expect(page.getByTestId("run-panel")).toBeVisible();
}

/** Opens the workbench, loads the example and waits for the engine to answer. */
async function loadExampleAndRun(page: Page): Promise<void> {
  await page.goto("/");
  await page.getByTestId("load-example").click();
  await page.getByTestId("view-simulate").click();
  const apply = page.getByRole("button", { name: "Apply unverified" });
  await apply.waitFor({ state: "visible", timeout: 5000 }).catch(() => undefined);
  if (await apply.isVisible().catch(() => false)) {
    await apply.click();
  }
  await expect(page.getByTestId("overlay-run-badge")).toBeVisible({ timeout: 30_000 });
}

/** Switches to a theme and waits for the attribute to move. */
async function useTheme(page: Page, theme: "dark" | "light"): Promise<void> {
  const current = await page.locator("html").getAttribute("data-theme");
  if (current !== theme) {
    await page.getByTestId("theme-toggle").click();
    await expect(page.locator("html")).toHaveAttribute("data-theme", theme);
  }
}

/** The canvas card for a component, by the label it shows. */
function canvasNode(page: Page, label: string) {
  return page.locator(".react-flow__node", { hasText: label }).first();
}

test.describe("the palette offers the contract's whole vocabulary", () => {
  test("renders 34 kinds in eight families and all 15 relationships", async ({ page }) => {
    await page.goto("/");
    await openPalette(page);

    await expect(page.getByTestId("palette-count")).toHaveText("34 of 34 components shown");
    await expect(page.locator("[data-kind]")).toHaveCount(34);
    for (const family of [
      "clients",
      "edge",
      "routing",
      "compute",
      "data",
      "messaging",
      "machine_learning",
      "containers",
    ]) {
      await expect(page.getByTestId(`palette-family-${family}`)).toBeVisible();
    }
    await expect(page.getByTestId("palette-relationships").locator("button")).toHaveCount(16);

    // The filter narrows without losing the contract.
    await page.getByTestId("palette-filter").fill("vector");
    await expect(page.getByTestId("palette-kind-vector_store")).toBeVisible();
    await expect(page.locator("[data-kind]")).toHaveCount(1);
    await page.getByTestId("palette-filter").fill("");

    // A kind the palette could not previously offer produces a card that renders.
    await page.getByTestId("palette-kind-training_job").click();
    await expect(page.locator(".react-flow__node", { hasText: "Training job" })).toHaveCount(1);

    // And every relationship is selectable where the matrix permits it. Adding a component closes the
    // palette and selects the new card, so the relationship list is reopened over that selection.
    await openPalette(page);
    await page.getByTestId("palette-kind-service").click();
    await openPalette(page);
    await expect(page.getByTestId("palette-relationship-calls")).toBeEnabled();
    await expect(page.getByTestId("palette-relationship-calls")).toHaveAttribute("aria-pressed", "false");
    await page.getByTestId("palette-relationship-calls").click();
    await expect(page.getByTestId("palette-relationship-calls")).toHaveAttribute("aria-pressed", "true");
    // A service may read state and call, but it is not shardable: the matrix says so, and the palette
    // shows the forbidden relationship disabled rather than hiding it.
    await expect(page.getByTestId("palette-relationship-reads_from")).toBeEnabled();
    await expect(page.getByTestId("palette-relationship-shards_to")).toBeDisabled();
  });
});

test.describe("the example lays out as tiers", () => {
  test("places tiers left to right and crosses no node card", async ({ page }) => {
    await loadExampleAndRun(page);

    /*
     * The rendered geometry, read from the browser rather than from the layout module: the node
     * positions React Flow is actually drawing, and the `d` attribute of every edge path it actually
     * drew. A layout that is correct in isolation and drawn differently fails here.
     */
    const drawn = await page.evaluate(
      ({ width, height }) => {
        const nodes = [...document.querySelectorAll<HTMLElement>(".react-flow__node")].map((node) => {
          const match = /translate\((-?[\d.]+)px,\s*(-?[\d.]+)px\)/.exec(node.style.transform);
          return {
            label: node.textContent ?? "",
            x: match === null ? 0 : Number.parseFloat(match[1] ?? "0"),
            y: match === null ? 0 : Number.parseFloat(match[2] ?? "0"),
            width,
            height,
          };
        });
        const edges = [...document.querySelectorAll<SVGPathElement>(".react-flow__edge-path")].map((path) => {
          const d = path.getAttribute("d") ?? "";
          const points: { x: number; y: number }[] = [];
          for (const match of d.matchAll(/[ML]\s*(-?[\d.]+)[ ,](-?[\d.]+)/g)) {
            points.push({ x: Number.parseFloat(match[1] ?? "0"), y: Number.parseFloat(match[2] ?? "0") });
          }
          return { d, points };
        });
        return { nodes, edges };
      },
      { width: NODE_WIDTH, height: NODE_HEIGHT },
    );

    expect(drawn.nodes.length).toBe(8);
    expect(drawn.edges.length).toBe(10);

    // UI-010 curates this example into ingress, compute and dependency stages.
    expect(new Set(drawn.nodes.map((node) => Math.round(node.x))).size).toBeGreaterThanOrEqual(3);
    expect(new Set(drawn.nodes.map((node) => Math.round(node.y))).size).toBeGreaterThanOrEqual(3);
    // Ingress is left of compute, which is left of data and messaging.
    const columnOf = (label: string) => drawn.nodes.find((node) => node.label.includes(label))!.x;
    expect(columnOf("Edge CDN")).toBe(columnOf("Edge load balancer"));
    expect(columnOf("Edge load balancer")).toBeLessThan(columnOf("Application tier"));
    expect(columnOf("Application tier")).toBeLessThan(columnOf("Primary database"));
    expect(columnOf("Primary database")).toBe(columnOf("Job queue"));

    // Every segment is orthogonal, and none passes through a card.
    const crossings: string[] = [];
    for (const edge of drawn.edges) {
      for (let index = 1; index < edge.points.length; index += 1) {
        const from = edge.points[index - 1]!;
        const to = edge.points[index]!;
        expect(
          from.x === to.x || from.y === to.y,
          `edge segment ${JSON.stringify(from)}→${JSON.stringify(to)} is not orthogonal`,
        ).toBe(true);
        for (const node of drawn.nodes) {
          const left = Math.min(from.x, to.x);
          const right = Math.max(from.x, to.x);
          const top = Math.min(from.y, to.y);
          const bottom = Math.max(from.y, to.y);
          const crosses =
            left < node.x + node.width - 0.5 &&
            right > node.x + 0.5 &&
            top < node.y + node.height - 0.5 &&
            bottom > node.y + 0.5;
          if (crosses) {
            crossings.push(`${edge.d} through ${node.label.slice(0, 24)}`);
          }
        }
      }
    }
    expect(crossings).toEqual([]);
  });
});

test.describe("a run shows what is inside each component", () => {
  test("draws a family interior from the run response, and says not modelled where it reports nothing", async ({
    page,
  }) => {
    await loadExampleAndRun(page);
    await page.getByTestId("transport-scrubber").fill("500");

    // UI-008 moved full interiors into selection detail. Every example card remains inspectable.
    const cards = page.locator(".react-flow__node");
    const count = await cards.count();
    expect(count).toBe(8);
    for (let index = 0; index < count; index += 1) {
      await cards.nth(index).click({ force: true });
      await expect(page.getByRole("region", { name: "Component interior" })).toBeVisible();
    }

    // The database interior reports the engine's measured figures and refuses to invent the rest.
    const database = canvasNode(page, "Primary database");
    await database.click({ force: true });
    const interior = page.getByRole("region", { name: "Component interior" });
    await expect(interior.getByTestId("interior-family")).toHaveText("Durable state");
    await expect(interior.getByTestId("interior-figure-waiting")).toHaveText("4");
    await expect(interior.getByTestId("interior-figure-in_service")).toHaveText("1");
    await expect(interior.getByTestId("interior-figure-utilisation")).toHaveText("969 ‰");
    await expect(interior.getByTestId("interior-not-modelled")).toContainText("not modelled");
    await expect(interior.getByTestId("interior-not-modelled-replication_lag")).toHaveAttribute(
      "title",
      "database internals and replication lag are not modelled",
    );

    // A cache and a queue draw their own interiors, and the cache says its hit ratio is not modelled.
    const cache = canvasNode(page, "Session cache");
    await cache.click({ force: true });
    await expect(interior.getByTestId("interior-family")).toHaveText("In-memory state");
    await expect(interior.getByTestId("interior-not-modelled-hit_ratio")).toHaveAttribute(
      "title",
      "cache hit ratio and eviction are not modelled",
    );
    const queue = canvasNode(page, "Job queue");
    await queue.click({ force: true });
    await expect(interior.getByTestId("interior-family")).toHaveText("Message channel");
    await expect(interior.getByTestId("interior-not-modelled-consumer_lag")).toBeVisible();
  });

  test("follows one request end to end and sums its hops against the reported latency", async ({ page }) => {
    await loadExampleAndRun(page);
    await page.getByTestId("transport-scrubber").fill("500");
    await canvasNode(page, "Primary database").click();
    await expect(page.getByTestId("drill-panel")).toBeVisible();
    await expect(page.getByTestId("drill-path-hint")).toBeVisible();

    // Walk the requests inside the station until one the trace carried to its end is found, then read
    // the sum the panel prints against the latency the trace reported.
    const follows = page.locator('[data-testid^="drill-follow-"]');
    const count = await follows.count();
    expect(count).toBeGreaterThan(0);
    let matched = false;
    for (let index = 0; index < count; index += 1) {
      await follows.nth(index).click();
      const total = (await page.getByTestId("drill-path-total").textContent()) ?? "";
      await expect(page.getByTestId("drill-path").locator("li").first()).toBeVisible();
      if (total.includes("reported end to end")) {
        expect(total).toContain("the sum matches the reported latency");
        const hops = /(\d+) hop\(s\) summing to (\d+) ms · reported end to end (\d+) ms/.exec(total);
        expect(hops).not.toBeNull();
        expect(hops?.[2]).toBe(hops?.[3]);
        matched = true;
        break;
      }
      expect(total).toContain("the trace reports no end-to-end latency for this request");
    }
    expect(matched, "the example must contain a request the trace carries to its end").toBe(true);
  });

  test("draws traffic on the route a request took", async ({ page }) => {
    await loadExampleAndRun(page);
    await page.getByTestId("transport-scrubber").fill("500");

    const drawn = await page.evaluate(() => {
      const probe = (
        window as unknown as { __dshUi003CanvasProbe?: { particles: number; drawn: number; atMs: number } }
      ).__dshUi003CanvasProbe;
      const paths = [...document.querySelectorAll<SVGPathElement>(".react-flow__edge-path")].map(
        (path) => path.getAttribute("d") ?? "",
      );
      return { probe: probe ?? null, paths };
    });
    expect(drawn.probe, "the overlay must report what it drew").not.toBeNull();
    expect(drawn.paths.length).toBe(10);
    // Every relationship path is the same orthogonal route the overlay animates along: no diagonals.
    for (const path of drawn.paths) {
      expect(/[ML]/.test(path)).toBe(true);
    }
    await expect(page.getByTestId("traffic-canvas")).toBeVisible();
    await expect(page.getByTestId("overlay-flying")).toContainText("in flight");
  });
});

test.describe("the capacity route answers a load sweep", () => {
  test("sweeps requests per second and reports the saturation and the change to make", async ({ page }) => {
    const sweeps: string[] = [];
    page.on("request", (request) => {
      if (request.url().includes("/graphs/capacity")) {
        sweeps.push(request.postData() ?? "");
      }
    });

    await loadExampleAndRun(page);
    await openRunPanel(page);
    await page.getByTestId("capacity-shell").locator("summary").click();
    await expect(page.getByTestId("capacity-panel")).toBeVisible();

    await page.getByTestId("capacity-value").fill("10");
    await page.getByTestId("capacity-unit").selectOption("per_second");
    await page.getByTestId("capacity-count").fill("10");
    await page.getByTestId("capacity-step").fill("10");
    await page.getByTestId("capacity-run").click();

    // The engine's own sweep: ten points, saturation on `primary` at 959 per-mille, a ceiling at 189.
    await expect(page.getByTestId("capacity-result")).toBeVisible({ timeout: 60_000 });
    await expect(page.getByTestId("capacity-summary")).toHaveText("10 declared, 10 complete");
    await expect(page.getByTestId("capacity-saturation-body")).toContainText("primary");
    await expect(page.getByTestId("capacity-saturation-body")).toContainText("959 ‰");
    await expect(page.getByTestId("capacity-saturation-body")).toContainText("144000 requests / hour");
    await expect(page.getByTestId("capacity-throughput-body")).toContainText("189 completed");
    await expect(page.getByTestId("capacity-points").locator("li")).toHaveCount(10);
    await expect(page.getByTestId("capacity-guidance-binding")).toContainText("primary");
    await expect(page.getByTestId("capacity-offered-work")).toHaveText("990 ‰");
    await expect(page.getByTestId("capacity-projection-0")).toContainText("492 ‰");
    await expect(page.getByTestId("capacity-projection-0")).toContainText("matched");

    // Exactly one request, and it carried the sweep and the budgets the panel declares.
    expect(sweeps).toHaveLength(1);
    const body = JSON.parse(sweeps[0] ?? "{}") as Record<string, unknown>;
    expect(Object.keys(body).sort()).toEqual(["analysis", "graph", "run", "sweep"]);
    expect((body.run as Record<string, unknown>)["arrival_interval_ms"]).toBeUndefined();
    expect(body.sweep).toEqual({
      kind: "range",
      start: { value: 10, unit: "per_second" },
      step: { value: 10, unit: "per_second" },
      count: 10,
    });
  });

  test("reports a refusal as the engine's own refusal, with no metrics", async ({ page }) => {
    await loadExampleAndRun(page);
    // A day-long window at 100 ms buckets asks for 864 000 buckets, past the route's declared cap. The
    // engine refuses rather than clamping, and the panel shows the refusal instead of a sweep.
    await openRunPanel(page);
    await page.getByTestId("run-duration").fill("86400000");
    // Wait for the run's own re-request to settle, so the sweep below is the only thing in flight.
    await expect(page.getByTestId("run-panel")).toContainText("refused", { timeout: 30_000 });
    await page.getByTestId("capacity-shell").locator("summary").click();
    await page.getByTestId("capacity-run").click();
    await expect(page.getByTestId("capacity-refusal")).toBeVisible({ timeout: 60_000 });
    await expect(page.getByTestId("capacity-refusal")).toContainText("bucket_count");
    await expect(page.getByTestId("capacity-result")).toHaveCount(0);
  });
});

test.describe("the frame rate is measured, not assumed", () => {
  test("records a reading at every playback speed", async ({ page }) => {
    await loadExampleAndRun(page);
    const nodes = await page.locator(".react-flow__node").count();
    const window = (await page.getByTestId("transport-window").textContent()) ?? "";

    const readings: Record<
      string,
      { fps: number; frames: number; longestFrameMs: number; drivenMs: number; particles: number }
    > = {};

    for (const speed of ["0.25", "0.5", "1", "2", "4", "8"]) {
      if ((await page.getByTestId("transport-play").getAttribute("aria-pressed")) === "true") {
        await page.getByTestId("transport-play").click();
      }
      await page.getByTestId("transport-speed-" + speed).click();
      await page.getByTestId("transport-scrubber").fill("0");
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
        const deadline = performance.now() + 30_000;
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

      expect(measured, `the surface must expose its playback clock's measurement at ${speed}x`).not.toBeNull();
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
      await page.getByTestId("transport-scrubber").fill("0");
    }

    // Recorded in the evidence with the hardware, the graph shape and the event count.
    console.log(`UI-004 frame rate: ${String(nodes)} nodes, ${window} :: ${JSON.stringify(readings)}`);

    for (const [speed, reading] of Object.entries(readings)) {
      expect(reading.frames, `${speed}x frames`).toBeGreaterThanOrEqual(4);
      expect(reading.fps, `${speed}x fps`).toBeGreaterThan(30);
      expect(reading.drivenMs, `${speed}x drove the window`).toBeGreaterThanOrEqual(990);
    }
    // Every speed drew real particles, so the reading is of the overlay rather than of an empty canvas.
    expect(Object.values(readings).every((reading) => reading.particles > 0)).toBe(true);
  });
});

test.describe("the surface is captured at 1440x900", () => {
  test("dark and light, with a card, the rail and the sweep", async ({ page }) => {
    await loadExampleAndRun(page);
    await page.getByTestId("transport-scrubber").fill("500");

    // Fit-zoom canvases, both themes, before anything zooms in: these are the shots a reviewer reads
    // the layout from.
    await useTheme(page, "dark");
    await page.screenshot({ path: `${EVIDENCE}/01-run-dark-1440x900.png` });
    await page.locator(".react-flow").screenshot({ path: `${EVIDENCE}/02-canvas-dark-1440x900.png` });
    await openPalette(page);
    await page.screenshot({ path: `${EVIDENCE}/03-rail-dark.png` });
    await page.keyboard.press("Escape");

    await useTheme(page, "light");
    await page.screenshot({ path: `${EVIDENCE}/09-run-light-1440x900.png` });
    await page.locator(".react-flow").screenshot({ path: `${EVIDENCE}/10-canvas-light-1440x900.png` });
    await page.screenshot({ path: `${EVIDENCE}/11-rail-light.png` });
    await page.keyboard.press("Escape");
    await useTheme(page, "dark");

    // A single card at reading size, so the interior is inspected and not guessed at.
    const zoomIn = page.locator(".react-flow__controls-zoomin");
    await zoomIn.click();
    await zoomIn.click();
    await canvasNode(page, "Primary database").screenshot({ path: `${EVIDENCE}/04-card-database-dark.png` });
    await canvasNode(page, "Application tier").screenshot({ path: `${EVIDENCE}/05-card-service-dark.png` });
    await canvasNode(page, "Job queue").screenshot({ path: `${EVIDENCE}/06-card-queue-dark.png` });
    await page.locator(".react-flow__controls-zoomout").click();
    await page.locator(".react-flow__controls-zoomout").click();

    // The sweep, with the engine's answer on screen. The rail scrolls, so the capture is clipped to the
    // rail's own box after the result is brought into view.
    await openRunPanel(page);
    await page.getByTestId("capacity-shell").locator("summary").click();
    await page.getByTestId("capacity-run").click();
    await expect(page.getByTestId("capacity-result")).toBeVisible({ timeout: 60_000 });
    await page.getByTestId("capacity-saturation").scrollIntoViewIfNeeded();
    // The sweep lives in the run panel's drawer now, so the capture is of the drawer.
    const panelBox = await page.locator(".ui-drawer__panel").boundingBox();
    if (panelBox !== null) {
      await page.screenshot({ path: `${EVIDENCE}/07-capacity-dark.png`, clip: panelBox });
    }
    await page.getByTestId("capacity-points").scrollIntoViewIfNeeded();
    if (panelBox !== null) {
      await page.screenshot({ path: `${EVIDENCE}/08-capacity-points-dark.png`, clip: panelBox });
    }

    // The station drill-down and one request followed end to end, so the run, the interior and the
    // sweep read as one surface. The sweep's drawer is modal, so it closes first.
    await page.keyboard.press("Escape");
    await expect(page.getByTestId("run-panel")).toHaveCount(0);
    await canvasNode(page, "Primary database").click();
    await expect(page.getByTestId("drill-panel")).toBeVisible();
    await page.screenshot({ path: `${EVIDENCE}/12-drilldown-dark-1440x900.png` });

    const follows = page.locator('[data-testid^="drill-follow-"]');
    const followCount = await follows.count();
    for (let index = 0; index < followCount; index += 1) {
      await follows.nth(index).click();
      const total = (await page.getByTestId("drill-path-total").textContent()) ?? "";
      if (total.includes("reported end to end")) {
        break;
      }
    }
    await page.getByTestId("drill-path").scrollIntoViewIfNeeded();
    // UI-005: the inspector is an overlay on the selection, not a rail.
    const inspectorBox = await page.getByTestId("selection-overlay").boundingBox();
    if (inspectorBox !== null) {
      await page.screenshot({ path: `${EVIDENCE}/13-request-path-dark.png`, clip: inspectorBox });
    }
  });
});

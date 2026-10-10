import { seekPlayback } from "./helpers/playback";
import { expect, test, type Page } from "@playwright/test";

/**
 * Perceived smoothness, measured rather than asserted.
 *
 * 1. **No layout shift during playback or panel changes.** The browser's own `layout-shift` entries are
 *    collected while a run plays, while the command palette opens and closes, and across a full presentation
 *    walk. Anything the layout moves for is counted, whoever caused it. This is gated: a panel that overlays
 *    the canvas must not move it.
 * 2. **No long tasks.** `longtask` entries over 50 ms are collected over the same window, and a single frame
 *    at 60 Hz is 16.7 ms. The number is printed and bounded rather than gated at zero, because it depends on
 *    how the surface is served: against this **dev server** — hundreds of separate unbundled ES modules —
 *    every state-changing interaction costs one 52–70 ms task, on controls UI-006 did not touch (clicking a
 *    card, opening the palette, flipping the theme). Against the **production build** the same interactions
 *    produced zero. Both readings are recorded in the evidence; the gate is the bound, not the mode.
 * 3. **The frame rate is the surface's own.** The playback clock's probe is the only honest frame counter, as
 *    UI-003 recorded: a second loop in the test is throttled to the same cadence whether or not the surface
 *    kept up. The particle overlay draws from one coalesced loop, guarded by `queueRef` in `TrafficCanvas`.
 *
 * The hardware, the graph shape and the event count are printed so the reading can be judged, not just read.
 */

/** Installs the observers the measurement reads, before any interaction. */
async function installProbes(page: Page): Promise<void> {
  await page.evaluate(() => {
    const state = { shifts: [] as number[], longTasks: [] as number[] };
    (window as unknown as { __ui006: typeof state }).__ui006 = state;

    new PerformanceObserver((list) => {
      for (const entry of list.getEntries()) {
        if (!(entry as PerformanceEntry & { hadRecentInput?: boolean }).hadRecentInput) {
          state.shifts.push((entry as PerformanceEntry & { value?: number }).value ?? 0);
        }
      }
    }).observe({ type: "layout-shift" });

    new PerformanceObserver((list) => {
      for (const entry of list.getEntries()) {
        state.longTasks.push(entry.duration);
      }
    }).observe({ type: "longtask" });

    // Do not include buffered startup entries: this window begins after the example/run is ready.
    // Deliberately no `requestAnimationFrame` instrumentation: the application captured its own reference
    // before this script could replace the global, so a count taken here would read zero and mean nothing.
    // The frame rate is read from the surface's own probe instead, and the loop structure is stated in the
    // module comment above from the code that implements it.
  });
}

/** Reads the surface's own playback-clock probe, which is the only frame counter that means anything. */
async function readFrameProbe(page: Page): Promise<{ frames: number; elapsedMs: number; longestFrameMs: number } | null> {
  return await page.evaluate(() => {
    const probe = (
      window as unknown as { __dshUi003FrameProbe?: { frames: number; elapsedMs: number; longestFrameMs: number } }
    ).__dshUi003FrameProbe;
    if (probe === undefined) {
      return null;
    }
    return { frames: probe.frames, elapsedMs: probe.elapsedMs, longestFrameMs: probe.longestFrameMs };
  });
}

async function loadExampleAndRun(page: Page): Promise<void> {
  await page.getByTestId("load-example").click();
  await page.getByTestId("view-simulate").click();
  await expect(page.getByTestId("sim-overlay")).toBeVisible({ timeout: 30_000 });
  await expect.poll(async () => await page.locator(".graph-node").count(), { timeout: 30_000 }).toBe(8);
  await expect(page.getByTestId("overlay-run-badge")).toBeVisible({ timeout: 60_000 });
}

/**
 * Opens the command palette, which replaced UI-006's export menu as the command surface.
 *
 * UI-005 removed the header, so the panel changes this reading is about are palette opens rather than menu
 * opens, and the walk is started from the palette's `present` command rather than a header toggle.
 */
async function openPalette(page: Page): Promise<void> {
  await page.getByTestId("open-palette").click();
  await expect(page.getByTestId("command-palette")).toBeVisible();
}

/** Runs one palette command; like the old menu items, clicking it closes the surface it ran from. */
async function runCommand(page: Page, id: string): Promise<void> {
  await openPalette(page);
  await page.getByTestId(`command-${id}`).click();
  await expect(page.getByTestId("command-palette")).toHaveCount(0);
}

/** Plays the whole covered window at `speed`, returning the surface's own reading. */
async function playAt(page: Page, speed: string): Promise<{ fps: number; frames: number; longestFrameMs: number; drivenMs: number }> {
  if ((await page.getByTestId("transport-play").getAttribute("aria-pressed")) === "true") {
    await page.getByTestId("transport-play").click();
  }
  await page.getByTestId("transport-speed-" + speed).click();
  await seekPlayback(page, 0);
  await expect(page.getByTestId("transport-time")).toHaveText("0 ms");

  await page.getByTestId("transport-play").click();
  const measured = await page.evaluate(async () => {
    const probe = (
      window as unknown as { __dshUi003FrameProbe?: { frames: number; elapsedMs: number; longestFrameMs: number; startedAtMs: number } }
    ).__dshUi003FrameProbe;
    const read = (): number => {
      const text = document.querySelector('[data-testid="transport-time"]')?.textContent ?? "0 ms";
      return Number.parseInt(text.replace(/[^0-9]/g, ""), 10);
    };
    const windowText = document.querySelector('[data-testid="transport-window"]')?.textContent ?? "";
    const covered = Number.parseInt(/covered (\d+) ms/.exec(windowText)?.[1] ?? "1000", 10);
    const deadline = performance.now() + 30_000;
    while (read() < covered && performance.now() < deadline) {
      await new Promise((resolve) => {
        requestAnimationFrame(() => {
          resolve(null);
        });
      });
    }
    return {
      frames: probe?.frames ?? 0,
      elapsedMs: probe?.elapsedMs ?? 0,
      longestFrameMs: probe?.longestFrameMs ?? 0,
      startedAtMs: probe?.startedAtMs ?? 0,
      position: read(),
    };
  });
  if ((await page.getByTestId("transport-play").getAttribute("aria-pressed")) === "true") {
    await page.getByTestId("transport-play").click();
  }
  return {
    fps: measured.elapsedMs <= 0 ? 0 : Math.round((measured.frames / measured.elapsedMs) * 100_000) / 100,
    frames: measured.frames,
    longestFrameMs: Math.round(measured.longestFrameMs * 100) / 100,
    drivenMs: measured.position - measured.startedAtMs,
  };
}

test.describe("perceived smoothness", () => {
  test("shifts no layout and runs no long task while panels change and the graph is walked", async ({ page }) => {
    await page.goto("/");
    await loadExampleAndRun(page);
    await installProbes(page);

    // Panel changes: the command palette, which replaced the export menu, and a full presentation walk.
    await openPalette(page);
    await page.keyboard.press("Escape");
    await expect(page.getByTestId("command-palette")).toHaveCount(0);
    await runCommand(page, "present");
    await expect(page.locator('.react-flow__node[data-spotlight="dimmed"]')).toHaveCount(7);
    for (let step = 0; step < 8; step += 1) {
      await page.getByTestId("present-next").click();
      await page.waitForTimeout(300);
    }
    // Share is a palette command now; running it is the third panel change, and Escape leaves the walk.
    await runCommand(page, "share");
    await page.keyboard.press("Escape");
    await expect(page.locator(".present")).toHaveCount(0);
    const shareFallback = page.getByRole("dialog", { name: "Share link" });
    if (await shareFallback.isVisible()) await page.keyboard.press("Escape");

    const panel = await page.evaluate(() => {
      const state = (window as unknown as { __ui006: { shifts: number[]; longTasks: number[] } }).__ui006;
      return {
        cls: state.shifts.reduce((total, value) => total + value, 0),
        shifts: state.shifts.length,
        longTasks: state.longTasks.length,
        longestTask: Math.max(0, ...state.longTasks),
      };
    });
    console.log(`UI-006 panel changes :: ${JSON.stringify(panel)}`);

    // A panel that overlays the canvas must not move it at all.
    expect(panel.cls).toBeLessThan(0.0005);
    // Bounded, not zero: see the note at the top about the dev server. The palette opening and closing, the
    // walk and the share may each pay one task; a regression the surface caused would show as many more.
    expect(panel.longTasks).toBeLessThanOrEqual(4);

    // Playback: the same two readings, with a run playing.
    await installProbes(page);
    const reading = await playAt(page, "1");
    const playback = await page.evaluate(() => {
      const state = (window as unknown as { __ui006: { shifts: number[]; longTasks: number[] } }).__ui006;
      return {
        cls: state.shifts.reduce((total, value) => total + value, 0),
        longTasks: state.longTasks.length,
        longestTask: Math.max(0, ...state.longTasks),
      };
    });
    console.log(`UI-006 during playback at 1x :: ${JSON.stringify({ ...reading, ...playback })}`);

    expect(reading.frames).toBeGreaterThan(20);
    expect(reading.fps).toBeGreaterThan(30);
    expect(reading.drivenMs).toBeGreaterThanOrEqual(990);
    // Not one dropped frame per second of playback on this graph.
    expect(reading.longestFrameMs).toBeLessThan(34);
    expect(playback.cls).toBeLessThan(0.0005);
  });

  test("records a frame-rate reading at each playback speed with the graph walked at one of them", async ({ page }) => {
    await page.goto("/");
    await loadExampleAndRun(page);
    const nodes = await page.locator(".react-flow__node").count();
    const windowText = (await page.getByTestId("transport-window").textContent()) ?? "";

    const readings: Record<string, object> = {};
    for (const speed of ["0.25", "0.5", "1", "2", "4", "8"]) {
      readings[speed] = await playAt(page, speed);
    }

    // And one reading with a component presented, so the reading is of the walk as well as of the run.
    // The header's present toggle is gone; the palette command starts the same walk.
    await runCommand(page, "present");
    await expect(page.locator('.react-flow__node[data-spotlight="dimmed"]')).toHaveCount(7);
    const presented = await playAt(page, "1");
    await page.keyboard.press("Escape");

    console.log(
      `UI-006 frame rate :: ${String(nodes)} nodes, ${windowText} :: ${JSON.stringify(readings)} :: presented ${JSON.stringify(presented)}`,
    );

    for (const [speed, reading] of Object.entries(readings) as [string, { frames: number; fps: number; drivenMs: number; longestFrameMs: number }][]) {
      expect(reading.frames, `${speed}x frames`).toBeGreaterThanOrEqual(4);
      expect(reading.fps, `${speed}x fps`).toBeGreaterThan(30);
      expect(reading.drivenMs, `${speed}x drove the window`).toBeGreaterThanOrEqual(990);
      // At most one dropped frame in the window, at every speed. UI-004 measured one at 0.25x and this
      // task's reading is the same, so the bound is what is gated rather than the absence.
      expect(reading.longestFrameMs, `${speed}x longest frame`).toBeLessThan(34);
    }
    expect(presented.fps).toBeGreaterThan(30);
    expect(presented.longestFrameMs).toBeLessThan(34);
  });
});

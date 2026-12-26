import { loadWebServiceExample } from "./helpers/templates";
import { seekPlayback } from "./helpers/playback";
import { expect, test, type Page } from "@playwright/test";
import { waitForCanvasToSettle } from "./helpers/settle";

/**
 * Perceived smoothness, measured rather than asserted.
 *
 * 1. **No layout shift during playback or panel changes.** The browser's own `layout-shift` entries are
 *    collected while a run plays, while the command palette opens and closes, and across a full presentation
 *    walk. Anything the layout moves for is counted, whoever caused it. This is gated: a panel that overlays
 *    the canvas must not move it.
 * 2. **No long tasks.** `longtask` entries over 50 ms are collected over the same window, and a single frame
 *    at 60 Hz is 16.7 ms. The suite runs against the production build, where these interactions produced
 *    none locally; a shared CI runner can still pay one for its neighbours, so the count is bounded, not zero.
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



async function loadExampleAndRun(page: Page): Promise<void> {
  await loadWebServiceExample(page);
  await page.getByTestId("view-simulate").click();
  await page.getByTestId("lens-trace").click();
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
async function playAt(page: Page, speed: string): Promise<{ fps: number; frames: number; longestFrameMs: number; drivenMs: number; renders: Record<string, number> }> {
  if ((await page.getByTestId("transport-play").getAttribute("aria-pressed")) === "true") {
    await page.getByTestId("transport-play").click();
  }
  await page.getByLabel("Playback speed").selectOption(speed);
  await seekPlayback(page, 0);
  await expect(page.getByTestId("transport-time")).toHaveText("0 ms");

  await page.evaluate(() => {
    (window as unknown as { __azmuthRenderProbe?: Record<string, number> }).__azmuthRenderProbe = {};
  });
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
      renders: { ...((window as unknown as { __azmuthRenderProbe?: Record<string, number> }).__azmuthRenderProbe ?? {}) },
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
    renders: measured.renders,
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
      await waitForCanvasToSettle(page);
    }
    // Share is a palette command now; running it is the third panel change, and Escape leaves the walk.
    await runCommand(page, "share");
    // Clipboard rejection settles asynchronously; wait for the fallback before dismissing it.
    const shareFallback = page.getByRole("dialog", { name: "Share link" });
    await expect(shareFallback).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(shareFallback).toHaveCount(0);
    // The dialog took the first Escape for itself; the walk is still open and the next one leaves it.
    await expect(page.locator(".present")).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(page.locator(".present")).toHaveCount(0);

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
    // Bounded, not zero: see the note at the top. The palette opening and closing, the
    // walk and the share may each pay one task; a regression the surface caused would show as many more.
    expect(panel.longTasks).toBeLessThanOrEqual(4);

    // The refused clipboard left notices that expire on their own. When one goes, the box around the rest
    // shrinks and the browser reports that as a shift, so clear them before playback is measured.
    const notices = page.locator(".ui-toast");
    for (const dismiss of (await notices.getByRole("button", { name: "Dismiss" }).all()).reverse()) {
      await dismiss.click();
    }
    await expect(notices).toHaveCount(0);

    // Playback: the same two readings, with a run playing. A single long frame is not gated: on a shared
    // CI runner it measures the neighbours as much as the canvas, so the average rate is what is held.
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
    // The playhead moves on every frame, but only what draws the frame may re-render with it. The workbench
    // and the React Flow canvas commit when play starts and stops, not once per animation frame.
    for (const shell of ["Workbench", "Canvas", "Bar"]) {
      expect(reading.renders[shell] ?? 0, `${shell} commits during playback`).toBeLessThan(reading.frames / 4);
    }
    expect(reading.renders["Playhead"] ?? 0).toBeGreaterThan(reading.frames / 2);
    expect(playback.cls).toBeLessThan(0.0005);
  });
});

import { describe, expect, it } from "vitest";

import { INITIAL_SURFACE, libraryVisible, surfaceReducer, type Surface, type SurfaceEvent } from "./surface";

const run = (...events: SurfaceEvent[]): Surface => events.reduce(surfaceReducer, INITIAL_SURFACE);

describe("surfaceReducer", () => {
  it("keeps one modal sheet at a time", () => {
    const surface = run({ type: "sheet/open", sheet: "checks" }, { type: "sheet/open", sheet: "diagnostics" });
    expect(surface.sheet).toBe("diagnostics");
  });

  it("ignores a close aimed at a sheet that is no longer open", () => {
    const surface = run({ type: "sheet/open", sheet: "checks" }, { type: "sheet/open", sheet: "diagnostics" }, { type: "sheet/close", sheet: "checks" });
    expect(surface.sheet).toBe("diagnostics");
  });

  it("opens the run sheet in the simulate view and closes it on the way back to design", () => {
    const opened = run({ type: "sheet/open", sheet: "run" });
    expect(opened).toMatchObject({ mode: "simulate", sheet: "run" });
    expect(surfaceReducer(opened, { type: "mode", mode: "design" }).sheet).toBeNull();
  });

  it("keeps design sheets open across a view change", () => {
    expect(run({ type: "sheet/open", sheet: "checks" }, { type: "mode", mode: "simulate" }).sheet).toBe("checks");
  });

  it("toggles the parts list, and shows parts first when coming from examples", () => {
    expect(run({ type: "library/toggle" }).library).toMatchObject({ open: true, tab: "parts" });
    expect(run({ type: "library/toggle" }, { type: "library/toggle" }).library.open).toBe(false);
    expect(run({ type: "library/examples" }, { type: "library/toggle" }).library).toMatchObject({ open: true, tab: "parts" });
  });

  it("returns to design to add parts, because simulate never shows them", () => {
    const surface = run({ type: "mode", mode: "simulate" }, { type: "library/toggle" });
    expect(surface.mode).toBe("design");
    expect(libraryVisible(surface)).toBe(true);
  });

  it("shows examples in either view", () => {
    const surface = run({ type: "mode", mode: "simulate" }, { type: "library/examples" });
    expect(surface.mode).toBe("simulate");
    expect(libraryVisible(surface)).toBe(true);
  });

  it("hides a parts tab that the simulate view would not show", () => {
    const surface = run({ type: "library/toggle" }, { type: "mode", mode: "simulate" });
    expect(surface.library.open).toBe(true);
    expect(libraryVisible(surface)).toBe(false);
  });

  it("asks for focus each time the library is summoned", () => {
    expect(run({ type: "library/parts" }, { type: "library/parts" }, { type: "library/examples" }).library.focusRequest).toBe(3);
  });

  it("swaps the library for the details panel when inspecting, and back when adding parts", () => {
    const inspecting = run({ type: "library/toggle" }, { type: "inspect" });
    expect(inspecting).toMatchObject({ detailsOpen: true, library: { open: false } });
    expect(surfaceReducer(inspecting, { type: "library/parts" })).toMatchObject({ detailsOpen: false, library: { open: true } });
  });

  it("returns the same object when an event changes nothing, so React skips the render", () => {
    expect(surfaceReducer(INITIAL_SURFACE, { type: "details/close" })).toBe(INITIAL_SURFACE);
    expect(surfaceReducer(INITIAL_SURFACE, { type: "sheet/close" })).toBe(INITIAL_SURFACE);
    expect(surfaceReducer(INITIAL_SURFACE, { type: "mode", mode: "design" })).toBe(INITIAL_SURFACE);
  });
});

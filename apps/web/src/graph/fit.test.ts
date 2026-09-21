/**
 * The fit policy, measured without a browser.
 *
 * The defect this policy was written for is a canvas that clipped its own contents, and the fit is only half
 * of that story: the pane was clamped by a CSS class collision (`styles.css` namespaces the selection
 * overlay and pins the pane). What is asserted here is the other half — that the numbers the fit produces
 * put every card inside the canvas with the gutter intact, at the two sizes the project is gated at, and
 * that the legibility constant is stated against real geometry rather than against a hope.
 *
 * The example's layout is read from the document itself rather than hard-coded, so a change to the example
 * or to the card geometry re-measures these claims instead of silently invalidating them.
 */

import { describe, expect, it } from "vitest";

import {
  CANVAS_BOTTOM_INSET_PX,
  CANVAS_MAX_ZOOM,
  CANVAS_MIN_ZOOM,
  contentBounds,
  FIT_MAX_ZOOM,
  FIT_PADDING_PX,
  fitViewport,
  fittedZoom,
  READABLE_ZOOM,
  reanchorViewport,
} from "./fit";
import { exampleGraph } from "./example";
import { layeredLayout, NODE_HEIGHT, NODE_WIDTH } from "./layout";

/** The two window sizes the layout gate uses, and the canvas height the shell leaves at each. */
const WINDOWS = [
  { name: "1440x900", width: 1440, canvasHeight: 808 },
  { name: "1280x720", width: 1280, canvasHeight: 628 },
] as const;

/** The canvas box the run produces, measured in a real browser on the merged tree. */
function canvasFor(width: number, canvasHeight: number) {
  return { width, height: canvasHeight };
}

function exampleBounds() {
  const layout = layeredLayout(exampleGraph().nodes, exampleGraph().edges);
  return contentBounds(Object.values(layout));
}

describe("contentBounds", () => {
  it("is the union of the cards the layout places, not of their origins", () => {
    const bounds = contentBounds([
      { x: 40, y: 40 },
      { x: 292, y: 40 },
    ]);
    expect(bounds).toEqual({ x: 40, y: 40, width: 292 - 40 + NODE_WIDTH, height: NODE_HEIGHT });
  });

  it("is null for a document with no cards", () => {
    expect(contentBounds([])).toBeNull();
  });
});

describe("the fitted view", () => {
  it("puts every card of the example inside the canvas and above the reserved band, at both gated sizes", () => {
    const bounds = exampleBounds();
    expect(bounds).not.toBeNull();
    if (bounds === null) {
      return;
    }
    for (const window of WINDOWS) {
      const size = canvasFor(window.width, window.canvasHeight);
      const viewport = fitViewport(bounds, size);
      // Where each corner of the document lands on screen.
      const left = viewport.x + bounds.x * viewport.zoom;
      const top = viewport.y + bounds.y * viewport.zoom;
      const right = viewport.x + (bounds.x + bounds.width) * viewport.zoom;
      const bottom = viewport.y + (bounds.y + bounds.height) * viewport.zoom;
      expect(left, `${window.name}: left inset`).toBeGreaterThanOrEqual(FIT_PADDING_PX - 0.5);
      expect(top, `${window.name}: top inset`).toBeGreaterThanOrEqual(FIT_PADDING_PX - 0.5);
      expect(right, `${window.name}: right inset`).toBeLessThanOrEqual(size.width - FIT_PADDING_PX + 0.5);
      // Not merely inside the canvas: clear of the band the run's status strip occupies, which measured
      // y=770..796 against a bottom card ending at y=792 before this inset existed.
      expect(bottom, `${window.name}: bottom is above the reserved band`).toBeLessThanOrEqual(
        size.height - CANVAS_BOTTOM_INSET_PX + 0.5,
      );
    }
  });

  it("centres the document in the box that is left, rather than leaving it in a corner", () => {
    const bounds = exampleBounds();
    if (bounds === null) {
      return;
    }
    const size = canvasFor(1440, 808);
    const viewport = fitViewport(bounds, size);
    const left = viewport.x + bounds.x * viewport.zoom;
    const right = viewport.x + (bounds.x + bounds.width) * viewport.zoom;
    const top = viewport.y + bounds.y * viewport.zoom;
    const bottom = viewport.y + (bounds.y + bounds.height) * viewport.zoom;
    expect(Math.abs(left - (size.width - right))).toBeLessThanOrEqual(1);
    // Vertically it is centred between the top gutter and the reserved band, not in the whole canvas.
    const usableTop = FIT_PADDING_PX;
    const usableBottom = size.height - CANVAS_BOTTOM_INSET_PX;
    expect(Math.abs(top - usableTop - (usableBottom - bottom))).toBeLessThanOrEqual(1);
  });

  it("never magnifies past 1:1 and never shrinks past the canvas floor", () => {
    const tiny = { x: 0, y: 0, width: 10, height: 10 };
    expect(fittedZoom(tiny, canvasFor(1440, 808))).toBe(FIT_MAX_ZOOM);
    const huge = { x: 0, y: 0, width: 100_000, height: 100_000 };
    expect(fittedZoom(huge, canvasFor(1440, 808))).toBe(CANVAS_MIN_ZOOM);
    expect(fittedZoom(huge, canvasFor(1440, 808))).toBeLessThan(CANVAS_MAX_ZOOM);
  });

  it("keeps a fixed gutter on the axis that binds, rather than a fraction of the window", () => {
    /*
     * React Flow's `padding` is a fraction of the container, so the same document was inset by 22px in one
     * window and 48px in another, and the example lost most of a tier's worth of zoom to it at 1280x720. A
     * fixed gutter spends the same pixels in every window. Only the axis that binds is asserted: the other
     * axis has slack, and the document is centred in it.
     */
    const wide = contentBounds([
      { x: 0, y: 0 },
      { x: 4000, y: 0 },
    ]);
    const tall = contentBounds([
      { x: 0, y: 0 },
      { x: 0, y: 4000 },
    ]);
    if (wide === null || tall === null) {
      return;
    }
    const size = canvasFor(1440, 808);
    expect(fitViewport(wide, size, { bottomInset: 0 }).x).toBeCloseTo(FIT_PADDING_PX, 6);
    expect(fitViewport(tall, size, { bottomInset: 0 }).y).toBeCloseTo(FIT_PADDING_PX, 6);
    // And the gutter is smaller than the old 6%-of-container inset was at either size.
    expect(FIT_PADDING_PX).toBeLessThan(0.06 * size.width);
    expect(FIT_PADDING_PX).toBeLessThan(0.06 * size.height);
  });
});

describe("the legibility constant against the example", () => {
  it("is met at 1440x900 and is out of reach at 1280x720 for a reason that is arithmetic", () => {
    const bounds = exampleBounds();
    if (bounds === null) {
      return;
    }

    // At 1440x900 the example is readable: the two-region shell gave the canvas the width five tiers of
    // 200px cards need, so the fit is no longer width-bound at ~0.70 as UI-006 recorded with the rails open.
    const wide = fitViewport(bounds, canvasFor(1440, 808));
    expect(wide.zoom).toBeGreaterThanOrEqual(READABLE_ZOOM);

    /*
     * At 1280x720 it is not, and no fit can make it so. The example is three tiers of 264px cards with two
     * 44px lanes: 880px of document that has to land in a 628px canvas. Even with no gutter at all the
     * ceiling is 628 / 880 = 0.714, where the card's 13px name renders at 9.3px. READABLE_ZOOM would put
     * 880 * (10/13) = 677px of cards in that 628px canvas — 49px of the bottom tier outside it, which is
     * exactly the cut-off the user reported. The fit therefore stays at the largest zoom that shows every
     * card, and this test records the shortfall rather than hiding it: closing it needs a shorter card or
     * shorter chrome, not a different fit.
     */
    const narrow = fitViewport(bounds, canvasFor(1280, 628));
    expect(narrow.zoom).toBeLessThan(READABLE_ZOOM);
    expect(narrow.zoom).toBeGreaterThan(0.6);
    const ceilingWithNoGutter = 628 / bounds.height;
    expect(ceilingWithNoGutter).toBeLessThan(READABLE_ZOOM);
    expect(bounds.height * READABLE_ZOOM).toBeGreaterThan(628);
  });
});

describe("reanchorViewport", () => {
  it("keeps the document point under the centre of the canvas across a resize", () => {
    const before = canvasFor(1440, 808);
    const after = canvasFor(1280, 628);
    const viewport = { x: 120, y: 80, zoom: 0.8 };
    const moved = reanchorViewport(viewport, before, after);
    const centreBefore = { x: (before.width / 2 - viewport.x) / viewport.zoom, y: (before.height / 2 - viewport.y) / viewport.zoom };
    const centreAfter = { x: (after.width / 2 - moved.x) / moved.zoom, y: (after.height / 2 - moved.y) / moved.zoom };
    expect(centreAfter.x).toBeCloseTo(centreBefore.x, 6);
    expect(centreAfter.y).toBeCloseTo(centreBefore.y, 6);
    expect(moved.zoom).toBe(viewport.zoom);
  });
});

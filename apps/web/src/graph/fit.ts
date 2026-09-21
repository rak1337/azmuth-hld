/**
 * The canvas fit policy.
 *
 * The defect this module exists for was measured, not guessed. In a capture of the served app at 1440x900
 * with the example loaded, the bottom card ("Read replica") was sliced through the middle by a hard
 * horizontal edge and the canvas below it was an empty grid band. The cause was not the fit: it was that
 * React Flow marks the pane with the class `selection` whenever drag-selection is on, and the workbench's
 * own selection overlay had claimed `.selection` for a 336px panel with `max-height: min(74vh, 640px)` and
 * `overflow: hidden`. The pane inherited all of it, so at 1440x900 the pane was 640px tall inside an 808px
 * canvas and clipped everything below 640 — while `fitView` had correctly fitted the document into the
 * full 808px it can see. The overlay classes are namespaced now (`selection-panel`), and the pane is pinned
 * to the canvas box in `styles.css`.
 *
 * The fit itself is still worth owning. React Flow's `fitView` fits the boxes it measured, on whatever
 * frame it is called, against whatever size its container had at that instant; a document whose cards are
 * not measured yet, or a canvas that is resized afterwards, is fitted to a box that is not the box the
 * reader ends up with. Here the box is the document's own layout and the canvas's own client rect, both
 * known exactly, so the result is deterministic and can be asserted without a browser.
 *
 * Every length below is in canvas pixels, so the gutter around the document does not grow or shrink with
 * the window: a 24px gutter is 24px at 1280x720 and at 1440x900.
 */

import { NODE_HEIGHT, NODE_WIDTH } from "./layout";
import type { Point } from "./model";

/** A rectangle in canvas coordinates. */
export interface CanvasBounds {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

/** The canvas's own size, from its client rect. */
export interface CanvasSize {
  readonly width: number;
  readonly height: number;
}

/** The same shape React Flow's `setViewport` takes. */
export interface Viewport {
  readonly x: number;
  readonly y: number;
  readonly zoom: number;
}

/**
 * The gutter kept between the document's bounding box and the canvas edge, in canvas pixels.
 *
 * It is a length rather than a fraction on purpose. React Flow's `padding` option is a fraction of the
 * container, so the same document was inset by 22px at 1440x900 and by 17px at 1280x720 — a gutter whose
 * size nobody chose and which changes when the window does. Sixteen is `--space-4` on the shell's own scale:
 * enough that a card's ring and its shadow are not against the edge, small enough that the fit stays the
 * largest unclipped zoom the canvas can hold. It is deliberately smaller than the 22px the old policy spent,
 * so owning the fit does not cost the reader any zoom on the top and side gutters.
 */
export const FIT_PADDING_PX = 16;

/**
 * The band at the bottom of the canvas reserved for the canvas's own state strip, in canvas pixels.
 *
 * `SimulationOverlay` anchors the run's status pill ("run 1 · 8 in flight · …") to the bottom of the canvas.
 * Measured at 1440x900 with the example loaded and no inset, the strip occupied y=770..796 while the bottom
 * card ended at y=792: the card was whole, fitted, and 22px of it was behind the status pill. Nothing was
 * clipped by the viewport and the reader still could not see the bottom of it. Forty-eight is the strip's
 * 27px, its 12px offset and a gutter, so the document is fitted above the band and the strip has clear space
 * of its own.
 */
export const CANVAS_BOTTOM_INSET_PX = 48;

/** A document smaller than its canvas is shown at 1:1 rather than magnified. */
export const FIT_MAX_ZOOM = 1;

/** The canvas may not be driven below this, by a fit or by a wheel. */
export const CANVAS_MIN_ZOOM = 0.15;
/** Nor above this. */
export const CANVAS_MAX_ZOOM = 2.5;

/**
 * The zoom at or above which the canvas is legible, derived from the type scale rather than picked.
 *
 * A card's name is `--text-md` (13px) at 1:1 and the scale's smallest step is `--text-2xs` (10px), so
 * 10 / 13 is the zoom under which a card's own name renders smaller than anything the design standard
 * allows to be printed at all. It is a *reference* constant, not a floor the fit may impose: forcing it on a
 * document that needs 0.64 to fit would hide the bottom tier, which is the cut-off the user reported in the
 * first place. `fit.test.ts` measures the example against it at both gated sizes, so the shortfall is a
 * recorded fact — met at 1440x900, out of reach at 1280x720 by arithmetic — rather than an assumption.
 */
export const READABLE_ZOOM = 10 / 13;

function clamp(value: number, low: number, high: number): number {
  return Math.min(Math.max(value, low), high);
}

/**
 * The bounding box of every card the layout places.
 *
 * A card is exactly `NODE_WIDTH` x `NODE_HEIGHT` — `card-geometry.test.ts` reads the token file and fails
 * the build when the drawn card and this box disagree — so the layout alone fixes the extent and no
 * measurement of the DOM is needed.
 */
export function contentBounds(positions: Iterable<Point>): CanvasBounds | null {
  let minX = Number.POSITIVE_INFINITY;
  let minY = Number.POSITIVE_INFINITY;
  let maxX = Number.NEGATIVE_INFINITY;
  let maxY = Number.NEGATIVE_INFINITY;
  for (const position of positions) {
    minX = Math.min(minX, position.x);
    minY = Math.min(minY, position.y);
    maxX = Math.max(maxX, position.x + NODE_WIDTH);
    maxY = Math.max(maxY, position.y + NODE_HEIGHT);
  }
  if (!Number.isFinite(minX) || !Number.isFinite(minY)) {
    return null;
  }
  return { x: minX, y: minY, width: maxX - minX, height: maxY - minY };
}

/**
 * The largest zoom at which the whole document is inside the canvas with the gutter intact.
 *
 * "Largest" is the point: anything bigger cuts a card, and anything smaller is a document the reader has to
 * squint at for no reason. When even the smallest allowed zoom cannot hold the document, the document is
 * larger than the canvas can show and the caller centres it — panning is then the only way to see the rest,
 * which is what the canvas's own interaction is for.
 *
 * `bottomInset` is the band the canvas's own state strip occupies. It is taken out of the height *before*
 * the zoom is chosen, so a document that fits the canvas but not the band above the strip is fitted smaller
 * rather than shown with its last row behind a pill.
 */
export function fittedZoom(
  bounds: CanvasBounds,
  size: CanvasSize,
  options: FitOptions = {},
): number {
  const { usableWidth, usableHeight } = usableBox(size, options);
  const zoom = Math.min(usableWidth / bounds.width, usableHeight / bounds.height);
  return clamp(zoom, options.minZoom ?? CANVAS_MIN_ZOOM, options.maxZoom ?? FIT_MAX_ZOOM);
}

/** The fit's knobs: a gutter, a reserved bottom band, and the zoom limits. */
export interface FitOptions {
  readonly padding?: number;
  readonly bottomInset?: number;
  readonly maxZoom?: number;
  readonly minZoom?: number;
}

/** The box the document is fitted into: the canvas, less the gutter and the reserved band. */
function usableBox(
  size: CanvasSize,
  options: FitOptions,
): { readonly usableWidth: number; readonly usableHeight: number; readonly top: number } {
  const padding = options.padding ?? FIT_PADDING_PX;
  const bottomInset = options.bottomInset ?? CANVAS_BOTTOM_INSET_PX;
  // A canvas smaller than its own chrome has no room for a document; it has room for one, barely.
  return {
    usableWidth: Math.max(1, size.width - 2 * padding),
    usableHeight: Math.max(1, size.height - bottomInset - padding),
    top: padding,
  };
}

/** The viewport that fits `bounds` into `size` at the fitted zoom, clear of the reserved band. */
export function fitViewport(bounds: CanvasBounds, size: CanvasSize, options: FitOptions = {}): Viewport {
  const { usableHeight, top } = usableBox(size, options);
  const zoom = fittedZoom(bounds, size, options);
  return {
    x: (size.width - bounds.width * zoom) / 2 - bounds.x * zoom,
    // Centred in the box that is left, which is the canvas less the reserved band at the bottom.
    y: top + (usableHeight - bounds.height * zoom) / 2 - bounds.y * zoom,
    zoom,
  };
}

/**
 * The viewport after the canvas is resized, for a reader who has moved the view themselves.
 *
 * A resize is not a document change, so the document does not move: the canvas point that was under the
 * centre of the old box is put under the centre of the new one, at the same zoom. A fit is only re-applied
 * while the view is still the one the fit set, which `Canvas` tracks.
 */
export function reanchorViewport(viewport: Viewport, before: CanvasSize, after: CanvasSize): Viewport {
  const centreX = (before.width / 2 - viewport.x) / viewport.zoom;
  const centreY = (before.height / 2 - viewport.y) / viewport.zoom;
  return {
    x: after.width / 2 - centreX * viewport.zoom,
    y: after.height / 2 - centreY * viewport.zoom,
    zoom: viewport.zoom,
  };
}

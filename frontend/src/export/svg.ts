/**
 * The document as a standalone SVG.
 *
 * This is a drawing of the canvas, so it uses the editor's layout: the position a user dragged a card to
 * is view state, and view state is exactly what a *drawing* should show. The JSON export next door drops
 * those positions. The two are not in conflict — one is a picture, the other is a document.
 *
 * The geometry is not re-derived. Tiers, channel lanes and orthogonal polylines come from the same
 * functions the canvas routes its edges with (`tieredLayout`, `routeEdges`, `orthogonalPoints`), so an
 * exported picture cannot show a relationship the surface draws differently. Glyph path data comes from
 * the icon set itself (`ICON_PATHS`), so the picture carries the same pictures.
 *
 * Two things a picture must not do, and this module does not:
 *
 * - **Invent a figure.** No run figure is drawn. A run is not part of a document, so every card says so in
 *   words instead of looking empty for no stated reason.
 * - **Ellipsise a label.** An SVG has no `text-overflow`, so a label that does not fit is wrapped, and the
 *   size steps down to a stated floor. The floor is 9px and a card carries thirteen lines of it — about 350
 *   characters, or about 270 beside a configuration badge, against a contract limit of 256 bytes. Past that
 *   the drawing is **refused** by name rather than truncated: `LabelTooLongError` carries the node id and the
 *   character count, and the caller surfaces it.
 */

import type { Edge, Graph, Node, NodeId } from "@azmuth-hld/contracts";
import { ICON_PATHS } from "@azmuth-hld/ui";

import { FAMILY_LABELS, NODE_KIND_ICONS, familyOf, type NodeFamily } from "../graph/families";
import {
  orthogonalPoints,
  routeLabelPoint,
  type EdgeRoute,
} from "../graph/layout";
import { readableRoutes } from "../graph/readableRoutes";
import { NODE_HEIGHT as CANVAS_HEIGHT, ROW_GAP } from "../graph/layout";
import { INTERIOR_LABELS, INTERIOR_QUANTITIES, interiorOf } from "../graph/interiors";
import { NODE_KIND_CAPTIONS, RELATIONSHIP_LABELS, configurationBadge, type Point } from "../graph/model";
import type { ExportPalette } from "./palette";

// Export retains the full document-detail card, independently of compact interactive cards.
export const EXPORT_NODE_WIDTH = 200;
const NODE_WIDTH = EXPORT_NODE_WIDTH;
export const EXPORT_NODE_HEIGHT = 264;
const NODE_HEIGHT = EXPORT_NODE_HEIGHT;

/** Everything a drawing needs. */
export interface CanvasDrawingInput {
  readonly graph: Graph;
  /** Where the canvas currently draws each node. View state; missing entries fall back to the grid. */
  readonly layout: Readonly<Record<NodeId, Point>>;
  readonly palette: ExportPalette;
}

/** A finished drawing: the SVG source and the size a rasteriser must use. */
export interface CanvasDrawing {
  readonly svg: string;
  readonly width: number;
  readonly height: number;
}

/** Thrown when text cannot be set inside its card without truncation. */
export class LabelTooLongError extends Error {
  readonly nodeId: NodeId;
  readonly characters: number;
  /** Which piece of card text overran: a label, or a caption. */
  readonly text: string;

  constructor(nodeId: NodeId, characters: number, text = "label") {
    super(
      `the ${text} on ${nodeId} is ${String(characters)} characters, which does not fit a card at the smallest legible size`,
    );
    this.name = "LabelTooLongError";
    this.nodeId = nodeId;
    this.characters = characters;
    this.text = text;
  }
}

/** Padding around the drawing, inside the background. */
const PADDING = 32;
/** Gap the title and legend occupy above the cards. */
const HEADER_HEIGHT = 64;
/** Gap the caption occupies below the cards. */
const FOOTER_HEIGHT = 36;
const FOOTER_NOTE = "Drawn from the contract document. Layout is view state and is not exported in the JSON.";

/**
 * Approximate advance width of one character, as a fraction of the font size.
 *
 * A sentence drawn into an SVG cannot be measured without a DOM, and this module must also run where the
 * text metrics API is absent. The estimate is deliberately generous for the semibold label face, so a
 * label is more likely to wrap than to overflow: the cost of an extra line is a taller label block, and
 * the cost of an overflow is a name the reader does not get.
 */
const ADVANCE_SEMIBOLD = 0.62;
const ADVANCE_REGULAR = 0.56;

/** The smallest size a long label may be set at before the drawing refuses it. */
const MIN_LABEL_SIZE = 9;
/**
 * The most lines a label may occupy, derived from the card's own vertical budget.
 *
 * A card is 220 tall. The head starts at 10, the first label baseline at 25, the footer rule at 184 and the
 * footer note at 200. What is left between the label block and the footer is 117px, plus the 28px a
 * configuration pill needs when there is one. At the floor of 9px a line is 11px tall, so that is ten lines
 * beside a pill and thirteen without.
 */
const MAX_LABEL_LINES_WITH_BADGE = 10;
const MAX_LABEL_LINES = 12;
/** Width of a label's first line: the card, less its padding, less the glyph chip and its gap. */
const LABEL_WIDTH = NODE_WIDTH - 48;
/** Width of every later label line, which has the card's whole inner width. */
const LABEL_REST_WIDTH = NODE_WIDTH - 20;
/** Width of a caption line, which also has the whole inner width. */
const CAPTION_WIDTH = NODE_WIDTH - 20;

/** Escapes text for XML content. */
function xml(text: string): string {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

/** How a label is set inside a card. */
export interface LabelFitOptions {
  /** Width of the first line, which shares the head row with the kind's glyph chip. */
  readonly firstLineWidth: number;
  /** Width of every later line, which has the card to itself. */
  readonly width: number;
  readonly idealSize: number;
  readonly maxLines: number;
}

/** A fitted label: the size it is set at and the lines it occupies. */
export interface FittedLabel {
  readonly size: number;
  readonly lines: readonly string[];
}

/**
 * Breaks `text` into lines that fit, never truncating it.
 *
 * The first line has `firstLineWidth` because it sits beside the glyph chip; every later line has the whole
 * card. A word longer than the line it is on is placed alone and left to `fitLabel` to size.
 */
export function wrapLabel(text: string, options: Omit<LabelFitOptions, "idealSize" | "maxLines"> & { readonly fontSize: number }): readonly string[] {
  const { firstLineWidth, width, fontSize } = options;
  const perChar = fontSize * ADVANCE_SEMIBOLD;
  const limitAt = (lineWidth: number): number => Math.max(1, Math.floor(lineWidth / perChar));
  const lines: string[] = [];
  let line = "";
  let lineWidth = firstLineWidth;
  for (const word of text.split(/\s+/).filter((part) => part !== "")) {
    const candidate = line === "" ? word : `${line} ${word}`;
    if (candidate.length <= limitAt(lineWidth)) {
      line = candidate;
      continue;
    }
    if (line !== "") {
      lines.push(line);
      line = "";
      lineWidth = width;
    }
    if (word.length > limitAt(lineWidth)) {
      // A word the line cannot hold even alone. It gets the line and `fitLabel` shrinks the size.
      lines.push(word);
      lineWidth = width;
    } else {
      line = word;
    }
  }
  if (line !== "") {
    lines.push(line);
  }
  return lines.length === 0 ? [text] : lines;
}

/**
 * The largest size at or below `idealSize` that sets `text` in at most `maxLines` lines, each of which
 * measures inside its own width.
 *
 * `null` when even the floor does not fit, which is the caller's signal to refuse rather than truncate.
 */
export function fitLabel(text: string, options: LabelFitOptions): FittedLabel | null {
  for (let size = options.idealSize; size >= MIN_LABEL_SIZE; size -= 1) {
    const lines = wrapLabel(text, {
      firstLineWidth: options.firstLineWidth,
      width: options.width,
      fontSize: size,
    });
    if (lines.length > options.maxLines) {
      continue;
    }
    // A line is fitted only if it also *measures* inside its width. Wrapping always breaks on a space, so
    // this is what catches one word too long to break: it is set smaller until it fits, and if it never fits
    // the drawing refuses rather than overrunning the card.
    const overflows = lines.some((line, index) => {
      const lineWidth = index === 0 ? options.firstLineWidth : options.width;
      return line.length * size * ADVANCE_SEMIBOLD > lineWidth;
    });
    if (overflows) {
      continue;
    }
    return { size, lines };
  }
  return null;
}

/** An axis-aligned rectangle in drawing coordinates. */
interface Box {
  readonly left: number;
  readonly top: number;
  readonly right: number;
  readonly bottom: number;
}

/** A relationship label wanting a place on the drawing. */
export interface Annotation {
  readonly edge: Edge;
  readonly anchor: Point;
  readonly text: string;
}

/**
 * The nudges tried, in order, before a label is drawn where it first wanted to be.
 *
 * A fixed list rather than a search: the result must be deterministic. It stops at 42px because a label a
 * hundred pixels from the line it names stops naming it — a first version of this list went to 56 and put
 * "reads from" in the middle of the gap between two tiers with nothing to attach it to. Four steps each way
 * separate five labels that share an anchor, and a card collision is the lesser fault besides.
 */
const ANNOTATION_NUDGES: readonly Point[] = [
  { x: 0, y: -14 },
  { x: 0, y: 14 },
  { x: 0, y: -28 },
  { x: 0, y: 28 },
  { x: 0, y: -42 },
  { x: 0, y: 42 },
];

/**
 * How far a label is shifted left when vertical nudges cannot clear the card it landed in.
 *
 * Computed per label rather than fixed, because the shift that clears the card depends on where the anchor
 * sits inside it: the label is moved to just before the card's left edge.
 */
function leftOf(anchor: Point, width: number, card: Box): number {
  return Math.min(anchor.x, card.left - width - 6);
}

/** Whether two boxes overlap. Boxes touching exactly do not. */
function overlaps(left: Box, right: Box): boolean {
  return left.left < right.right && right.left < left.right && left.top < right.bottom && right.top < left.bottom;
}

/**
 * The box a relationship label occupies when its text baseline starts at `at`.
 *
 * Exported because the test that asserts no label overlaps a card or another label must measure the same
 * rectangle the placement does: a gate with its own copy of the geometry proves nothing about the geometry.
 */
export function annotationBox(at: Point, text: string, captionSize: number): Box {
  return {
    left: at.x,
    top: at.y - captionSize - 4,
    right: at.x + text.length * captionSize * ADVANCE_REGULAR + 6,
    bottom: at.y + 3,
  };
}

/**
 * Places every relationship label where it collides with no card and no other label.
 *
 * Deterministic: the labels are placed in document order and each candidate offset is tried in the same
 * order every time, so the same document always produces the same bytes. `captionSize` is the size the labels
 * are set at, so the boxes compared here are the boxes drawn.
 */
export function placeAnnotations(
  annotations: readonly Annotation[],
  obstacles: readonly Box[],
  captionSize: number,
): readonly { readonly edge: Edge; readonly at: Point; readonly box: Box }[] {
  const taken: Box[] = [];
  const placed: { edge: Edge; readonly at: Point; readonly box: Box }[] = [];
  const clearOfLabels = (box: Box): boolean => !taken.some((other) => overlaps(box, other));
  const clearOfCards = (box: Box): boolean => !obstacles.some((obstacle) => overlaps(box, obstacle));

  /** Every candidate position for one label, best first, with the card-relative shift last. */
  const candidatesFor = (annotation: Annotation, width: number): Point[] => {
    const candidates: Point[] = [annotation.anchor];
    for (const nudge of ANNOTATION_NUDGES) {
      candidates.push({ x: annotation.anchor.x + nudge.x, y: annotation.anchor.y + nudge.y });
    }
    // Nearest first, so a label stays by the wire it names rather than beside the first card in the document.
    const shifts = [...new Set(obstacles.map((card) => leftOf(annotation.anchor, width, card)))].sort((a, b) => b - a);
    for (const left of shifts) {
      // Never off the drawing: a label the viewer clips is not a label. The padding is the floor.
      if (left >= PADDING / 2) {
        candidates.push({ x: left, y: annotation.anchor.y });
      }
    }
    return candidates;
  };

  for (const annotation of annotations) {
    const width = annotation.text.length * captionSize * ADVANCE_REGULAR + 6;
    const candidates = candidatesFor(annotation, width);

    /*
     * Two rules, in this order.
     *
     * 1. **Labels never overlap each other, and clear a card where the geometry allows it.** The gap between
     *    two tiers is 52px and "reads from" measures 68px at 11px, so a label cannot always clear every card:
     *    "reads from" measured 26px inside its target card in the first drawing this module produced.
     * 2. **A card collision is the lesser fault**, because every label carries a plate and stays legible over
     *    one; two labels on the same spot are not legible however they are drawn. So the search relaxes
     *    `clearOfCards` before it will accept a position a label already holds.
     *
     * The last candidate is the anchor itself: a relationship the drawing drops is worse than one it crowds,
     * and this needs seven labels on one anchor before it can happen at all.
     */
    const chosen =
      candidates.find((at) => clearOfLabels(annotationBox(at, annotation.text, captionSize)) && clearOfCards(annotationBox(at, annotation.text, captionSize))) ??
      candidates.find((at) => clearOfLabels(annotationBox(at, annotation.text, captionSize))) ??
      annotation.anchor;

    const box = annotationBox(chosen, annotation.text, captionSize);
    taken.push(box);
    placed.push({ edge: annotation.edge, at: chosen, box });
  }

  return placed;
}

/** One drawn card, laid out so the drawing can be sized before a single element is written. */
interface Card {
  readonly node: Node;
  readonly x: number;
  readonly y: number;
  readonly accent: string;
  readonly accentSoft: string;
  readonly labelLines: readonly string[];
  readonly labelSize: number;
  readonly family: string;
  readonly kind: string;
  readonly badge: string | null;
  /** The interior's own quantity names, from `graph/interiors.ts`. Never a figure. */
  readonly declares: { readonly interior: string; readonly absent: readonly string[] };
}

/**
 * Draws the document as an SVG.
 *
 * Deterministic: the same document, layout and palette produce the same bytes, which is what makes a
 * screenshot of an export reproducible.
 *
 * # Throws
 *
 * `LabelTooLongError` when a card cannot carry its label at the smallest legible size.
 */
export function documentToSvg({ graph, layout, palette }: CanvasDrawingInput): CanvasDrawing {
  const { nodes, edges } = graph;

  const positions: Record<NodeId, Point> =
    nodes.length === 0 || nodes.some((node) => layout[node.id] === undefined)
      ? gridPositions(nodes)
      : exportPositions(layout);

  const routes = readableRoutes(edges, positions, { width: NODE_WIDTH, height: NODE_HEIGHT });

  const cards: Card[] = nodes.map((node) => {
    const position = positions[node.id] ?? { x: 0, y: 0 };
    const family = familyOf(node.kind);
    const badge = configurationBadge(node);
    const interior = interiorOf(node.kind);
    const quantities = INTERIOR_QUANTITIES[interior];
    const fitted = fitLabel(node.label, {
      firstLineWidth: LABEL_WIDTH,
      width: LABEL_REST_WIDTH,
      idealSize: palette.labelSize,
      maxLines: badge === null ? MAX_LABEL_LINES : MAX_LABEL_LINES_WITH_BADGE,
    });
    if (fitted === null) {
      throw new LabelTooLongError(node.id, node.label.length);
    }
    // The two caption lines are not shrunk: a caption that does not fit is a defect to see, not to hide.
    for (const caption of [FAMILY_LABELS[family], NODE_KIND_CAPTIONS[node.kind]]) {
      if (caption.length * palette.captionSize * ADVANCE_SEMIBOLD > CAPTION_WIDTH) {
        throw new LabelTooLongError(node.id, caption.length, "caption");
      }
    }
    return {
      node,
      x: position.x,
      y: position.y,
      accent: palette.family[family],
      accentSoft: palette.familySoft[family],
      labelLines: fitted.lines,
      labelSize: fitted.size,
      family: FAMILY_LABELS[family],
      kind: NODE_KIND_CAPTIONS[node.kind],
      badge,
      declares: { interior: INTERIOR_LABELS[interior], absent: quantities.filter((quantity) => quantity.source === "not_modelled").map((quantity) => quantity.label) },
    };
  });

  /*
   * The drawing is bounded by the cards *and* by the routes. A multi-tier relationship travels in a channel
   * lane below every card (`layout.ts`), so sizing from the cards alone clips exactly the long edges the
   * layout exists to draw cleanly — which is what the first version of this module did.
   */
  const drawnPolylines = new Map<string, readonly Point[]>();
  for (const edge of edges) {
    const path = edgePath(edge, positions, routes);
    if (path !== null) {
      drawnPolylines.set(edge.id, path);
    }
  }
  const routeBounds = [...drawnPolylines.values()].flat();
  const right = Math.max(
    NODE_WIDTH,
    ...cards.map((card) => card.x + NODE_WIDTH),
    ...routeBounds.map((point) => point.x),
  );
  const bottom = Math.max(
    NODE_HEIGHT,
    ...cards.map((card) => card.y + NODE_HEIGHT),
    ...routeBounds.map((point) => point.y),
  );
  // A card can be dragged left of or above the origin, so the drawing starts at the first thing drawn.
  const left = Math.min(0, ...cards.map((card) => card.x), ...routeBounds.map((point) => point.x));
  const top = Math.min(0, ...cards.map((card) => card.y), ...routeBounds.map((point) => point.y));
  const width = Math.round(Math.max(right - left, textWidth(graph, palette)) + PADDING * 2);
  const height = Math.round(bottom - top + PADDING * 2 + HEADER_HEIGHT + FOOTER_HEIGHT);

  const placed = (point: Point): Point => ({ x: point.x - left + PADDING, y: point.y - top + PADDING + HEADER_HEIGHT });
  const body: string[] = [background(width, height, palette), header(graph, palette), legend(graph, palette)];

  // Relationships are drawn under the cards, so no card is ever crossed by a line that belongs to it.
  body.push(
    `<g fill="none" stroke="${xml(palette.edge)}" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" marker-end="url(#azmuth-hld-export-arrow)">`,
  );
  for (const path of drawnPolylines.values()) {
    const points = path.map((point) => {
      const moved = placed(point);
      return `${moved.x.toFixed(1)} ${moved.y.toFixed(1)}`;
    });
    body.push(`  <path d="M ${points.join(" L ")}" />`);
  }
  body.push("</g>");

  for (const card of cards) {
    body.push(cardSvg(card, placed({ x: card.x, y: card.y }), palette));
  }

  /*
   * Relationship labels are drawn **after** the cards, and placed so that they collide with each other never
   * and with a card only when the geometry leaves no room.
   *
   * The first version of this module drew them before the cards, and half of every short-hop label was
   * painted over: the route's longest segment for an adjacent-tier edge is the run beside the target card, so
   * "reads from" landed with 26px of itself inside the card. It also stacked two labels exactly when two
   * edges between the same pair shared an anchor. `placeAnnotations` fixes both; the plate fixes the case it
   * cannot, and the drawing never drops a relationship.
   */
  const cardBoxes = cards.map((card) => {
    const at = placed({ x: card.x, y: card.y });
    return { left: at.x, top: at.y, right: at.x + NODE_WIDTH, bottom: at.y + NODE_HEIGHT };
  });
  const anchors: Annotation[] = edges.flatMap((edge) => {
    const path = drawnPolylines.get(edge.id);
    if (path === undefined) {
      return [];
    }
    return [{ edge, anchor: placed(routeLabelPoint(path)), text: RELATIONSHIP_LABELS[edge.relationship] }];
  });
  for (const annotation of placeAnnotations(anchors, cardBoxes, palette.captionSize)) {
    const { box } = annotation;
    body.push(
      `  <rect x="${box.left.toFixed(1)}" y="${(box.top + 1).toFixed(1)}" width="${(box.right - box.left).toFixed(1)}" height="${(box.bottom - box.top - 2).toFixed(1)}" rx="4" fill="${xml(palette.overlay)}" />`,
      `  <text x="${annotation.at.x.toFixed(1)}" y="${annotation.at.y.toFixed(1)}" font-size="${String(palette.captionSize)}" fill="${xml(palette.muted)}">${xml(RELATIONSHIP_LABELS[annotation.edge.relationship])}</text>`,
    );
  }

  body.push(footer(height, palette));

  const label = `${graph.graph_id}, ${String(nodes.length)} components and ${String(edges.length)} relationships`;
  const svg = [
    '<?xml version="1.0" encoding="UTF-8"?>',
    `<svg xmlns="http://www.w3.org/2000/svg" width="${String(width)}" height="${String(height)}" viewBox="0 0 ${String(width)} ${String(height)}" role="img" aria-label="${xml(label)}">`,
    "  <defs>",
    `    <marker id="azmuth-hld-export-arrow" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse"><path d="M 0 1 L 9 5 L 0 9 z" fill="${xml(palette.edge)}" /></marker>`,
    `    <style>text { font-family: ${palette.fontFamily.replace(/"/g, "'")}; }</style>`,
    "  </defs>",
    ...body.flatMap((block) => block.split("\n").map((line) => `  ${line}`)),
    "</svg>",
    "",
  ].join("\n");

  return { svg, width, height };
}

/** Expand the vertical view spacing to accommodate the export's detailed cards. */
export function exportPositions(layout: Readonly<Record<NodeId, Point>>): Record<NodeId, Point> {
  return Object.fromEntries(Object.entries(layout).map(([id, p]) => [id, {
    x: p.x, y: p.y * (NODE_HEIGHT + ROW_GAP) / (CANVAS_HEIGHT + ROW_GAP),
  }]));
}

/** Deterministic grid positions, used only when the canvas has no position for a node. */
function gridPositions(nodes: readonly Node[]): Record<NodeId, Point> {
  const columns = 6;
  const positions: Record<NodeId, Point> = {};
  nodes.forEach((node, index) => {
    positions[node.id] = {
      x: 40 + (index % columns) * (NODE_WIDTH + 52),
      y: 40 + Math.floor(index / columns) * (NODE_HEIGHT + 44),
    };
  });
  return positions;
}

/** The orthogonal polyline for one edge, or `null` when an endpoint is not in the document. */
function edgePath(
  edge: Edge,
  positions: Readonly<Record<NodeId, Point>>,
  routes: ReadonlyMap<string, EdgeRoute>,
): readonly Point[] | null {
  const from = positions[edge.source];
  const to = positions[edge.target];
  if (from === undefined || to === undefined) {
    return null;
  }
  return orthogonalPoints(
    { x: from.x + NODE_WIDTH, y: from.y + NODE_HEIGHT / 2 },
    { x: to.x, y: to.y + NODE_HEIGHT / 2 },
    routes.get(edge.id) ?? { usesChannel: false, channelY: 0, stub: 0 },
  );
}

function background(width: number, height: number, palette: ExportPalette): string {
  return `<rect x="0" y="0" width="${String(width)}" height="${String(height)}" fill="${xml(palette.background)}" />`;
}

function subtitle(graph: Graph): string {
  const counts = `${String(graph.nodes.length)} components · ${String(graph.edges.length)} relationships`;
  return `${graph.revision} · schema ${graph.schema_version} · ${counts}`;
}

/** The room the drawing's own text needs, so one narrow column of cards does not cut it off. */
function textWidth(graph: Graph, palette: ExportPalette): number {
  return Math.max(
    graph.graph_id.length * palette.titleSize * ADVANCE_SEMIBOLD,
    subtitle(graph).length * palette.captionSize * ADVANCE_REGULAR,
    FOOTER_NOTE.length * palette.captionSize * ADVANCE_REGULAR,
    presentFamilies(graph).reduce((sum, family) => sum + legendAdvance(family, palette), 0),
  );
}

function header(graph: Graph, palette: ExportPalette): string {
  return [
    `<text x="${String(PADDING)}" y="${String(PADDING + 8)}" font-size="${String(palette.titleSize)}" font-weight="600" fill="${xml(palette.text)}">${xml(graph.graph_id)}</text>`,
    `<text x="${String(PADDING)}" y="${String(PADDING + 28)}" font-size="${String(palette.captionSize)}" fill="${xml(palette.muted)}">${xml(subtitle(graph))}</text>`,
  ].join("\n");
}

/** The families the document actually uses, so the legend names nothing that is not drawn. */
function presentFamilies(graph: Graph): readonly NodeFamily[] {
  const present: NodeFamily[] = [];
  for (const node of graph.nodes) {
    const family = familyOf(node.kind);
    if (!present.includes(family)) {
      present.push(family);
    }
  }
  return present;
}

/** What one legend entry takes: its swatch, its name and the gap after it. */
function legendAdvance(family: NodeFamily, palette: ExportPalette): number {
  return 15 + FAMILY_LABELS[family].length * palette.captionSize * ADVANCE_REGULAR + 18;
}

function legend(graph: Graph, palette: ExportPalette): string {
  const rows: string[] = [`<g transform="translate(${String(PADDING)}, ${String(PADDING + HEADER_HEIGHT - 16)})">`];
  let x = 0;
  for (const family of presentFamilies(graph)) {
    const text = FAMILY_LABELS[family];
    rows.push(
      `  <rect x="${x.toFixed(1)}" y="0" width="10" height="10" rx="2" fill="${xml(palette.family[family])}" />`,
      `  <text x="${(x + 15).toFixed(1)}" y="9" font-size="${String(palette.captionSize)}" fill="${xml(palette.muted)}">${xml(text)}</text>`,
    );
    x += legendAdvance(family, palette);
  }
  rows.push("</g>");
  return rows.join("\n");
}

function cardSvg(card: Card, at: Point, palette: ExportPalette): string {
  const { x, y } = at;
  const captionSize = palette.captionSize;
  const glyph = ICON_PATHS[NODE_KIND_ICONS[card.node.kind]].map((d) => `<path d="${xml(d)}" />`).join("");

  const labelLines = card.labelLines.map(
    (line, index) =>
      `<text x="${(x + 40).toFixed(1)}" y="${(y + 25 + index * (card.labelSize + 2)).toFixed(1)}" font-size="${String(card.labelSize)}" font-weight="600" fill="${xml(palette.text)}">${xml(line)}</text>`,
  );

  // Two caption lines rather than one: "Application load balancer" under "Client and identity" is wider
  // than a card, and a caption that overruns the card it labels is the same defect as a clipped label.
  const captionY = y + 25 + card.labelLines.length * (card.labelSize + 2) + 6;
  const kindY = captionY + captionSize + 2;
  const elements: string[] = [
    `<rect x="${x.toFixed(1)}" y="${y.toFixed(1)}" width="${String(NODE_WIDTH)}" height="${String(NODE_HEIGHT)}" rx="16" fill="${xml(palette.card)}" stroke="${xml(palette.cardBorder)}" />`,
    // The family hue as a 3px accent on the card's leading edge, exactly as the canvas draws it.
    `<rect x="${x.toFixed(1)}" y="${(y + 1).toFixed(1)}" width="3" height="${String(NODE_HEIGHT - 2)}" rx="1.5" fill="${xml(card.accent)}" />`,
    `<rect x="${(x + 10).toFixed(1)}" y="${(y + 10).toFixed(1)}" width="20" height="20" rx="4" fill="${xml(card.accentSoft)}" />`,
    `<g transform="translate(${(x + 13).toFixed(1)}, ${(y + 13).toFixed(1)}) scale(${(14 / 24).toFixed(4)})" fill="none" stroke="${xml(card.accent)}" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${glyph}</g>`,
    ...labelLines,
    `<text x="${(x + 10).toFixed(1)}" y="${captionY.toFixed(1)}" font-size="${String(captionSize)}" letter-spacing="0.6" fill="${xml(palette.faint)}">${xml(card.family.toUpperCase())}</text>`,
    `<text x="${(x + 10).toFixed(1)}" y="${kindY.toFixed(1)}" font-size="${String(captionSize)}" letter-spacing="0.6" fill="${xml(palette.faint)}">${xml(card.kind.toUpperCase())}</text>`,
  ];

  if (card.badge !== null) {
    const pillY = kindY + 8;
    const pillWidth = 12 + card.badge.length * captionSize * ADVANCE_REGULAR;
    elements.push(
      `<rect x="${(x + 10).toFixed(1)}" y="${pillY.toFixed(1)}" width="${pillWidth.toFixed(1)}" height="18" rx="4" fill="${xml(palette.card)}" stroke="${xml(palette.cardBorder)}" />`,
      `<text x="${(x + 16).toFixed(1)}" y="${(pillY + 13).toFixed(1)}" font-size="${String(captionSize)}" fill="${xml(palette.muted)}">${xml(card.badge)}</text>`,
    );
  }

  /*
   * The middle of the card, which a canvas fills with a run and a drawing cannot.
   *
   * It says two things the document does declare, both from the interior's own table: the quantities this
   * kind's interior reports when a run exists, and the ones the model does not report at all. No figure is
   * drawn, and the closing line says why in words rather than leaving the space unexplained.
   */
  const blockTop = Math.max(captionY + (card.badge === null ? 8 : 34), y + 96);
  const line = (text: string, offset: number, colour: string, weight: string): string =>
    `<text x="${(x + 10).toFixed(1)}" y="${(blockTop + offset).toFixed(1)}" font-size="${String(captionSize)}" fill="${xml(colour)}"${weight === "" ? "" : ` font-weight="${weight}"`}>${xml(text)}</text>`;
  const rows: string[] = [
    `<line x1="${(x + 10).toFixed(1)}" y1="${(blockTop - 12).toFixed(1)}" x2="${(x + NODE_WIDTH - 10).toFixed(1)}" y2="${(blockTop - 12).toFixed(1)}" stroke="${xml(palette.cardBorder)}" />`,
    line(card.declares.interior.toUpperCase(), 0, palette.faint, "600"),
  ];
  /*
   * The quantities this kind's interior is asked for, by name, and which of them the model reports nothing
   * for. Both lists come from `graph/interiors.ts`; no figure is drawn, because a drawing of a document has
   * no run in it. The quantities a run does report are left out, so a kind whose every quantity is modelled
   * has nothing missing and nothing to list here.
   */
  let offset = 15;
  if (card.declares.absent.length > 0) {
    rows.push(line("The model does not report", offset, palette.muted, "600"));
    offset += 14;
    for (const label of card.declares.absent.slice(0, 5)) {
      rows.push(line(`· ${label}`, offset, palette.faint, ""));
      offset += 12;
    }
  }
  elements.push(...rows);

  // The reservation, stated. A drawing of a document has no run in it, and a card that is merely empty
  // reads as a broken card.
  const noteY = y + NODE_HEIGHT - 20;
  elements.push(
    `<line x1="${(x + 10).toFixed(1)}" y1="${(noteY - 16).toFixed(1)}" x2="${(x + NODE_WIDTH - 10).toFixed(1)}" y2="${(noteY - 16).toFixed(1)}" stroke="${xml(palette.cardBorder)}" />`,
    `<text x="${(x + 10).toFixed(1)}" y="${noteY.toFixed(1)}" font-size="${String(captionSize)}" fill="${xml(palette.faint)}">No run: a run is not part of a document.</text>`,
  );

  return ["<g>", ...elements.map((element) => `  ${element}`), "</g>"].join("\n");
}

function footer(height: number, palette: ExportPalette): string {
  return `<text x="${String(PADDING)}" y="${String(height - 14)}" font-size="${String(palette.captionSize)}" fill="${xml(palette.faint)}">${xml(FOOTER_NOTE)}</text>`;
}

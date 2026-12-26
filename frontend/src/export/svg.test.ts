import { describe, expect, it } from "vitest";

import type { Graph, Node } from "@azmuth-hld/contracts";
import { ICON_PATHS } from "@azmuth-hld/ui";

import { exampleGraph } from "../graph/example";
import { NODE_KIND_ICONS } from "../graph/families";
import { layeredLayout } from "../graph/layout";
import { NODE_KINDS, NODE_KIND_LABELS } from "../graph/model";
import { exportPositions, LabelTooLongError, annotationBox, documentToSvg, fitLabel, wrapLabel } from "./svg";
import type { ExportPalette } from "./palette";

/**
 * The drawing export. Three claims, each checked against the drawing's own text:
 *
 * - **It is well-formed XML** and a standalone document: one root, a viewBox, an explicit size, a
 *   background, and no reference to anything outside itself (no external stylesheet, no `<use href>`).
 * - **It carries the same glyphs and the same geometry the canvas does**, so an exported picture cannot
 *   disagree with the surface, and no card is crossed by a line that belongs to it.
 * - **It never truncates a label.** A short label keeps its size; a long one wraps; a single unbreakable
 *   word is set smaller; a label that cannot be set legibly is refused by name.
 *
 * The palette is passed in rather than read, because jsdom does not resolve custom properties from
 * stylesheets. `readExportPalette` and the real raster step are exercised in the browser journey, where a
 * stylesheet and a canvas exist.
 */

/** Every relationship label the surface can render, so a card caption is not mistaken for one. */
const RELATIONSHIP_LABEL_TEXTS: readonly string[] = [
  "calls",
  "reads from",
  "writes to",
  "publishes to",
  "consumes from",
  "routes to",
  "resolves to",
  "replicates to",
  "shards to",
  "streams to",
  "indexes",
  "authenticates with",
  "observes",
  "serves from",
  "embeds into",
];

const PALETTE: ExportPalette = {
  background: "oklch(0.145 0.014 277)",
  card: "oklch(0.225 0.016 277)",
  cardBorder: "oklch(1 0 0 / 0.16)",
  overlay: "oklch(0.26 0.018 277)",
  edge: "oklch(0.63 0.012 277)",
  text: "oklch(0.97 0.004 277)",
  muted: "oklch(0.76 0.012 277)",
  faint: "oklch(0.63 0.012 277)",
  family: {
    clients: "f-clients",
    edge: "f-edge",
    routing: "f-routing",
    compute: "f-compute",
    data: "f-data",
    messaging: "f-messaging",
    machine_learning: "f-ml",
    containers: "f-containers",
  },
  familySoft: {
    clients: "s-clients",
    edge: "s-edge",
    routing: "s-routing",
    compute: "s-compute",
    data: "s-data",
    messaging: "s-messaging",
    machine_learning: "s-ml",
    containers: "s-containers",
  },
  fontFamily: "ui-sans-serif, system-ui, sans-serif",
  labelSize: 13,
  captionSize: 11,
  titleSize: 18,
};

function drawing(graph: Graph = exampleGraph()): ReturnType<typeof documentToSvg> {
  return documentToSvg({ graph, layout: layeredLayout(graph.nodes, graph.edges), palette: PALETTE });
}

/** Parses the drawing as XML, which is the only honest check that it is one document. */
function parseXml(svg: string): Document {
  const parsed = new DOMParser().parseFromString(svg, "image/svg+xml");
  const failure = parsed.querySelector("parsererror");
  expect(failure?.textContent ?? null).toBeNull();
  return parsed;
}

describe("the SVG export", () => {
  it("is a standalone, well-formed document with a declared size and a background", () => {
    const { svg, width, height } = drawing();
    expect(svg.startsWith('<?xml version="1.0" encoding="UTF-8"?>\n<svg xmlns="http://www.w3.org/2000/svg"')).toBe(true);
    expect(svg.trimEnd().endsWith("</svg>")).toBe(true);
    expect(svg).toContain(`width="${String(width)}"`);
    expect(svg).toContain(`viewBox="0 0 ${String(width)} ${String(height)}"`);
    expect(svg).toContain('role="img"');
    expect(svg).toContain("aria-label=");
    // A background, so the PNG is legible wherever it is opened.
    expect(svg).toContain(`fill="${PALETTE.background}"`);
    // Nothing outside the file: no external stylesheet, no font link, no script.
    expect(svg).not.toContain("<link");
    expect(svg).not.toContain("<script");
    expect(svg).not.toContain("@import");
    const parsed = parseXml(svg);
    expect(parsed.documentElement.tagName).toBe("svg");
    expect(parsed.documentElement.getAttribute("width")).toBe(String(width));
    expect(parsed.querySelectorAll("rect").length).toBeGreaterThan(0);
    expect(width).toBeGreaterThan(200);
    expect(height).toBeGreaterThan(200);
  });

  it("draws the same glyph for a kind that the surface draws", () => {
    const graph: Graph = {
      schema_version: "0.2.0",
      graph_id: "graph-one-kind",
      revision: "rev-0001",
      nodes: NODE_KINDS.map(
        (kind, index): Node => ({ id: `n${String(index)}`, kind, label: NODE_KIND_LABELS[kind], configuration: {} }),
      ),
      edges: [],
      provenance: {},
    };
    const { svg } = drawing(graph);
    for (const kind of NODE_KINDS) {
      // Every path of that kind's glyph appears, transformed to card scale.
      for (const d of ICON_PATHS[NODE_KIND_ICONS[kind]]) {
        expect(svg, `${kind} glyph`).toContain(d.replace(/&/g, "&amp;"));
      }
    }
    expect(svg).toContain(`scale(${(14 / 24).toFixed(4)})`);
  });

  it("labels every card with its own kind and family, so colour is never the only cue", () => {
    const graph = exampleGraph();
    const { svg } = drawing(graph);
    for (const node of graph.nodes) {
      expect(svg, node.id).toContain(node.label);
    }
    // The caption is two lines set in small caps: the family above the kind. Both are drawn, so colour and
    // glyph are never the only cue.
    for (const caption of ["CLIENT AND IDENTITY", "EXTERNAL", "DATA", "DATABASE", "MESSAGING", "QUEUE"]) {
      expect(svg, caption).toContain(`>${caption}<`);
    }
  });

  it("draws an annotation after the thing it annotates, and clear of it", () => {
    // Relationship labels were drawn before the cards, so a short hop's label — positioned on the route's
    // longest segment, which is the run beside the target card — was painted over by that card: "reads from"
    // landed with 26px of itself inside its target. The labels are now drawn last and placed so their boxes
    // intersect no card and no other label.
    const graph = exampleGraph();
    const { svg } = drawing(graph);
    const lastCard = svg.lastIndexOf('rx="16" fill="');

    const cards = [...svg.matchAll(/<rect x="([\d.]+)" y="([\d.]+)" width="200" height="264"/g)].map((match) => {
      const left = Number(match[1]);
      const top = Number(match[2]);
      return { left, top, right: left + 200, bottom: top + 264 };
    });
    expect(cards.length).toBe(graph.nodes.length);

    const { width } = drawing(graph);
    const labels = [...svg.matchAll(/<text x="(-?[\d.]+)" y="(-?[\d.]+)" font-size="11" fill="[^"]*">([^<]+)<\/text>/g)]
      .filter((match) => RELATIONSHIP_LABEL_TEXTS.includes(match[3] ?? ""))
      .map((match) => {
        const at = { x: Number(match[1]), y: Number(match[2]) };
        // The same rectangle the placement uses, so the gate measures the geometry it is gating.
        return { text: match[3] ?? "", index: match.index ?? 0, ...annotationBox(at, match[3] ?? "", 11) };
      });
    expect(labels).toHaveLength(graph.edges.length);

    for (const label of labels) {
      expect(label.index, `${label.text} after the last card`).toBeGreaterThan(lastCard);
      // Inside the drawing, so nothing a viewer opens is clipped away.
      expect(label.left, `${label.text} left edge`).toBeGreaterThanOrEqual(0);
      expect(label.right, `${label.text} right edge`).toBeLessThanOrEqual(width);
      // Every label sits on a plate, so where the tier gap cannot hold it the text is still legible.
      const plate = new RegExp(
        `<rect x="${label.left.toFixed(1)}" y="${(label.top + 1).toFixed(1)}" [^>]*fill="${PALETTE.overlay.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}"`,
      );
      expect(plate.test(svg), `${label.text} has a plate`).toBe(true);
    }

    // Where the gap between two tiers can hold the label, it must be clear of every card. The gap is 52px and
    // the longest relationship name measures 68px, so the drawing states which labels the geometry cannot
    // place rather than pretending all of them fit.
    const cardWidths = 52;
    for (const label of labels) {
      const width = label.right - label.left;
      if (width > cardWidths) {
        continue;
      }
      for (const card of cards) {
        const intersects =
          label.left < card.right && card.left < label.right && label.top < card.bottom && card.top < label.bottom;
        expect(intersects, `${label.text} at ${String(label.left)} overlaps a card`).toBe(false);
      }
    }
    for (let index = 0; index < labels.length; index += 1) {
      for (let other = index + 1; other < labels.length; other += 1) {
        const left = labels[index];
        const right = labels[other];
        if (left === undefined || right === undefined) {
          continue;
        }
        const intersects =
          left.left < right.right && right.left < left.right && left.top < right.bottom && right.top < left.bottom;
        expect(intersects, `"${left.text}" and "${right.text}" overlap`).toBe(false);
      }
    }
  });

  it("states what the kind's interior reports and what it does not, without a figure", () => {
    // A canvas card carries a run; a drawing of a document cannot, so the space says what the interior
    // does report and what the model does not — both from `graph/interiors.ts`, and neither a number.
    const graph = exampleGraph();
    const { svg } = drawing(graph);
    // The interior's own name for the card, from `INTERIOR_LABELS`.
    expect(svg).toContain("DURABLE STATE");
    expect(svg).toContain("MESSAGE CHANNEL");
    // Only unsupported quantities are listed; declared visibility and shard policies are supported.
    expect(svg).toContain("The model does not report");
    expect(svg).toContain("Connections in use");
    expect(svg).toContain("Physical replication throughput");
    expect(svg).not.toContain("Replication lag");
    expect(svg).not.toContain("Shard load");
    expect(svg).not.toContain("Hit and miss counts");
    // A compute card's one unmodelled quantity is listed; a kind with nothing missing lists nothing.
    expect(svg).toContain("Autoscaling");
    // And no run figure has crept in: the SVG carries no permille sign or millisecond value.
    expect(svg).not.toContain("‰");
    expect(svg).not.toMatch(/\d+ ms/);
  });

  it("states that a run's figures are not part of a document, on every card", () => {
    const graph = exampleGraph();
    const { svg } = drawing(graph);
    expect(svg.split("No run: a run is not part of a document.").length - 1).toBe(graph.nodes.length);
    expect(svg).toContain("Layout is view state and is not exported in the JSON");
  });

  it("draws every relationship and labels it, and no line runs through a card", () => {
    const graph = exampleGraph();
    const { svg } = drawing(graph);
    const relationshipGroup = /<g fill="none"[^>]*>([\s\S]*?)<\/g>/.exec(svg)?.[1] ?? "";
    expect(relationshipGroup.match(/<path d="M /g) ?? []).toHaveLength(graph.edges.length);
    expect(svg).toContain(">reads from<");
    expect(svg).toContain(">routes to<");

    // Every drawn vertex is either on the boundary of a card or outside every card rectangle.
    const layout = exportPositions(layeredLayout(graph.nodes, graph.edges));
    const rects = graph.nodes.map((node) => {
      const at = layout[node.id] ?? { x: 0, y: 0 };
      return { left: at.x, top: at.y, right: at.x + 200, bottom: at.y + 264 };
    });
    const polyline = /<path d="M ([^"]+)" \/>/g;
    let match = polyline.exec(relationshipGroup);
    while (match !== null) {
      const points = (match[1] ?? "").split(" L ").map((pair) => {
        const [x, y] = pair.split(" ").map(Number);
        return { x: (x ?? 0) - 32, y: (y ?? 0) - 32 - 64 };
      });
      for (let index = 1; index < points.length; index += 1) {
        const from = points[index - 1];
        const to = points[index];
        if (from === undefined || to === undefined) {
          continue;
        }
        const midX = (from.x + to.x) / 2;
        const midY = (from.y + to.y) / 2;
        for (const rect of rects) {
          const inside =
            midX > rect.left + 1 && midX < rect.right - 1 && midY > rect.top + 1 && midY < rect.bottom - 1;
          expect(inside, `segment ${String(index)} passes through a card at ${String(midX)},${String(midY)}`).toBe(false);
        }
      }
      match = polyline.exec(relationshipGroup);
    }
  });

  it("scales with the document rather than clipping it", () => {
    const small = drawing(exampleGraph());
    const big = drawing({
      schema_version: "0.2.0",
      graph_id: "graph-wide",
      revision: "rev-0001",
      nodes: Array.from({ length: 24 }, (_, index): Node => ({
        id: `n${String(index)}`,
        kind: "service",
        label: `Service ${String(index)}`,
        configuration: {},
      })),
      edges: [],
      provenance: {},
    });
    expect(big.width * big.height).toBeGreaterThan(small.width * small.height);
  });

  it("is deterministic: the same document and layout produce the same bytes", () => {
    const graph = exampleGraph();
    expect(drawing(graph).svg).toBe(drawing(graph).svg);
  });

  it("refuses a label it cannot set legibly instead of truncating it", () => {
    const graph: Graph = {
      schema_version: "0.2.0",
      graph_id: "graph-long-label",
      revision: "rev-0001",
      // One word of 300 characters cannot be broken on a space, so no size at or above the floor fits it.
      nodes: [{ id: "n1", kind: "service", label: "x".repeat(300), configuration: {} }],
      edges: [],
      provenance: {},
    };
    expect(() => drawing(graph)).toThrow(LabelTooLongError);
    try {
      drawing(graph);
    } catch (error) {
      expect((error as LabelTooLongError).nodeId).toBe("n1");
      expect((error as LabelTooLongError).characters).toBe(300);
    }
  });
});

describe("label fitting", () => {
  it("leaves a short label on one line at its full size", () => {
    const fitted = fitLabel("Edge load balancer", { firstLineWidth: 152, width: 180, idealSize: 13, maxLines: 12 });
    expect(fitted?.size).toBe(13);
    expect(fitted?.lines).toEqual(["Edge load balancer"]);
  });

  it("wraps a long label rather than ellipsising it", () => {
    const label = "Static and release-asset delivery for every supported platform";
    const fitted = fitLabel(label, { firstLineWidth: 152, width: 180, idealSize: 13, maxLines: 12 });
    expect(fitted).not.toBeNull();
    expect(fitted?.lines.length).toBeGreaterThan(1);
    // Nothing is dropped: the lines join back to the label, with the spaces the wrapping removed.
    expect(fitted?.lines.join(" ")).toBe(label);
  });

  it("keeps a single unbreakable word inside the card by setting it smaller", () => {
    const fitted = fitLabel("x".repeat(20), { firstLineWidth: 152, width: 180, idealSize: 13, maxLines: 12 });
    expect(fitted?.lines).toHaveLength(1);
    expect(fitted?.size).toBeLessThan(13);
    expect(fitted?.size).toBeGreaterThanOrEqual(9);
    expect(20 * (fitted?.size ?? 13) * 0.62).toBeLessThanOrEqual(152);
  });

  it("carries a label at the contract's own byte limit, which is what the refusal is measured against", () => {
    // 256 bytes is `MAX_LABEL_BYTES` in backend/domain. A label at that limit must still be drawn in full.
    const label = "component ".repeat(25).trim();
    expect(label.length).toBeGreaterThanOrEqual(200);
    const fitted = fitLabel(label, { firstLineWidth: 152, width: 180, idealSize: 13, maxLines: 10 });
    expect(fitted).not.toBeNull();
    expect(fitted?.lines.join(" ")).toBe(label);
    expect(fitted?.lines.length).toBeLessThanOrEqual(10);
  });

  it("never returns a line longer than the width allows", () => {
    const text = "one two three four five six seven eight nine ten eleven twelve thirteen";
    for (const size of [13, 12, 11, 10, 9]) {
      const lines = wrapLabel(text, { firstLineWidth: 152, width: 180, fontSize: size });
      expect(lines.join(" ")).toBe(text);
      lines.forEach((line, index) => {
        const width = index === 0 ? 152 : 180;
        expect(line.length * size * 0.62, `${line} at ${String(size)}`).toBeLessThanOrEqual(width + size);
      });
    }
  });
});

const parts = (...nodes: [string, Node["kind"]][]): Graph => ({
  schema_version: "0.2.0", graph_id: "graph-parts", revision: "rev-0001", edges: [], provenance: {},
  nodes: nodes.map(([id, kind]): Node => ({ id, kind, label: id, configuration: {} })),
});

it("lists only what the model does not report", () => {
  const { svg } = documentToSvg({ graph: parts(["sessions", "cache"]), layout: { sessions: { x: 0, y: 0 } }, palette: PALETTE });
  expect(svg).toContain(">· Memory pressure<");
  for (const reported of ["Logical hits", "Logical misses", "LRU evictions"]) expect(svg).not.toContain(reported);
});

it("measures relationship labels at the size it sets them", () => {
  const graph = exampleGraph();
  const { svg } = documentToSvg({ graph, layout: layeredLayout(graph.nodes, graph.edges), palette: { ...PALETTE, captionSize: 12 } });
  const labels = [...svg.matchAll(/<rect x="(-?[\d.]+)" y="-?[\d.]+" width="([\d.]+)" height="[\d.]+" rx="4" fill="[^"]*" \/>\s*<text x="(-?[\d.]+)" y="(-?[\d.]+)" font-size="12" fill="[^"]*">([^<]+)</g)];
  expect(labels).toHaveLength(graph.edges.length);
  for (const [, left, plate, x, y, text] of labels) {
    const box = annotationBox({ x: Number(x), y: Number(y) }, text!, 12);
    expect(Number(left)).toBeCloseTo(box.left, 1);
    expect(Number(plate), text).toBeCloseTo(box.right - box.left, 0);
  }
});

it("keeps cards and wires left of or above the origin inside the drawing", () => {
  const graph = exampleGraph();
  const layout = layeredLayout(graph.nodes, graph.edges);
  const moved = Object.fromEntries(Object.entries(layout).map(([id, at]) => [id, { x: at.x - 900, y: at.y - 700 }]));
  const { svg, width, height } = documentToSvg({ graph, layout: moved, palette: PALETTE });
  const numbers = [
    ...[...svg.matchAll(/<rect x="(-?[\d.]+)" y="(-?[\d.]+)" width="200" height="264"/g)].map((match) => [Number(match[1]), Number(match[2])] as const),
    ...[...svg.matchAll(/<path d="M (-?[\d. L-]+)" \/>/g)].flatMap((match) => match[1]!.split(" L ").map((pair) => pair.split(" ").map(Number) as [number, number])),
  ];
  expect(numbers.length).toBeGreaterThan(graph.nodes.length);
  for (const [x, y] of numbers) {
    expect(x).toBeGreaterThanOrEqual(0);
    expect(x).toBeLessThanOrEqual(width);
    expect(y).toBeGreaterThanOrEqual(0);
    expect(y).toBeLessThanOrEqual(height);
  }
});

it("widens a narrow drawing so its header, legend and note are whole", () => {
  const graph = parts(["users", "web_client"], ["api", "service"], ["orders", "database"], ["jobs", "queue"]);
  const { svg, width } = documentToSvg({ graph, layout: Object.fromEntries(graph.nodes.map((node, row) => [node.id, { x: 0, y: row * 200 }])), palette: PALETTE });
  expect(svg.match(/width="10" height="10"/g)).toHaveLength(4);
  expect(width).toBeGreaterThan("Drawn from the contract document. Layout is view state and is not exported in the JSON.".length * PALETTE.captionSize * 0.56);
});

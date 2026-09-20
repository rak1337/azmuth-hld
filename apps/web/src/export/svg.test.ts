import { describe, expect, it } from "vitest";

import type { Graph, Node } from "@azmuth-hld/contracts";
import { ICON_PATHS } from "@azmuth-hld/ui";

import { exampleGraph } from "../graph/example";
import { NODE_KIND_ICONS } from "../graph/families";
import { layeredLayout } from "../graph/layout";
import { NODE_KINDS, NODE_KIND_LABELS } from "../graph/model";
import { LabelTooLongError, documentToSvg, fitLabel, wrapLabel } from "./svg";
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

const PALETTE: ExportPalette = {
  background: "oklch(0.145 0.014 277)",
  card: "oklch(0.225 0.016 277)",
  cardBorder: "oklch(1 0 0 / 0.16)",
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
    const layout = layeredLayout(graph.nodes, graph.edges);
    const rects = graph.nodes.map((node) => {
      const at = layout[node.id] ?? { x: 0, y: 0 };
      return { left: at.x, top: at.y, right: at.x + 200, bottom: at.y + 220 };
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
    // 256 bytes is `MAX_LABEL_BYTES` in crates/domain. A label at that limit must still be drawn in full.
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

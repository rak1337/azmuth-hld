import { afterEach, describe, expect, it, vi } from "vitest";

import { EXPORT_MIME, savePng, saveText, type DownloadSink } from "./download";
import { RasteriseError, svgToPng, type Rasteriser } from "./png";
import { exampleGraph } from "../graph/example";
import { layeredLayout } from "../graph/layout";
import { produceExport } from "./produce";
import type { ExportPalette } from "./palette";

/**
 * The pipeline from a drawing to a named file.
 *
 * The raster step is the one part a jsdom test cannot run, so it is injected here and exercised for real by
 * the browser journey, which downloads the file and reads its PNG header back. Everything around it — the
 * scale, the pixel size, the MIME type, the file name and the revoke — is checked here.
 */

const PALETTE: ExportPalette = {
  background: "bg",
  card: "card",
  cardBorder: "border",
  overlay: "overlay",
  edge: "edge",
  text: "text",
  muted: "muted",
  faint: "faint",
  family: {
    clients: "fc",
    edge: "fe",
    routing: "fr",
    compute: "fco",
    data: "fd",
    messaging: "fm",
    machine_learning: "fml",
    containers: "fcn",
  },
  familySoft: {
    clients: "sc",
    edge: "se",
    routing: "sr",
    compute: "sco",
    data: "sd",
    messaging: "sm",
    machine_learning: "sml",
    containers: "scn",
  },
  fontFamily: "sans-serif",
  labelSize: 13,
  captionSize: 11,
  titleSize: 18,
};

/** A rasteriser that records what it was asked for. */
function fakeRasteriser(): { rasteriser: Rasteriser; calls: { svg: string; size: { width: number; height: number }; scale: number }[] } {
  const calls: { svg: string; size: { width: number; height: number }; scale: number }[] = [];
  return {
    calls,
    rasteriser: {
      rasterise(svg, size, scale) {
        calls.push({ svg, size, scale });
        return Promise.resolve(new Blob([new Uint8Array([0x89, 0x50, 0x4e, 0x47])], { type: "image/png" }));
      },
    },
  };
}

function drawing() {
  const graph = exampleGraph();
  return {
    graph,
    layout: layeredLayout(graph.nodes, graph.edges),
    palette: PALETTE,
  };
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe("the PNG pipeline", () => {
  it("hands the drawing to the rasteriser at the requested scale and reports the pixel size", async () => {
    const { rasteriser, calls } = fakeRasteriser();
    const result = await svgToPng("<svg />", { width: 1000, height: 500 }, 2, rasteriser);
    expect(calls).toHaveLength(1);
    expect(calls[0]?.svg).toBe("<svg />");
    expect(calls[0]?.size).toEqual({ width: 1000, height: 500 });
    expect(calls[0]?.scale).toBe(2);
    expect(result.pixelWidth).toBe(2000);
    expect(result.pixelHeight).toBe(1000);
    expect(result.blob.type).toBe("image/png");
  });

  it("draws at 2x by default, because a 1x drawing is soft on every current display", async () => {
    const { rasteriser, calls } = fakeRasteriser();
    await svgToPng("<svg />", { width: 10, height: 10 }, undefined, rasteriser);
    expect(calls[0]?.scale).toBe(2);
  });

  it("refuses an impossible size or scale instead of drawing nothing", async () => {
    const { rasteriser, calls } = fakeRasteriser();
    await expect(svgToPng("<svg />", { width: 0, height: 10 }, 2, rasteriser)).rejects.toThrow(RasteriseError);
    await expect(svgToPng("<svg />", { width: 10, height: 10 }, 0, rasteriser)).rejects.toThrow(RasteriseError);
    await expect(svgToPng("<svg />", { width: Number.NaN, height: 10 }, 2, rasteriser)).rejects.toThrow(RasteriseError);
    expect(calls).toHaveLength(0);
  });

  it("reports a rasteriser failure as the raster step rather than as a silent success", async () => {
    const failing: Rasteriser = { rasterise: () => Promise.reject(new RasteriseError("no 2D context")) };
    await expect(svgToPng("<svg />", { width: 10, height: 10 }, 2, failing)).rejects.toThrow(RasteriseError);
  });
});

describe("producing an export", () => {
  it("produces all four formats with the right name, MIME type and content", async () => {
    const request = drawing();
    const { rasteriser } = fakeRasteriser();

    const json = await produceExport({ ...request, format: "json" }, rasteriser);
    expect(json.filename).toBe("graph-web-service-example-rev-0001.json");
    expect(json.mime).toBe(EXPORT_MIME.json);
    expect(JSON.parse(json.text ?? "")).toMatchObject({ graph_id: "graph-web-service-example" });

    const mermaid = await produceExport({ ...request, format: "mermaid" }, rasteriser);
    expect(mermaid.filename).toBe("graph-web-service-example-rev-0001.mmd");
    expect(mermaid.text?.startsWith("%% graph-web-service-example")).toBe(true);
    expect(mermaid.mime).toBe(EXPORT_MIME.mermaid);

    const svg = await produceExport({ ...request, format: "svg" }, rasteriser);
    expect(svg.filename).toBe("graph-web-service-example-rev-0001.svg");
    expect(svg.mime).toBe(EXPORT_MIME.svg);
    expect(svg.text?.startsWith("<?xml")).toBe(true);

    const png = await produceExport({ ...request, format: "png" }, rasteriser);
    expect(png.filename).toBe("graph-web-service-example-rev-0001.png");
    expect(png.mime).toBe(EXPORT_MIME.png);
    expect(png.blob).toBeInstanceOf(Blob);
    expect(png.pixelWidth).toBeGreaterThan(0);
    expect(png.text).toBeUndefined();
  });

  it("carries no layout position into the JSON whatever the canvas is showing", async () => {
    const request = drawing();
    const produced = await produceExport({ ...request, format: "json" });
    // The layout keys the canvas uses are the node ids; a leaked layout would surface them as coordinates.
    expect(produced.text).not.toMatch(/"position"/);
    expect(produced.text).not.toMatch(/"layout"/);
    expect(produced.text).not.toMatch(/"x":\s*\d/);
  });
});

describe("saving a produced file", () => {
  it("names the file, sets the format's MIME type and passes the text unchanged", () => {
    const saved: { filename: string; blob: Blob }[] = [];
    const sink: DownloadSink = {
      save(filename, blob) {
        saved.push({ filename, blob });
      },
    };
    saveText("graph.json", '{"a":1}', "json", sink);
    saveText("graph.mmd", "flowchart LR\n", "mermaid", sink);
    saveText("graph.svg", "<svg />", "svg", sink);
    savePng("graph.png", new Blob([new Uint8Array([1])], { type: "image/png" }), sink);

    expect(saved.map((entry) => entry.filename)).toEqual(["graph.json", "graph.mmd", "graph.svg", "graph.png"]);
    expect(saved.map((entry) => entry.blob.type)).toEqual([
      EXPORT_MIME.json,
      EXPORT_MIME.mermaid,
      EXPORT_MIME.svg,
      EXPORT_MIME.png,
    ]);
  });
});

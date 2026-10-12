/**
 * Producing one export, end to end.
 *
 * The surface calls this and nothing else: it turns a document, the canvas layout and the export palette
 * into a named file. Keeping the four formats behind one function is what makes "every export path is
 * exercised by a test" a statement about one callback rather than about four click handlers.
 *
 * `json` and `mermaid` come from the document alone. `svg` and `png` come from the document *and* the
 * layout, because a drawing shows where cards are and a document does not record that.
 */

import type { Graph, NodeId } from "@azmuth-hld/contracts";

import { documentFileName, documentJson } from "./document";
import { EXPORT_MIME, type ExportFormat } from "./download";
import { documentToMermaid } from "./mermaid";
import type { ExportPalette } from "./palette";
import { svgToPng, type Rasteriser } from "./png";
import { documentToSvg } from "./svg";
import type { Point } from "../graph/model";

/** Everything producing an export needs. */
export interface ExportRequest {
  readonly format: ExportFormat;
  readonly graph: Graph;
  /** Where the canvas draws each node. Read by the drawing formats only. */
  readonly layout: Readonly<Record<NodeId, Point>>;
  readonly palette: ExportPalette;
  /** Device pixel scale for the PNG. Defaults to 2. */
  readonly scale?: number;
}

/** A produced export, ready to be saved. */
export interface ProducedExport {
  readonly format: ExportFormat;
  readonly filename: string;
  readonly mime: string;
  /** Present for every format except PNG. */
  readonly text?: string;
  /** Present for PNG only. */
  readonly blob?: Blob;
  /** Pixel size, for PNG only, so the caller can report what it produced. */
  readonly pixelWidth?: number;
  readonly pixelHeight?: number;
}

/**
 * Produces one export.
 *
 * # Throws
 *
 * `LabelTooLongError` from the drawing builder, `MissingTokensError` from the palette reader, and
 * `RasteriseError` from the raster step. Each names its own cause, and the surface reports that name
 * rather than a generic failure.
 */
export async function produceExport(request: ExportRequest, rasteriser?: Rasteriser): Promise<ProducedExport> {
  const { format, graph, layout, palette } = request;

  if (format === "json") {
    return {
      format,
      filename: documentFileName(graph, "json"),
      mime: EXPORT_MIME.json,
      text: documentJson(graph),
    };
  }

  if (format === "mermaid") {
    return {
      format,
      filename: documentFileName(graph, "mmd"),
      mime: EXPORT_MIME.mermaid,
      text: documentToMermaid(graph),
    };
  }

  const drawing = documentToSvg({ graph, layout, palette });

  if (format === "svg") {
    return {
      format,
      filename: documentFileName(graph, "svg"),
      mime: EXPORT_MIME.svg,
      text: drawing.svg,
    };
  }

  const png = await svgToPng(
    drawing.svg,
    { width: drawing.width, height: drawing.height },
    request.scale ?? 2,
    rasteriser,
  );
  return {
    format,
    filename: documentFileName(graph, "png"),
    mime: EXPORT_MIME.png,
    blob: png.blob,
    pixelWidth: png.pixelWidth,
    pixelHeight: png.pixelHeight,
  };
}

/** The word the surface uses for a format, in one place so a menu and a report agree. */
export const EXPORT_LABELS: Record<ExportFormat, string> = {
  json: "JSON",
  mermaid: "Mermaid",
  svg: "SVG",
  png: "PNG",
};

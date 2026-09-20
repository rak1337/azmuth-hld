/**
 * Export and share.
 *
 * Four formats — JSON and Mermaid from the document, SVG and PNG from the document and the canvas layout —
 * plus a share link that carries the document in the address fragment. The rules that make this a single
 * library rather than four features:
 *
 * - the JSON projection is an allowlist, so no layout position can reach a file (`document.ts`);
 * - every drawing is routed with the canvas's own geometry and glyphs (`svg.ts`);
 * - colour is read from the running theme rather than written here (`palette.ts`);
 * - the only part that needs a browser is the raster step, and it is injected (`png.ts`);
 * - a link is a fragment, so it is never sent anywhere (`share.ts`).
 */

export {
  BEHAVIOR_EXPORT_KEYS,
  CONFIGURATION_KEYS,
  documentFileName,
  documentJson,
  projectDocument,
} from "./document";
export { EXPORT_MIME, browserDownload, savePng, saveText, DownloadError, type DownloadSink, type ExportFormat } from "./download";
export { documentToMermaid, mermaidIds } from "./mermaid";
export {
  MissingTokensError,
  readExportPalette,
  type ExportPalette,
} from "./palette";
export { RasteriseError, browserRasteriser, svgToPng, type RasterisedPng, type Rasteriser } from "./png";
export { EXPORT_LABELS, produceExport, type ExportRequest, type ProducedExport } from "./produce";
export {
  ShareLinkError,
  SHARE_HASH_KEY,
  canCompress,
  decodeShareValue,
  encodeShareValue,
  shareHashFor,
  shareUrlFor,
  shareValueFromHash,
} from "./share";
export {
  LabelTooLongError,
  documentToSvg,
  fitLabel,
  wrapLabel,
  type CanvasDrawing,
  type CanvasDrawingInput,
} from "./svg";

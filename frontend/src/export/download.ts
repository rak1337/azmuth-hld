/**
 * Handing a produced file to the browser.
 *
 * One place creates the anchor, the object URL and the revoke, so no export path can forget one. The
 * revoke happens on the next task rather than immediately: revoking in the same task as the click cancels
 * the download in some browsers, which is exactly the kind of failure that looks like "export is broken"
 * with no error anywhere.
 */

/** A sink the caller can replace. Tests use it; the application uses `browserDownload`. */
export interface DownloadSink {
  save(filename: string, blob: Blob): void;
}

/** Thrown when the browser cannot be asked to save a file. */
export class DownloadError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "DownloadError";
  }
}

/** The browser sink: an anchor with `download`, clicked once and then removed. */
export const browserDownload: DownloadSink = {
  save(filename, blob) {
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = filename;
    anchor.rel = "noopener";
    anchor.style.display = "none";
    document.body.append(anchor);
    try {
      anchor.click();
    } catch (error) {
      URL.revokeObjectURL(url);
      throw new DownloadError(error instanceof Error ? error.message : "the browser refused the download");
    }
    // Deferred: revoking in the same task as the click cancels the download in some browsers.
    window.setTimeout(() => {
      anchor.remove();
      URL.revokeObjectURL(url);
    }, 0);
  },
};

/** A MIME type for each format the surface can produce. */
export const EXPORT_MIME = {
  json: "application/json;charset=utf-8",
  mermaid: "text/plain;charset=utf-8",
  svg: "image/svg+xml;charset=utf-8",
  png: "image/png",
} as const;

/** A format the surface can produce. */
export type ExportFormat = keyof typeof EXPORT_MIME;

/** Saves text as a file of the given format. */
export function saveText(
  filename: string,
  text: string,
  format: Exclude<ExportFormat, "png">,
  sink: DownloadSink = browserDownload,
): void {
  sink.save(filename, new Blob([text], { type: EXPORT_MIME[format] }));
}

/** Saves a produced PNG. */
export function savePng(filename: string, blob: Blob, sink: DownloadSink = browserDownload): void {
  sink.save(filename, blob);
}

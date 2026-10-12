/**
 * The drawing as a PNG.
 *
 * An SVG is not a PNG, and a browser will not make one without a canvas. The raster step is therefore a
 * separate, injectable seam: `svgToPng` owns the geometry (background, scale, mime type) and the
 * `Rasteriser` owns the browser API. That keeps the pipeline testable without a canvas — jsdom has none —
 * and it keeps the one part that genuinely cannot be checked outside a real browser honest about it. The
 * real rasteriser is exercised by the browser journey, which downloads the file and reads its header back.
 *
 * Two details that are easy to get wrong and are therefore stated:
 *
 * - The SVG is placed in a blob URL, not a data URL. A drawing of a large document is tens of kilobytes and
 *   a data URL of that contains characters that a stricter parser will reject.
 * - The raster is drawn at `scale` and the PNG is therefore `width * scale` pixels wide. A 1x export of a
 *   1440px-wide drawing looks soft on every current display, so the default is 2.
 */

/** A finished PNG and the pixel size it was drawn at. */
export interface RasterisedPng {
  readonly blob: Blob;
  readonly pixelWidth: number;
  readonly pixelHeight: number;
}

/** How a caller turns SVG source into pixels. Injected so a test needs no canvas. */
export interface Rasteriser {
  rasterise(svg: string, size: { readonly width: number; readonly height: number }, scale: number): Promise<Blob>;
}

/** Thrown when the browser refused the drawing, naming the step rather than the symptom. */
export class RasteriseError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "RasteriseError";
  }
}

/**
 * The browser rasteriser: an `<img>` over a blob URL, drawn onto a canvas at `scale`, encoded as PNG.
 *
 * Every exit revokes the object URL. A failed load revokes it too, so a refused export does not leak.
 */
export const browserRasteriser: Rasteriser = {
  async rasterise(svg, size, scale) {
    const url = URL.createObjectURL(new Blob([svg], { type: "image/svg+xml;charset=utf-8" }));
    try {
      const image = await loadImage(url);
      const canvas = document.createElement("canvas");
      canvas.width = Math.max(1, Math.round(size.width * scale));
      canvas.height = Math.max(1, Math.round(size.height * scale));
      const context = canvas.getContext("2d");
      if (context === null) {
        throw new RasteriseError("the browser gave no 2D drawing context, so the PNG could not be drawn");
      }
      context.drawImage(image, 0, 0, canvas.width, canvas.height);
      const blob = await toPngBlob(canvas);
      return blob;
    } finally {
      URL.revokeObjectURL(url);
    }
  },
};

/** Loads a blob URL as an image, resolving only once the browser has decoded it. */
async function loadImage(url: string): Promise<HTMLImageElement> {
  return await new Promise<HTMLImageElement>((resolve, reject) => {
    const image = new Image();
    image.decoding = "sync";
    image.onload = () => {
      resolve(image);
    };
    image.onerror = () => {
      reject(new RasteriseError("the browser could not read the drawing it was given"));
    };
    image.src = url;
  });
}

/** Encodes a canvas as a PNG blob. */
async function toPngBlob(canvas: HTMLCanvasElement): Promise<Blob> {
  return await new Promise<Blob>((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (blob === null) {
        reject(new RasteriseError("the browser returned no PNG data for the drawing"));
        return;
      }
      resolve(blob);
    }, "image/png");
  });
}

/**
 * Rasterises a drawing to a PNG.
 *
 * `scale` defaults to 2, which is the smallest whole multiple that keeps 13px text crisp on a display with
 * a device pixel ratio of 2.
 */
export async function svgToPng(
  svg: string,
  size: { readonly width: number; readonly height: number },
  scale = 2,
  rasteriser: Rasteriser = browserRasteriser,
): Promise<RasterisedPng> {
  if (!Number.isFinite(size.width) || !Number.isFinite(size.height) || size.width <= 0 || size.height <= 0) {
    throw new RasteriseError(`the drawing reported an impossible size of ${String(size.width)}x${String(size.height)}`);
  }
  if (!Number.isFinite(scale) || scale <= 0) {
    throw new RasteriseError(`the requested export scale of ${String(scale)} is not a positive number`);
  }
  const blob = await rasteriser.rasterise(svg, size, scale);
  return {
    blob,
    pixelWidth: Math.max(1, Math.round(size.width * scale)),
    pixelHeight: Math.max(1, Math.round(size.height * scale)),
  };
}

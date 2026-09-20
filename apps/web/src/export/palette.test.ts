import { afterEach, describe, expect, it, vi } from "vitest";

import { NODE_FAMILIES } from "../graph/families";
import { MissingTokensError, readExportPalette } from "./palette";
import { EXPORT_MIME, browserDownload } from "./download";

/**
 * The two pieces of the export that touch the browser rather than the document: reading the theme, and
 * handing a file over. Both refuse by name when the browser will not cooperate, and neither is allowed to
 * guess: a guessed colour is a colour nobody authored, and a download that is revoked too early is a
 * download that silently does nothing.
 */

const TOKENS: Record<string, string> = {
  "--color-canvas": "canvas-colour",
  "--color-surface-raised": "card-colour",
  "--color-surface-overlay": "overlay-colour",
  "--color-border-strong": "border-colour",
  "--color-text": "text-colour",
  "--color-text-muted": "muted-colour",
  "--color-text-faint": "faint-colour",
  "--font-sans": "Test Sans",
  "--text-md": "13px",
  "--text-xs": "11px",
  "--text-xl": "18px",
  ...Object.fromEntries(NODE_FAMILIES.map((family) => [`--color-family-${family}`, `${family}-hue`])),
  ...Object.fromEntries(NODE_FAMILIES.map((family) => [`--color-family-${family}-soft`, `${family}-soft`])),
};

/** A style declaration over a fixed map. */
function styles(overrides: Record<string, string> = {}): CSSStyleDeclaration {
  const table = { ...TOKENS, ...overrides };
  return {
    getPropertyValue: (name: string) => table[name] ?? "",
  } as CSSStyleDeclaration;
}

afterEach(() => {
  vi.restoreAllMocks();
  vi.useRealTimers();
});

describe("reading the export palette", () => {
  it("reads every colour and type value from the running theme rather than writing one down", () => {
    vi.spyOn(window, "getComputedStyle").mockReturnValue(styles());
    const palette = readExportPalette(document.documentElement);
    expect(palette.background).toBe("canvas-colour");
    expect(palette.card).toBe("card-colour");
    expect(palette.overlay).toBe("overlay-colour");
    expect(palette.edge).toBe("faint-colour");
    expect(palette.fontFamily).toBe("Test Sans");
    expect(palette.labelSize).toBe(13);
    expect(palette.captionSize).toBe(11);
    expect(palette.titleSize).toBe(18);
    for (const family of NODE_FAMILIES) {
      expect(palette.family[family]).toBe(`${family}-hue`);
      expect(palette.familySoft[family]).toBe(`${family}-soft`);
    }
  });

  it("refuses by name when the theme's tokens are not loaded, rather than drawing a blank file", () => {
    vi.spyOn(window, "getComputedStyle").mockReturnValue(styles({ "--color-canvas": "", "--text-md": "" }));
    try {
      readExportPalette(document.documentElement);
      expect.unreachable("an unloaded theme must be refused");
    } catch (error) {
      expect(error).toBeInstanceOf(MissingTokensError);
      const missing = (error as MissingTokensError).tokens;
      expect(missing).toContain("--color-canvas");
      expect(missing).toContain("--text-md");
      expect((error as MissingTokensError).message).toContain("--color-canvas");
    }
  });

  it("falls back to the token file's own values only for an unparseable pixel figure", () => {
    vi.spyOn(window, "getComputedStyle").mockReturnValue(styles({ "--text-md": "not a length" }));
    expect(readExportPalette(document.documentElement).labelSize).toBe(13);
  });
});

describe("the browser download sink", () => {
  it("names the file, clicks once and revokes the object URL only after the click", () => {
    vi.useFakeTimers();
    const created: string[] = [];
    const revoked: string[] = [];
    const clicked: string[] = [];
    vi.stubGlobal("URL", {
      createObjectURL: (blob: Blob) => {
        created.push(blob.type);
        return "blob:test";
      },
      revokeObjectURL: (url: string) => {
        revoked.push(url);
      },
    });
    const click = vi
      .spyOn(HTMLAnchorElement.prototype, "click")
      .mockImplementation(function click(this: HTMLAnchorElement) {
        // The URL must still be alive at the moment of the click, or the download is cancelled.
        expect(revoked).toEqual([]);
        clicked.push(this.download);
      });

    browserDownload.save("graph.png", new Blob([new Uint8Array([1])], { type: EXPORT_MIME.png }));
    expect(created).toEqual([EXPORT_MIME.png]);
    expect(clicked).toEqual(["graph.png"]);
    expect(revoked).toEqual([]);

    vi.runAllTimers();
    expect(revoked).toEqual(["blob:test"]);
    click.mockRestore();
  });

  it("revokes the object URL when the browser refuses the click", () => {
    const revoked: string[] = [];
    vi.stubGlobal("URL", {
      createObjectURL: () => "blob:refused",
      revokeObjectURL: (url: string) => {
        revoked.push(url);
      },
    });
    vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => {
      throw new Error("blocked by the browser");
    });
    expect(() => browserDownload.save("graph.svg", new Blob([], { type: EXPORT_MIME.svg }))).toThrow(
      "blocked by the browser",
    );
    expect(revoked).toEqual(["blob:refused"]);
  });
});

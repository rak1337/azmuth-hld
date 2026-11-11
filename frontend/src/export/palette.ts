/**
 * The colours an exported drawing is made of.
 *
 * An SVG or PNG leaves the application, so it cannot reference the stylesheet's custom properties: opened
 * in a viewer, `var(--color-family-data)` is nothing. The values are therefore **read from the running
 * theme at export time** rather than written down here, which keeps `frontend/ui/src/tokens.css` the one
 * place a colour is authored — the design-standard gate that scans for colour literals outside that file
 * applies to this module too; a hard-coded dark grey here would fail it.
 *
 * A theme whose tokens have not loaded reads as empty, and an export of empty strings is a blank file. That
 * case is refused by name rather than drawn: `readExportPalette` throws `MissingTokensError` listing every
 * token it could not read.
 */

import { resolveColorToken } from "../theme";
import { FAMILY_COLOR_VAR, FAMILY_SOFT_VAR, NODE_FAMILIES, type NodeFamily } from "../graph/families";

/** Every colour and type value one exported drawing needs. */
export interface ExportPalette {
  readonly background: string;
  readonly card: string;
  readonly cardBorder: string;
  /** The plate a relationship label sits on, so it stays legible wherever it lands. */
  readonly overlay: string;
  readonly edge: string;
  readonly text: string;
  readonly muted: string;
  readonly faint: string;
  readonly family: Readonly<Record<NodeFamily, string>>;
  readonly familySoft: Readonly<Record<NodeFamily, string>>;
  readonly fontFamily: string;
  /** Body size of a card label, in user units, matching `--text-md`. */
  readonly labelSize: number;
  /** Size of a card's kind caption, matching `--text-xs`. */
  readonly captionSize: number;
  /** Size of the drawing's own title. */
  readonly titleSize: number;
}

/** The tokens an export needs, by the name each is authored under. */
const REQUIRED_TOKENS = [
  "--color-canvas",
  "--color-surface-raised",
  "--color-surface-overlay",
  "--color-border-strong",
  "--color-text",
  "--color-text-muted",
  "--color-text-faint",
  "--font-sans",
  "--text-md",
  "--text-xs",
  "--text-xl",
  ...NODE_FAMILIES.map((family) => FAMILY_COLOR_VAR[family]),
  ...NODE_FAMILIES.map((family) => FAMILY_SOFT_VAR[family]),
] as const;

/** Thrown when the theme's tokens are not readable, so the caller refuses rather than drawing a blank. */
export class MissingTokensError extends Error {
  readonly tokens: readonly string[];

  constructor(tokens: readonly string[]) {
    super(
      `the theme's tokens are not loaded, so ${String(tokens.length)} required value(s) read empty: ${tokens.join(", ")}`,
    );
    this.name = "MissingTokensError";
    this.tokens = tokens;
  }
}

/** Reads a custom property, with the fallback resolved when the computed value is empty. */
function read(styles: CSSStyleDeclaration, name: string): string {
  return resolveColorToken(styles, name);
}

/** A pixel value from a token, so the drawing's type scale is the stylesheet's rather than a literal. */
function pixels(value: string, fallback: number): number {
  const parsed = Number.parseFloat(value);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback;
}

/**
 * Reads the export palette from the running theme.
 *
 * `root` is the element the theme is applied to — `document.documentElement` in the application — and is
 * a parameter so a test can hand in a known style declaration instead of a live document.
 *
 * # Throws
 *
 * `MissingTokensError` when any required token reads empty. Callers surface that as a refusal with the
 * token names in it; they must not fall back to a guessed colour, because a guessed colour is a colour
 * nobody authored and nobody reviewed.
 */
export function readExportPalette(root: Element): ExportPalette {
  const styles = window.getComputedStyle(root);
  const missing = REQUIRED_TOKENS.filter((name) => read(styles, name) === "");
  if (missing.length > 0) {
    throw new MissingTokensError(missing);
  }

  const family = {} as Record<NodeFamily, string>;
  const familySoft = {} as Record<NodeFamily, string>;
  for (const name of NODE_FAMILIES) {
    family[name] = read(styles, FAMILY_COLOR_VAR[name]);
    familySoft[name] = read(styles, FAMILY_SOFT_VAR[name]);
  }

  return {
    background: read(styles, "--color-canvas"),
    card: read(styles, "--color-surface-raised"),
    cardBorder: read(styles, "--color-border-strong"),
    overlay: read(styles, "--color-surface-overlay"),
    edge: read(styles, "--color-text-faint"),
    text: read(styles, "--color-text"),
    muted: read(styles, "--color-text-muted"),
    faint: read(styles, "--color-text-faint"),
    family,
    familySoft,
    fontFamily: read(styles, "--font-sans"),
    labelSize: pixels(read(styles, "--text-md"), 13),
    captionSize: pixels(read(styles, "--text-xs"), 11),
    titleSize: pixels(read(styles, "--text-xl"), 18),
  };
}

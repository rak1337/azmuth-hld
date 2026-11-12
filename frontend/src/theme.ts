/**
 * The workbench's appearance: always dark, in one of six palettes, with its backdrop rich or calm, plus the
 * home page's napkin, which is the one surface that can be light or dark (or follow the system).
 *
 * The palette and atmosphere are attributes on `<html>`; every colour token in
 * `frontend/ui/src/tokens.css` derives from them. The choice is remembered in this browser only, and a
 * blocked or empty store falls back to Lamplight with its backdrop.
 */

export const PALETTES = [
  { id: "lamplight", name: "Lamplight", note: "A brass lamp over a survey chart" },
  { id: "blueprint", name: "Blueprint", note: "Chalk on drafting cobalt" },
  { id: "phosphor", name: "Phosphor", note: "A green terminal at 3 a.m." },
  { id: "abyss", name: "Abyss", note: "Bioluminescence in deep water" },
  { id: "arcade", name: "Night arcade", note: "Neon over wet asphalt" },
  { id: "forge", name: "Forge", note: "Molten iron and soot" },
] as const;

export const ATMOSPHERES = [
  { id: "rich", name: "Rich", note: "The palette's own backdrop, gently moving" },
  { id: "calm", name: "Calm", note: "Colour and light only" },
] as const;

export const PAPERS = [
  { id: "system", name: "System", note: "Match this device" },
  { id: "light", name: "Light", note: "Ink on white paper" },
  { id: "dark", name: "Dark", note: "Chalk on a dark napkin" },
] as const;

export type PaletteId = (typeof PALETTES)[number]["id"];
export type AtmosphereId = (typeof ATMOSPHERES)[number]["id"];
export type PaperId = (typeof PAPERS)[number]["id"];

export interface Appearance {
  readonly palette: PaletteId;
  readonly atmosphere: AtmosphereId;
  /** The home page's paper: light, dark, or whatever the device prefers. */
  readonly paper: PaperId;
}

export const DEFAULT_APPEARANCE: Appearance = { palette: "lamplight", atmosphere: "rich", paper: "system" };

/** Fired on the window whenever the appearance changes, so a surface drawn outside the root attributes can follow. */
export const APPEARANCE_EVENT = "azmuth:appearance";

const STORAGE_KEY = "azmuth.appearance";

function isPalette(value: unknown): value is PaletteId {
  return PALETTES.some((palette) => palette.id === value);
}

function isAtmosphere(value: unknown): value is AtmosphereId {
  return ATMOSPHERES.some((atmosphere) => atmosphere.id === value);
}

function isPaper(value: unknown): value is PaperId {
  return PAPERS.some((paper) => paper.id === value);
}

/** The remembered appearance, or the default when nothing valid is stored or storage is blocked. */
export function readAppearance(): Appearance {
  try {
    const parsed: unknown = JSON.parse(window.localStorage.getItem(STORAGE_KEY) ?? "null");
    if (parsed === null || typeof parsed !== "object") return DEFAULT_APPEARANCE;
    const { palette, atmosphere, paper } = parsed as Record<string, unknown>;
    return {
      palette: isPalette(palette) ? palette : DEFAULT_APPEARANCE.palette,
      atmosphere: isAtmosphere(atmosphere) ? atmosphere : DEFAULT_APPEARANCE.atmosphere,
      paper: isPaper(paper) ? paper : DEFAULT_APPEARANCE.paper,
    };
  } catch {
    return DEFAULT_APPEARANCE;
  }
}

/** Puts an appearance on the page and remembers it when storage allows. */
export function setAppearance(appearance: Appearance): void {
  const root = document.documentElement;
  root.dataset.theme = "dark";
  root.dataset.palette = appearance.palette;
  root.dataset.atmosphere = appearance.atmosphere;
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(appearance));
  } catch {
    // A private window or blocked storage keeps the choice for this visit only.
  }
  window.dispatchEvent(new CustomEvent<Appearance>(APPEARANCE_EVENT, { detail: appearance }));
}

/** Apply the remembered appearance at start-up. */
export function applyTheme(): void {
  const root = document.documentElement;
  const appearance = readAppearance();
  root.dataset.theme = "dark";
  root.dataset.palette = appearance.palette;
  root.dataset.atmosphere = appearance.atmosphere;
}

let probe: HTMLSpanElement | null = null;

/**
 * A colour token as the browser resolved it.
 *
 * Palette tokens are composed from `calc()` over palette variables, and a canvas or an exported SVG needs
 * the finished colour, not the recipe. The raw value is handed to a hidden probe and read back computed;
 * where the browser cannot resolve it (a test DOM), the raw value is returned unchanged.
 */
export function resolveColorToken(styles: CSSStyleDeclaration, token: string): string {
  const raw = styles.getPropertyValue(token).trim();
  if (raw === "" || !/calc\(|var\(/.test(raw) || typeof document === "undefined" || document.body === null) return raw;
  if (probe === null || !probe.isConnected) {
    probe = document.createElement("span");
    probe.setAttribute("aria-hidden", "true");
    probe.style.display = "none";
    document.body.append(probe);
  }
  probe.style.color = "";
  probe.style.color = raw;
  if (probe.style.color === "") return raw;
  const resolved = getComputedStyle(probe).color.trim();
  return resolved === "" ? raw : resolved;
}

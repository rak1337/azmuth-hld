/**
 * The workbench's appearance: monochrome, in a light mode or a dark mode. Nothing else is chosen.
 *
 * The mode is `data-theme` on `<html>`; every colour token in `frontend/ui/src/tokens.css` follows it.
 * Until the visitor picks one, the page follows the system setting and keeps following it. A pick is
 * remembered in this browser only; blocked storage keeps it for this visit.
 */

export type ThemeMode = "light" | "dark";

/** Fired on the window whenever the mode changes, so a surface drawn outside CSS (a canvas) can follow. */
export const APPEARANCE_EVENT = "azmuth:appearance";

const STORAGE_KEY = "azmuth-hld.theme";

function isMode(value: unknown): value is ThemeMode {
  return value === "light" || value === "dark";
}

function systemMode(): ThemeMode {
  return typeof window.matchMedia === "function" && window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
}

/** The visitor's own pick, or null when they have not made one (or storage is blocked). */
function storedMode(): ThemeMode | null {
  try {
    const value = window.localStorage.getItem(STORAGE_KEY);
    return isMode(value) ? value : null;
  } catch {
    return null;
  }
}

/** The mode the page is in now. */
export function readTheme(): ThemeMode {
  const current = document.documentElement.dataset.theme;
  return isMode(current) ? current : storedMode() ?? systemMode();
}

function paint(mode: ThemeMode): void {
  document.documentElement.dataset.theme = mode;
  window.dispatchEvent(new CustomEvent<ThemeMode>(APPEARANCE_EVENT, { detail: mode }));
}

/** Puts a mode on the page and remembers it when storage allows. */
export function setTheme(mode: ThemeMode): void {
  try {
    window.localStorage.setItem(STORAGE_KEY, mode);
  } catch {
    // A private window or blocked storage keeps the choice for this visit only.
  }
  paint(mode);
}

let following = false;

/** Apply the remembered mode at start-up, and follow the system until the visitor picks one. */
export function applyTheme(): void {
  document.documentElement.dataset.theme = storedMode() ?? systemMode();
  if (following || typeof window.matchMedia !== "function") return;
  following = true;
  window.matchMedia("(prefers-color-scheme: dark)").addEventListener("change", (event) => {
    if (storedMode() === null) paint(event.matches ? "dark" : "light");
  });
}

let probe: HTMLSpanElement | null = null;

/**
 * A colour token as the browser resolved it.
 *
 * A canvas or an exported SVG needs the finished colour, and a token may be written as `var()` over another
 * token. The raw value is handed to a hidden probe and read back computed; where the browser cannot resolve
 * it (a test DOM), the raw value is returned unchanged.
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

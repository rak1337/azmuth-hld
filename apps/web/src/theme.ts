/**
 * Theme controller. Dark is the default and the tokens define both themes, so switching is a token
 * swap on one attribute and nothing else in the app branches on it.
 */

/** The two themes. */
export type Theme = "dark" | "light";

/** Storage key for the chosen theme. */
export const THEME_STORAGE_KEY = "azmuth-hld.theme";

/** The theme used when nothing is stored. */
export const DEFAULT_THEME: Theme = "dark";

/** Reads the stored theme, falling back to the default. */
export function readStoredTheme(): Theme {
  try {
    const stored = window.localStorage.getItem(THEME_STORAGE_KEY);
    return stored === "light" || stored === "dark" ? stored : DEFAULT_THEME;
  } catch {
    return DEFAULT_THEME;
  }
}

/** Writes the chosen theme, ignoring storage being unavailable. */
export function storeTheme(theme: Theme): void {
  try {
    window.localStorage.setItem(THEME_STORAGE_KEY, theme);
  } catch {
    // A blocked storage API must not break the surface; the attribute still applies for this session.
  }
}

/** Applies a theme to the document root. Idempotent. */
export function applyTheme(theme: Theme): void {
  document.documentElement.dataset.theme = theme;
}

/**
 * Switches theme so it snaps rather than smears.
 *
 * A theme flip changes colour, background, border and shadow on nearly every element at once, so every
 * transition on those properties would fire together and the swap would cross-fade into mush. Suppress
 * all transitions, force a reflow, then remove the suppression on the next frame.
 */
export function switchTheme(theme: Theme): void {
  const style = document.createElement("style");
  style.appendChild(document.createTextNode("*,*::before,*::after{transition:none !important}"));
  document.head.appendChild(style);
  applyTheme(theme);
  storeTheme(theme);
  // Reading a layout property forces the style change to be applied before transitions come back.
  void document.body.offsetHeight;
  window.requestAnimationFrame(() => {
    style.remove();
  });
}

/**
 * The theme switch.
 *
 * The icon cross-fades between sun and moon with scale, opacity and blur, and the label beside it states
 * the theme in words, so the state is never carried by motion alone.
 */

import { Button } from "@azmuth-hld/ui";

import type { Theme } from "../theme";

/** Props for the theme switch. */
export interface ThemeToggleProps {
  readonly theme: Theme;
  readonly onToggle: () => void;
}

/** Switches between the dark and light themes. */
export function ThemeToggle({ theme, onToggle }: ThemeToggleProps) {
  const next = theme === "dark" ? "light" : "dark";
  return (
    <Button
      icon={theme === "dark" ? "moon" : "sun"}
      onClick={onToggle}
      aria-label={`Switch to the ${next} theme`}
      data-testid="theme-toggle"
    >
      {theme === "dark" ? "Dark" : "Light"}
    </Button>
  );
}

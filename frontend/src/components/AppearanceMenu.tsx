/**
 * Light or dark: one button, one click. It shows the mode a press would switch to, and the choice is
 * remembered in this browser.
 */

import { memo, useEffect, useState } from "react";

import { IconButton } from "@azmuth-hld/ui";

import { APPEARANCE_EVENT, readTheme, setTheme, type ThemeMode } from "../theme";

export const AppearanceMenu = memo(function AppearanceMenu() {
  const [mode, setMode] = useState<ThemeMode>(readTheme);

  // The system setting can change the mode while no pick is stored; follow it so the icon stays honest.
  useEffect(() => {
    const follow = () => setMode(readTheme());
    window.addEventListener(APPEARANCE_EVENT, follow);
    return () => window.removeEventListener(APPEARANCE_EVENT, follow);
  }, []);

  const next: ThemeMode = mode === "dark" ? "light" : "dark";
  return (
    <IconButton
      icon={mode === "dark" ? "sun" : "moon"}
      label={`Switch to ${next} mode`}
      data-testid="appearance-menu"
      onClick={() => {
        setTheme(next);
        setMode(next);
      }}
    />
  );
});

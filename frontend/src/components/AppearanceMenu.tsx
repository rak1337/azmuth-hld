/**
 * Appearance: the world the workbench is drawn in, whether its backdrop is rich or calm, and whether the
 * home page's napkin is light or dark.
 *
 * A small popover from the bar. Choosing applies at once, so the visitor sees the change while the menu is
 * still open, and it is remembered in this browser.
 */

import { memo, useEffect, useRef, useState } from "react";

import { ATMOSPHERES, PALETTES, PAPERS, readAppearance, setAppearance, type Appearance } from "../theme";

/** Memoised and drawn only while open: six postcards are not worth rebuilding on every change to the bar. */
export const AppearanceMenu = memo(function AppearanceMenu() {
  const menuRef = useRef<HTMLDetailsElement>(null);
  const [appearance, setLocal] = useState<Appearance>(readAppearance);
  const [open, setOpen] = useState(false);

  // A click on a choice's label briefly leaves focus nowhere, so blur alone cannot tell "left the menu"
  // from "picked something in it". A press outside closes it; so does focus landing somewhere else.
  useEffect(() => {
    if (!open) return;
    const onPointerDown = (event: PointerEvent) => {
      const menu = menuRef.current;
      if (menu && event.target instanceof Node && !menu.contains(event.target)) menu.open = false;
    };
    document.addEventListener("pointerdown", onPointerDown);
    return () => document.removeEventListener("pointerdown", onPointerDown);
  }, [open]);

  function choose(next: Appearance) {
    setLocal(next);
    setAppearance(next);
  }

  return (
    <details
      className="bar__menu appearance"
      ref={menuRef}
      data-testid="appearance-menu"
      onKeyDown={(event) => {
        if (event.key === "Escape" && menuRef.current?.open) {
          event.preventDefault();
          event.stopPropagation();
          menuRef.current.open = false;
          menuRef.current.querySelector("summary")?.focus();
        }
      }}
      onToggle={(event) => setOpen(event.currentTarget.open)}
      onBlur={(event) => {
        if (menuRef.current && event.relatedTarget !== null && !event.currentTarget.contains(event.relatedTarget)) menuRef.current.open = false;
      }}
    >
      <summary className="bar__trigger appearance__trigger" aria-label="Appearance">
        <span className="appearance__swatch" data-palette={appearance.palette} aria-hidden="true" />
        <span className="appearance__trigger-label">Appearance</span>
      </summary>
      {open ? <div className="bar__popover appearance__panel">
        <fieldset className="appearance__group">
          <legend>Palette</legend>
          <div className="appearance__palettes">
            {PALETTES.map((palette) => (
              <label key={palette.id} className="appearance__palette" data-palette={palette.id}>
                <input
                  type="radio"
                  name="appearance-palette"
                  value={palette.id}
                  checked={appearance.palette === palette.id}
                  onChange={() => choose({ ...appearance, palette: palette.id })}
                />
                <span className="appearance__postcard" aria-hidden="true">
                  <svg className="appearance__mini" viewBox="0 0 120 56" preserveAspectRatio="xMidYMid meet">
                    <path className="appearance__mini-wire" d="M22 38 C44 38 40 18 62 18 M62 18 C82 18 80 36 100 36" />
                    <circle className="appearance__mini-spark" cx="41" cy="27" r="2.4" />
                    <rect className="appearance__mini-node" x="10" y="31" width="24" height="14" rx="4" />
                    <rect className="appearance__mini-node appearance__mini-node--hot" x="50" y="11" width="24" height="14" rx="4" />
                    <rect className="appearance__mini-node" x="88" y="29" width="24" height="14" rx="4" />
                  </svg>
                </span>
                <span className="appearance__text">
                  <strong className="appearance__name">{palette.name}</strong>
                  <small>{palette.note}</small>
                </span>
              </label>
            ))}
          </div>
        </fieldset>
        <fieldset className="appearance__group">
          <legend>Backdrop</legend>
          <div className="appearance__skies">
            {ATMOSPHERES.map((atmosphere) => (
              <label key={atmosphere.id} className="appearance__sky">
                <input
                  type="radio"
                  name="appearance-atmosphere"
                  value={atmosphere.id}
                  checked={appearance.atmosphere === atmosphere.id}
                  onChange={() => choose({ ...appearance, atmosphere: atmosphere.id })}
                />
                <span className="appearance__text">
                  <strong>{atmosphere.name}</strong>
                  <small>{atmosphere.note}</small>
                </span>
              </label>
            ))}
          </div>
        </fieldset>
        <fieldset className="appearance__group">
          <legend>Home page</legend>
          <div className="appearance__skies appearance__papers">
            {PAPERS.map((paper) => (
              <label key={paper.id} className="appearance__sky">
                <input
                  type="radio"
                  name="appearance-paper"
                  value={paper.id}
                  checked={appearance.paper === paper.id}
                  onChange={() => choose({ ...appearance, paper: paper.id })}
                  data-testid={`appearance-paper-${paper.id}`}
                />
                <span className="appearance__text">
                  <strong>{paper.name}</strong>
                  <small>{paper.note}</small>
                </span>
              </label>
            ))}
          </div>
        </fieldset>
      </div> : null}
    </details>
  );
});

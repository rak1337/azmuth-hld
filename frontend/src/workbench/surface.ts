/**
 * What the workbench has on screen around the canvas, as one state machine.
 *
 * Before this, each panel had its own flag in `App.tsx` and every handler remembered to close the others.
 * That let impossible screens exist, for example two modal sheets open at once or the parts list open
 * while the simulate view hides it. Each event now names what the reader did, and {@link surfaceReducer}
 * decides the whole next screen.
 *
 * | Event              | Effect                                                                    |
 * | ------------------ | ------------------------------------------------------------------------- |
 * | `mode`             | Switch view. Leaving simulate closes the run sheet.                       |
 * | `library/toggle`   | Show or hide the parts list. From simulate it returns to design first.   |
 * | `library/parts`    | Open the parts list with its search focused (the `A` and `/` keys).       |
 * | `library/examples` | Open the examples list with focus on it. Allowed in either view.          |
 * | `library/tab`      | Pick a tab. Parts can only be added in design, so it returns there.       |
 * | `library/close`    | Hide the library.                                                         |
 * | `inspect`          | Open the details panel for the selection, hiding the library it covers.   |
 * | `details/close`    | Close the details panel (also sent whenever the selection changes).       |
 * | `sheet/open`       | Open a modal sheet. Only one can be open, so it replaces any other.       |
 * | `sheet/close`      | Close the open sheet, or only `sheet` when named, so a stale close is safe. |
 *
 * The palette, the shortcut sheet and the event timeline belong to the simulation state, because they are
 * driven by playback keys; they are not part of this machine.
 */

export type ViewMode = "design" | "simulate";
export type LibraryTab = "parts" | "templates";
/** The modal sheets. One at most, because each one traps focus and covers the canvas. */
export type SheetId = "run" | "review" | "checks" | "diagnostics";

export interface Surface {
  readonly mode: ViewMode;
  readonly library: {
    readonly open: boolean;
    readonly tab: LibraryTab;
    /** Bumped each time something asks the library to take focus; the list focuses when it changes. */
    readonly focusRequest: number;
  };
  readonly detailsOpen: boolean;
  readonly sheet: SheetId | null;
}

export type SurfaceEvent =
  | { readonly type: "mode"; readonly mode: ViewMode }
  | { readonly type: "library/toggle" }
  | { readonly type: "library/parts" }
  | { readonly type: "library/examples" }
  | { readonly type: "library/tab"; readonly tab: LibraryTab }
  | { readonly type: "library/close" }
  | { readonly type: "inspect" }
  | { readonly type: "details/close" }
  | { readonly type: "sheet/open"; readonly sheet: SheetId }
  | { readonly type: "sheet/close"; readonly sheet?: SheetId };

export const INITIAL_SURFACE: Surface = {
  mode: "design",
  library: { open: false, tab: "parts", focusRequest: 0 },
  detailsOpen: false,
  sheet: null,
};

function enterMode(surface: Surface, mode: ViewMode): Surface {
  if (surface.mode === mode) return surface;
  // The run sheet sets up a simulation; it has nothing to say about a design.
  return { ...surface, mode, sheet: mode === "design" && (surface.sheet === "run" || surface.sheet === "review") ? null : surface.sheet };
}

export function surfaceReducer(surface: Surface, event: SurfaceEvent): Surface {
  switch (event.type) {
    case "mode":
      return enterMode(surface, event.mode);
    case "library/toggle": {
      if (surface.mode === "simulate") {
        return { ...enterMode(surface, "design"), detailsOpen: false, library: { ...surface.library, open: true, tab: "parts" } };
      }
      // Coming from the examples tab, the first press shows parts rather than closing the panel.
      const open = surface.library.tab === "templates" ? true : !surface.library.open;
      return { ...surface, detailsOpen: open ? false : surface.detailsOpen, library: { ...surface.library, open, tab: "parts" } };
    }
    case "library/parts":
      return {
        ...enterMode(surface, "design"),
        detailsOpen: false,
        library: { open: true, tab: "parts", focusRequest: surface.library.focusRequest + 1 },
      };
    case "library/examples":
      return { ...surface, library: { open: true, tab: "templates", focusRequest: surface.library.focusRequest + 1 } };
    case "library/tab": {
      const next = event.tab === "parts" ? enterMode(surface, "design") : surface;
      return { ...next, library: { ...surface.library, tab: event.tab } };
    }
    case "library/close":
      return surface.library.open ? { ...surface, library: { ...surface.library, open: false } } : surface;
    case "inspect":
      return { ...surface, detailsOpen: true, library: { ...surface.library, open: false } };
    case "details/close":
      return surface.detailsOpen ? { ...surface, detailsOpen: false } : surface;
    case "sheet/open":
      return { ...(event.sheet === "run" || event.sheet === "review" ? enterMode(surface, "simulate") : surface), sheet: event.sheet };
    case "sheet/close":
      if (surface.sheet === null || (event.sheet !== undefined && event.sheet !== surface.sheet)) return surface;
      return { ...surface, sheet: null };
  }
}

/** Whether the library is actually on screen: the simulate view only shows it for picking an example. */
export function libraryVisible(surface: Surface): boolean {
  return surface.library.open && (surface.mode === "design" || surface.library.tab === "templates");
}

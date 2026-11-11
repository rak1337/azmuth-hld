import { useEffect, useRef, type Dispatch } from "react";
import type { EditorAction } from "../graph/reducer";
import type { Lens } from "../sim/playback";

/** Everything the workbench shortcuts read or change. The hook always sees the latest values. */
export interface WorkbenchKeys {
  readonly viewMode: "design" | "simulate";
  readonly diagnosticsOpen: boolean;
  readonly checksOpen: boolean;
  readonly runOpen: boolean;
  readonly libraryOpen: boolean;
  readonly paletteOpen: boolean;
  readonly shortcutsOpen: boolean;
  readonly timelineOpen: boolean;
  readonly hasSelection: boolean;
  readonly setDiagnosticsOpen: (open: boolean) => void;
  readonly setChecksOpen: (open: boolean) => void;
  readonly setRunOpen: (open: boolean) => void;
  readonly setLibraryOpen: (open: boolean) => void;
  readonly setPaletteOpen: (open: boolean) => void;
  readonly setShortcutsOpen: (open: boolean) => void;
  readonly setDetailsOpen: (open: boolean) => void;
  readonly setLibraryTab: (tab: "parts" | "templates") => void;
  readonly setPartsFocusRequest: (update: (value: number) => number) => void;
  readonly setLens: (lens: Lens) => void;
  readonly clearSelection: () => void;
  readonly handleDeleteSelection: () => void;
  readonly selectRequest: (id: number) => void;
  readonly nearestRequest: () => number | null | undefined;
  readonly followSlowest: () => void;
  readonly followLongestWaiting: () => void;
  readonly dispatch: Dispatch<EditorAction>;
  readonly playback: {
    readonly toggle: () => void;
    readonly step: (direction: 1 | -1) => void;
    readonly nextRejection: () => void;
    readonly nextSaturation: () => void;
    readonly toggleTimeline: () => void;
  };
}

// Keyboard: the whole surface has to work without a pointer, and the sheet in the bar lists exactly
// these keys. Space opens the palette because the design says so; playback is Enter or K.
export function useWorkbenchKeys(keys: WorkbenchKeys): void {
  const latest = useRef(keys);
  latest.current = keys;
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      const k = latest.current;
      const target = event.target;
      // A slider is not a text field: after scrubbing, `F`, `T`, `X` and the lens keys must still work.
      // Only controls that take text (or a select, or a rich-text surface) swallow the shortcuts.
      const inputType = target instanceof HTMLInputElement ? target.type : "";
      const typing =
        target instanceof HTMLElement &&
        (target.isContentEditable ||
          target.tagName === "TEXTAREA" ||
          target.tagName === "SELECT" ||
          (target.tagName === "INPUT" && !["range", "checkbox", "radio", "button", "submit", "reset"].includes(inputType)));

      // Native range navigation belongs to the focused control, including service/replica levers.
      if (inputType === "range" && ["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown", "Home", "End", "PageUp", "PageDown"].includes(event.key)) return;

      if (event.key === "Escape") {
        if (k.diagnosticsOpen) {
          k.setDiagnosticsOpen(false);
        } else if (k.checksOpen) {
          k.setChecksOpen(false);
        } else if (k.paletteOpen) {
          k.setPaletteOpen(false);
        } else if (k.shortcutsOpen) {
          k.setShortcutsOpen(false);
        } else if (k.runOpen) {
          // The drawers are closable from the surface that opened them. A drawer's own Escape listener is
          // not enough on its own: this handler runs first and its state update can re-render the drawer,
          // tearing that listener down before the event reaches it.
          k.setRunOpen(false);
        } else if (k.timelineOpen) {
          k.playback.toggleTimeline();
        } else if (k.viewMode === "design" && k.libraryOpen) {
          k.setLibraryOpen(false);
        } else if (!typing) {
          k.clearSelection();
        }
        return;
      }
      if (typing) {
        return;
      }
      // Let native controls consume Space before the canvas shortcut sees it.
      if (event.code === "Space" && target instanceof HTMLElement && target.closest("button, summary, [role='button']")) {
        return;
      }
      if (k.viewMode === "design" && event.code === "Space") return;
      if (k.viewMode === "design" && !event.metaKey && !event.ctrlKey && !event.altKey && (event.key === "/" || event.key.toLowerCase() === "a")) {
        event.preventDefault();
        if (!k.paletteOpen && !k.shortcutsOpen) { k.setDetailsOpen(false); k.setLibraryTab("parts"); k.setLibraryOpen(true); k.setPartsFocusRequest(value => value + 1); }
        return;
      }
      if (event.code === "Space" || event.key === "/" || ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k")) {
        event.preventDefault();
        k.setPaletteOpen(!k.paletteOpen);
        return;
      }
      if (event.key === "?") {
        event.preventDefault();
        k.setShortcutsOpen(!k.shortcutsOpen);
        return;
      }
      if (k.paletteOpen || k.shortcutsOpen) {
        return;
      }
      // Enter activates a focused control. The playback shortcut only applies on the canvas/body;
      // consuming it here would make the overlap recovery and every other button keyboard-inert.
      if (event.key === "Enter" && target instanceof Element && target.closest("button, summary, a, [role='button']")) {
        return;
      }
      // Playback keys. They move the playhead only; no key here can start a run.
      if (k.viewMode === "simulate" && (event.key === "Enter" || event.key.toLowerCase() === "k")) {
        event.preventDefault();
        k.playback.toggle();
        return;
      }
      if (k.viewMode === "simulate" && event.key === "ArrowRight") {
        event.preventDefault();
        k.playback.step(1);
        return;
      }
      if (k.viewMode === "simulate" && event.key === "ArrowLeft") {
        event.preventDefault();
        k.playback.step(-1);
        return;
      }
      if (k.viewMode === "simulate" && event.key.toLowerCase() === "r") {
        event.preventDefault();
        k.playback.nextRejection();
        return;
      }
      if (k.viewMode === "simulate" && event.key.toLowerCase() === "s") {
        event.preventDefault();
        k.playback.nextSaturation();
        return;
      }
      if (k.viewMode === "simulate" && event.key.toLowerCase() === "t") {
        event.preventDefault();
        const nearest = k.nearestRequest();
        if (nearest !== null && nearest !== undefined) {
          k.selectRequest(nearest);
        }
        return;
      }
      if (k.viewMode === "simulate" && event.key.toLowerCase() === "f") {
        event.preventDefault();
        k.followSlowest();
        return;
      }
      if (k.viewMode === "simulate" && event.key.toLowerCase() === "x") {
        event.preventDefault();
        k.followLongestWaiting();
        return;
      }
      if (k.viewMode === "simulate" && event.key.toLowerCase() === "p") {
        event.preventDefault();
        k.setLens("pressure");
        return;
      }
      if (k.viewMode === "simulate" && event.key.toLowerCase() === "l") {
        event.preventDefault();
        k.setLens("levers");
        return;
      }
      if (k.viewMode === "simulate" && event.key === "1") {
        event.preventDefault();
        k.setLens("trace");
        return;
      }
      const meta = event.metaKey || event.ctrlKey;
      if (meta && event.key.toLowerCase() === "z") {
        event.preventDefault();
        k.dispatch(event.shiftKey ? { type: "history/redo" } : { type: "history/undo" });
        return;
      }
      if (event.key === "Delete" || event.key === "Backspace") {
        if (k.hasSelection) {
          event.preventDefault();
          k.handleDeleteSelection();
        }
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);
}

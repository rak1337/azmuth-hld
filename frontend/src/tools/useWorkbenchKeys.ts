import { useEffect, useRef, type Dispatch } from "react";
import type { EditorAction } from "../graph/reducer";
import type { Lens } from "../sim/playback";
import type { Surface, SurfaceEvent } from "../workbench/surface";

/** Everything the workbench shortcuts read or change. The hook always sees the latest values. */
export interface WorkbenchKeys {
  readonly surface: Surface;
  readonly send: Dispatch<SurfaceEvent>;
  readonly paletteOpen: boolean;
  readonly shortcutsOpen: boolean;
  readonly timelineOpen: boolean;
  readonly hasSelection: boolean;
  readonly setPaletteOpen: (open: boolean) => void;
  readonly setShortcutsOpen: (open: boolean) => void;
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

/** Whether a control takes text, so a letter pressed in it is typing. A slider or a checkbox does not. */
export function takesText(target: EventTarget | null): boolean {
  return (
    target instanceof HTMLElement &&
    (target.isContentEditable ||
      target.tagName === "TEXTAREA" ||
      target.tagName === "SELECT" ||
      (target instanceof HTMLInputElement && !["range", "checkbox", "radio", "button", "submit", "reset"].includes(target.type)))
  );
}

// Keyboard: the whole surface has to work without a pointer, and the sheet in the bar lists exactly
// these keys. Space opens the palette because the design says so; playback is Enter or K.
export function useWorkbenchKeys(keys: WorkbenchKeys): void {
  const latest = useRef(keys);
  latest.current = keys;
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      const k = latest.current;
      const viewMode = k.surface.mode;
      const target = event.target;
      // A slider is not a text field: after scrubbing, `F`, `T`, `X` and the lens keys must still work.
      // Only controls that take text (or a select, or a rich-text surface) swallow the shortcuts.
      const inputType = target instanceof HTMLInputElement ? target.type : "";
      const typing = takesText(target);

      // Native range navigation belongs to the focused control, including service/replica levers.
      if (inputType === "range" && ["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown", "Home", "End", "PageUp", "PageDown"].includes(event.key)) return;

      if (event.key === "Escape") {
        // Topmost first. An open drawer takes its own Escape before this listener sees it; the sheet branch
        // stays for a sheet whose drawer has not taken focus or the key.
        if (k.surface.sheet !== null) {
          k.send({ type: "sheet/close" });
        } else if (k.paletteOpen) {
          k.setPaletteOpen(false);
        } else if (k.shortcutsOpen) {
          k.setShortcutsOpen(false);
        } else if (k.timelineOpen) {
          k.playback.toggleTimeline();
        } else if (viewMode === "design" && k.surface.library.open) {
          k.send({ type: "library/close" });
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
      if (viewMode === "design" && event.code === "Space") return;
      if (viewMode === "design" && !event.metaKey && !event.ctrlKey && !event.altKey && (event.key === "/" || event.key.toLowerCase() === "a")) {
        event.preventDefault();
        if (!k.paletteOpen && !k.shortcutsOpen) k.send({ type: "library/parts" });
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
      // Playback keys. They move the playhead only; no key here can start a run. With a modifier held the
      // key is the browser's own: reload, find, print, or back.
      const playbackKeys = viewMode === "simulate" && !event.metaKey && !event.ctrlKey && !event.altKey;
      if (playbackKeys && (event.key === "Enter" || event.key.toLowerCase() === "k")) {
        event.preventDefault();
        k.playback.toggle();
        return;
      }
      if (playbackKeys && event.key === "ArrowRight") {
        event.preventDefault();
        k.playback.step(1);
        return;
      }
      if (playbackKeys && event.key === "ArrowLeft") {
        event.preventDefault();
        k.playback.step(-1);
        return;
      }
      if (playbackKeys && event.key.toLowerCase() === "r") {
        event.preventDefault();
        k.playback.nextRejection();
        return;
      }
      if (playbackKeys && event.key.toLowerCase() === "s") {
        event.preventDefault();
        k.playback.nextSaturation();
        return;
      }
      if (playbackKeys && event.key.toLowerCase() === "t") {
        event.preventDefault();
        const nearest = k.nearestRequest();
        if (nearest !== null && nearest !== undefined) {
          k.selectRequest(nearest);
        }
        return;
      }
      if (playbackKeys && event.key.toLowerCase() === "f") {
        event.preventDefault();
        k.followSlowest();
        return;
      }
      if (playbackKeys && event.key.toLowerCase() === "x") {
        event.preventDefault();
        k.followLongestWaiting();
        return;
      }
      if (playbackKeys && event.key.toLowerCase() === "p") {
        event.preventDefault();
        k.setLens("pressure");
        return;
      }
      if (playbackKeys && event.key.toLowerCase() === "l") {
        event.preventDefault();
        k.setLens("levers");
        return;
      }
      if (playbackKeys && event.key === "1") {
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

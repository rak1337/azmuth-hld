/**
 * What the Lab was showing when the reader stepped over to Learn: the document with its undo history,
 * whether they were designing or simulating, and how the run was set up (traffic, lens, playback speed). The Lab unmounts while Learn is open (so its keyboard
 * shortcuts stay quiet), and picks this up when it mounts again. Held in memory only; a reload starts
 * the Lab as it always has.
 */

import type { EditorState } from "../graph/model";
import type { Lens, PlaybackSpeed } from "../sim/playback";
import type { RunSettings } from "../sim/runInputs";
import type { ViewMode } from "../workbench/surface";

let editor: EditorState | null = null;
let mode: ViewMode = "design";

/** The run set-up the simulation provider starts from. */
export interface KeptRun {
  readonly settings: RunSettings;
  readonly lens: Lens;
  readonly speed: PlaybackSpeed;
}

let run: KeptRun | null = null;

export function keepLabEditor(state: EditorState): void {
  editor = state;
}

export function keptLabEditor(): EditorState | null {
  return editor;
}

export function keepLabMode(next: ViewMode): void {
  mode = next;
}

export function keptLabMode(): ViewMode {
  return mode;
}

export function keepLabRun(next: KeptRun): void {
  run = next;
}

export function keptLabRun(): KeptRun | null {
  return run;
}

/** Drops what was kept, so the next Lab starts fresh. Unit tests call this between renders. */
export function forgetLab(): void {
  editor = null;
  mode = "design";
  run = null;
}

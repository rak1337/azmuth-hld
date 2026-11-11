/**
 * The keyboard shortcut sheet.
 *
 * The drawing tools this workbench is measured against ship one; ours had undocumented keys, which is the
 * same as having none. It is a dialog rather than a panel: it appears on `?` or from the bar, and it
 * leaves again.
 *
 * Every entry is the key the surface actually listens for, and the two lists are kept apart: keys that
 * move the camera or the playhead, and keys that change what is being looked at. A shortcut sheet that
 * lists a key the surface does not handle is worse than no sheet.
 */

import { Icon } from "@azmuth-hld/ui";

/** One documented shortcut. */
export interface Shortcut {
  readonly keys: string;
  readonly what: string;
}

/** The keys that move playback. */
export const PLAYBACK_SHORTCUTS: readonly Shortcut[] = [
  { keys: "Enter", what: "play or pause the run" },
  { keys: "← →", what: "step one reported event back or forward" },
  { keys: "R", what: "jump to the next rejection" },
  { keys: "S", what: "jump to the next moment every server is busy" },
  { keys: "⌘/Ctrl Z", what: "undo a document edit" },
  { keys: "Shift+Ctrl/⌘ Z", what: "redo it" },
];

/** The keys that change what is being looked at. */
export const LENS_SHORTCUTS: readonly Shortcut[] = [
  { keys: "Drag canvas", what: "pan the view; use Shift-drag to select components" },
  { keys: "/ or space", what: "open the command palette: commands, components, all 34 kinds" },
  { keys: "T", what: "follow the request nearest the pointer" },
  { keys: "F", what: "follow the slowest request the trace reports" },
  { keys: "X", what: "follow the request that waited longest" },
  { keys: "P", what: "the Pressure lens: waiting as chip stacks, and what binds" },
  { keys: "L", what: "the What if view: adjust capacity in the selected component panel" },
  { keys: "W", what: "present the components: the graph, walked one component at a time" },
  { keys: "1", what: "back to the Trace lens" },
  { keys: "Esc", what: "close this, or clear the selection" },
  { keys: "?", what: "this sheet" },
  { keys: "Delete", what: "delete the selected component or relationship" },
];

/** Props for the sheet. */
export interface ShortcutSheetProps {
  readonly open: boolean;
  readonly viewMode?: "design" | "simulate";
  readonly onClose: () => void;
}

/** The `?` sheet. */
export function ShortcutSheet({ open, onClose, viewMode = "simulate" }: ShortcutSheetProps) {
  if (!open) {
    return null;
  }
  return (
    <div className="shortcuts" data-testid="shortcuts" role="dialog" aria-modal="true" aria-label="Keyboard shortcuts">
      <button type="button" className="shortcuts__scrim" aria-label="Close the shortcut sheet" onClick={onClose} />
      <div className="shortcuts__panel">
        <header className="shortcuts__head">
          <h2 className="shortcuts__title">
            <Icon name="keyboard" size={14} /> Keys
          </h2>
          <button type="button" className="shortcuts__close" data-testid="shortcuts-close" onClick={onClose}>
            <Icon name="close" size={14} /> Close
          </button>
        </header>
        <div className="shortcuts__columns">
          {(viewMode === "design" ? [
            { title: "Drawing", items: [
              { keys: "A or /", what: "open the parts drawer" },
              { keys: "N / double-click canvas", what: "pick a component at the drawing point in Select mode" },
              { keys: "Tab to ports · Enter / Space", what: "choose an output, then an input to connect" },
              { keys: "Drag port to empty canvas", what: "add a connected component upstream or downstream" },
              { keys: "V", what: "select and move components" },
              { keys: "H", what: "pan the canvas" },
              { keys: "F", what: "focus selected components or a connection" },
              { keys: "Hold Space", what: "pan temporarily; release to return" },
              { keys: "F2 / double-click", what: "rename a component inline" },
              { keys: "Arrow keys / Shift+arrows", what: "move selected components one / four grid steps" },
              { keys: "Shift-drag", what: "select several components" },
              { keys: "⌘/Ctrl Z", what: "undo a document edit" },
              { keys: "Shift+Ctrl/⌘ Z", what: "redo it" },
              { keys: "Delete", what: "delete the selected component or connection" },
              { keys: "⌘/Ctrl K", what: "open commands" },
              { keys: "Esc", what: "close this, or clear the selection" },
            ] },
          ] : [
            { title: "Playback", items: PLAYBACK_SHORTCUTS },
            { title: "What you are looking at", items: LENS_SHORTCUTS },
          ]).map((group) => (
            <section className="shortcuts__group" key={group.title}>
              <h3 className="shortcuts__group-title">{group.title}</h3>
              <dl className="shortcuts__list">
                {group.items.map((shortcut) => (
                  <div className="shortcuts__row" key={shortcut.keys}>
                    <dt>
                      <kbd>{shortcut.keys}</kbd>
                    </dt>
                    <dd>{shortcut.what}</dd>
                  </div>
                ))}
              </dl>
            </section>
          ))}
        </div>
      </div>
    </div>
  );
}

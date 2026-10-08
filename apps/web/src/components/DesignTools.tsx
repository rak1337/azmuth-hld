import { useRef } from "react";
import { Icon } from "@azmuth-hld/ui";

export type DrawingTool = "select" | "pan";

interface DesignToolsProps {
  readonly tool: DrawingTool;
  readonly onTool: (tool: DrawingTool) => void;
  readonly libraryOpen: boolean;
  readonly onParts: () => void;
  readonly onArrange?: () => void;
  readonly onUndo?: () => void;
  readonly onRedo?: () => void;
  readonly undoAvailable: boolean;
  readonly redoAvailable: boolean;
  readonly hasNodes: boolean;
  readonly onFocus?: () => void;
  readonly showAllLinks: boolean;
  readonly onAllLinks: () => void;
  readonly showMinimap: boolean;
  readonly onMinimap: () => void;
  readonly onConnections: () => void;
  readonly onReadingView?: () => void;
}

/** Drawing actions stay on the drawing surface; simulation has its own transport. */
export function DesignTools({ tool, onTool, libraryOpen, onParts, onArrange, onUndo, onRedo, undoAvailable, redoAvailable, hasNodes, onFocus, showAllLinks, onAllLinks, showMinimap, onMinimap, onConnections, onReadingView }: DesignToolsProps) {
  const menuRef = useRef<HTMLDetailsElement>(null);
  return <div className="drawing-tools" role="toolbar" aria-label="Drawing tools">
    <button type="button" className="drawing-tools__parts" aria-label="Components" title="Components · A or /" aria-expanded={libraryOpen} aria-controls="component-library" onClick={onParts}><Icon name="plus" size={18} /><span>Components</span></button>
    <div className="drawing-tools__separator" />
    <button type="button" aria-label="Select and move components" title="Select and move · V" aria-pressed={tool === "select"} onClick={() => onTool("select")}><Icon name="cursor" size={18} /></button>
    <button type="button" aria-label="Pan canvas" title="Pan canvas · H, or hold Space" aria-pressed={tool === "pan"} onClick={() => onTool("pan")}><Icon name="hand" size={18} /></button>
    <div className="drawing-tools__separator" />
    <button type="button" aria-label="Undo" title="Undo · ⌘Z" disabled={!undoAvailable} onClick={onUndo}><Icon name="undo" size={18} /></button>
    <button type="button" aria-label="Redo" title="Redo · ⇧⌘Z" disabled={!redoAvailable} onClick={onRedo}><Icon name="redo" size={18} /></button>
    <div className="drawing-tools__separator" />
    <button type="button" aria-label="Arrange components" title="Arrange components" disabled={!hasNodes} onClick={onArrange}><Icon name="tidy" size={18} /></button>
    <details ref={menuRef} className="drawing-tools__more" onKeyDown={event => { if (event.key === "Escape") { event.preventDefault(); event.stopPropagation(); menuRef.current!.open = false; menuRef.current!.querySelector("summary")?.focus(); } }} onBlur={event => { if (!event.currentTarget.contains(event.relatedTarget)) menuRef.current!.open = false; }}>
      <summary aria-label="More drawing tools" title="More drawing tools"><Icon name="chevronDown" size={16} /></summary>
      <div onClick={() => { menuRef.current!.open = false; }}>
        <button type="button" disabled={onFocus === undefined} onClick={onFocus}>Focus selection · F</button>
        <button type="button" aria-pressed={showAllLinks} onClick={onAllLinks}>{showAllLinks ? "Focus connections around selection" : "Show all connections"}</button>
        <button type="button" aria-pressed={showMinimap} onClick={onMinimap}>{showMinimap ? "Hide minimap" : "Show minimap"}</button>
        <button type="button" disabled={!hasNodes} onClick={onConnections}>Explore connections</button>
        {onReadingView === undefined ? null : <button type="button" onClick={onReadingView}>Read from start</button>}
      </div>
    </details>
  </div>;
}

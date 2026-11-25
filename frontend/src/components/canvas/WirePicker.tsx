import { useEffect, useRef } from "react";

import type { Edge, Node } from "@azmuth-hld/contracts";

import { relationshipLabel } from "../../graph/model";
import type { WirePickerAt } from "./popover";

/**
 * The chooser that opens when one click lands on several overlapping connections.
 *
 * Its first connection takes focus when it opens. Escape and the close button hand focus back to the
 * connection it opened from; a pointer press outside it dismisses it.
 */
export function WirePicker({
  at,
  nodes,
  edges,
  onPick,
  onClose,
  onDismiss,
}: {
  readonly at: WirePickerAt;
  readonly nodes: readonly Node[];
  readonly edges: readonly Edge[];
  /** Inspects the chosen connection and closes the chooser. */
  readonly onPick: (id: string) => void;
  /** Closes the chooser and focuses the connection `id`. */
  readonly onClose: (id: string) => void;
  /** Closes the chooser without moving focus. Stable, so the outside-press listener is not re-added. */
  readonly onDismiss: () => void;
}) {
  const pickerRef = useRef<HTMLDivElement>(null);
  useEffect(() => { pickerRef.current?.querySelector<HTMLButtonElement>(".wire-picker__list button")?.focus(); }, [at]);
  useEffect(() => {
    const dismiss = (event: PointerEvent) => {
      if (event.target instanceof Element && !pickerRef.current?.contains(event.target)) onDismiss();
    };
    document.addEventListener("pointerdown", dismiss);
    return () => document.removeEventListener("pointerdown", dismiss);
  }, [at, onDismiss]);
  return (
    <div ref={pickerRef} className="wire-picker nodrag nopan" role="dialog" aria-label="Choose connection"
      style={{ left: at.x, top: at.y }} onKeyDown={(event) => {
        if (event.key === "Escape") { event.preventDefault(); event.stopPropagation(); onClose(at.restoreId); }
      }}>
      <div className="wire-picker__head"><span>Choose connection</span><button type="button" aria-label="Close connection chooser" onClick={() => onClose(at.restoreId)}>×</button></div>
      <div className="wire-picker__list">{at.ids.map(id => {
        const edge = edges.find(candidate => candidate.id === id);
        if (edge === undefined) return null;
        const source = nodes.find(node => node.id === edge.source)?.label ?? edge.source;
        const target = nodes.find(node => node.id === edge.target)?.label ?? edge.target;
        return <button key={id} type="button" onClick={() => onPick(id)}>
          <span>{source} → {target}</span><small>{relationshipLabel(edge.relationship)}</small>
        </button>;
      })}</div>
    </div>
  );
}

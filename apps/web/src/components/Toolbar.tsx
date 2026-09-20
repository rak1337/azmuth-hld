/**
 * Toolbar for the workbench.
 *
 * Every control here is a real button or a labelled select, so the whole toolbar is keyboard
 * reachable. Save and Load are local-only: the JSON Schema check happens in this browser, and the
 * note below says so in text instead of implying an API import route that does not exist yet.
 */

import { useState } from "react";

import type { NodeKind } from "@azmuth-hld/contracts";
import { Button } from "@azmuth-hld/ui";

import { NODE_KINDS, kindLabel } from "../graph/model";

/** Props for the toolbar region. */
export interface ToolbarProps {
  readonly canUndo: boolean;
  readonly canRedo: boolean;
  readonly onAddNode: (kind: NodeKind) => void;
  readonly onUndo: () => void;
  readonly onRedo: () => void;
  readonly onSave: () => void;
  readonly onLoad: () => void;
}

/** The toolbar region. */
export function Toolbar({
  canUndo,
  canRedo,
  onAddNode,
  onUndo,
  onRedo,
  onSave,
  onLoad,
}: ToolbarProps) {
  const [kind, setKind] = useState<NodeKind>("service");

  return (
    <section className="toolbar" aria-label="Graph toolbar">
      <div className="toolbar-group">
        <label htmlFor="add-node-kind">New node kind</label>
        <select
          id="add-node-kind"
          value={kind}
          onChange={(event) => {
            const next = NODE_KINDS.find((candidate) => candidate === event.target.value);
            if (next !== undefined) {
              setKind(next);
            }
          }}
        >
          {NODE_KINDS.map((candidate) => (
            <option key={candidate} value={candidate}>
              {kindLabel(candidate)}
            </option>
          ))}
        </select>
        <Button onClick={() => onAddNode(kind)}>Add node</Button>
      </div>

      <div className="toolbar-group">
        <Button onClick={onUndo} disabled={!canUndo}>
          Undo
        </Button>
        <Button onClick={onRedo} disabled={!canRedo}>
          Redo
        </Button>
        <Button onClick={onSave}>Save</Button>
        <Button onClick={onLoad}>Load</Button>
      </div>

      <p className="toolbar-note">
        Save checks the document against the committed System Graph JSON Schema in this browser and
        then writes it to local storage. That check is local convenience only: Rust remains the
        authoritative validator, and there is no HTTP route that imports a graph into the API yet.
      </p>
    </section>
  );
}

import { useEffect, useMemo, useRef } from "react";
import type { Edge, Node } from "@azmuth-hld/contracts";
import { relationshipLabel } from "../graph/model";
import type { DeclaredPath } from "../graph/declaredPath";

interface ConnectionExplorerProps {
  readonly nodes: readonly Node[];
  readonly edges: readonly Edge[];
  readonly startId: string;
  readonly endId: string;
  readonly path: DeclaredPath | null;
  readonly onStart: (id: string) => void;
  readonly onEnd: (id: string) => void;
  readonly onPick: (id: string) => void;
  readonly onClose: () => void;
}

/** A document reader. It never infers the path taken by a simulated request. */
export function ConnectionExplorer({ nodes, edges, startId, endId, path, onStart, onEnd, onPick, onClose }: ConnectionExplorerProps) {
  const startRef = useRef<HTMLSelectElement>(null);
  useEffect(() => { startRef.current?.focus(); }, []);
  const labels = useMemo(() => new Map(nodes.map((node) => [node.id, node.label])), [nodes]);
  const outgoing = edges.filter((edge) => edge.source === startId && labels.has(edge.target));

  return (
    <section className="connection-explorer" aria-label="Declared connections" data-testid="connection-explorer" onKeyDown={(event) => {
      if (event.key === "Escape") { event.stopPropagation(); onClose(); }
    }}>
      <div className="connection-explorer__head">
        <div>
          <h2>Explore connections</h2>
          <p>Follow relationships in this document.</p>
        </div>
        <button type="button" className="connection-explorer__close" onClick={onClose} aria-label="Close connection explorer">Close</button>
      </div>
      <div className="connection-explorer__choices">
        <div><label htmlFor="connection-from">From</label>
          <select id="connection-from" ref={startRef} value={startId} onChange={(event) => onStart(event.target.value)}>
            {nodes.map((node) => <option key={node.id} value={node.id}>{node.label}</option>)}
          </select>
        </div>
        <div><label htmlFor="connection-to">To</label>
          <select id="connection-to" value={endId} onChange={(event) => onEnd(event.target.value)}>
            <option value="">Choose a component</option>
            {nodes.map((node) => <option key={node.id} value={node.id}>{node.label}</option>)}
          </select>
        </div>
      </div>
      <div className="connection-explorer__body">
        <section aria-label="Outgoing connections">
          <h3>From here</h3>
          {outgoing.length === 0 ? <p>No outgoing relationships are declared.</p> : (
            <ul className="connection-explorer__branches">
              {outgoing.map((edge) => <li key={edge.id}>
                <button type="button" onClick={() => onEnd(edge.target)}>
                  <span>{labels.get(edge.target)}</span>
                  <small>{relationshipLabel(edge.relationship)}</small>
                </button>
              </li>)}
            </ul>
          )}
        </section>
        <section aria-label="Connection chain">
          <h3>Connection chain</h3>
          {endId === "" ? <p>Choose a destination to reveal a chain.</p> : path === null ? (
            <p>No directed chain is declared between these components.</p>
          ) : (
            <ol className="connection-explorer__chain">
              {path.nodeIds.map((id, index) => <li key={`${id}-${String(index)}`}>
                {index === 0 ? null : <small>{relationshipLabel(path.edges[index - 1]!.relationship)}</small>}
                <button type="button" onClick={() => onPick(id)}>{labels.get(id)}</button>
              </li>)}
            </ol>
          )}
        </section>
      </div>
      <p className="connection-explorer__boundary">This is a declared connection chain. Run Trace to see where a simulated request actually went.</p>
    </section>
  );
}

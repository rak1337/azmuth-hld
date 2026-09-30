import { useEffect, useMemo, useRef, useState } from "react";
import type { Edge, Node } from "@azmuth-hld/contracts";
import { relationshipLabel } from "../graph/model";
import type { DeclaredPath } from "../graph/declaredPath";
import { declaredLevels, type ReachableComponent } from "../graph/declaredPath";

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

function ReachableRows({ entries, labels, onEnd }: {
  readonly entries: readonly ReachableComponent[];
  readonly labels: ReadonlyMap<string, string>;
  readonly onEnd: (id: string) => void;
}) {
  const [limit, setLimit] = useState(24);
  return <>
    <ul className="connection-explorer__branches">
      {entries.slice(0, limit).map((item) => <li key={item.nodeId}>
        <button type="button" onClick={() => onEnd(item.nodeId)}>
          <span>{labels.get(item.nodeId)}</span>
          <small>via {labels.get(item.parentId)} ({relationshipLabel(item.edge.relationship)})</small>
        </button>
      </li>)}
    </ul>
    {limit < entries.length ? <button type="button" className="connection-explorer__more" onClick={() => setLimit((shown) => shown + 24)}>
      Show more ({String(entries.length - limit)} remaining)
    </button> : null}
  </>;
}

function ReachableLevel({ entries, depth, labels, onEnd }: {
  readonly entries: readonly ReachableComponent[];
  readonly depth: number;
  readonly labels: ReadonlyMap<string, string>;
  readonly onEnd: (id: string) => void;
}) {
  const [open, setOpen] = useState(false);
  return <details className="connection-explorer__level" onToggle={(event) => setOpen(event.currentTarget.open)}>
    <summary onKeyDown={(event) => {
      if (event.key === "Enter" || event.key === " ") {
        event.preventDefault();
        event.stopPropagation();
        const details = event.currentTarget.parentElement;
        if (details instanceof HTMLDetailsElement) details.open = !details.open;
      }
    }}>{String(depth)} hops <span>{String(entries.length)} components</span></summary>
    {open ? <ReachableRows entries={entries} labels={labels} onEnd={onEnd} /> : null}
  </details>;
}

/** A document reader. It never infers the path taken by a simulated request. */
export function ConnectionExplorer({ nodes, edges, startId, endId, path, onStart, onEnd, onPick, onClose }: ConnectionExplorerProps) {
  const startRef = useRef<HTMLSelectElement>(null);
  const bodyRef = useRef<HTMLDivElement>(null);
  useEffect(() => { startRef.current?.focus(); }, []);
  const labels = useMemo(() => new Map(nodes.map((node) => [node.id, node.label])), [nodes]);
  const levels = useMemo(() => declaredLevels(nodes, edges, startId), [nodes, edges, startId]);
  const chooseEnd = (id: string) => {
    onEnd(id);
    bodyRef.current?.scrollTo({ top: 0 });
  };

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
          <select id="connection-to" value={endId} onChange={(event) => chooseEnd(event.target.value)}>
            <option value="">Choose a component</option>
            {nodes.map((node) => <option key={node.id} value={node.id}>{node.label}</option>)}
          </select>
        </div>
      </div>
      <div ref={bodyRef} className="connection-explorer__body">
        <section aria-label="Connection chain">
          <h3>One shortest chain</h3>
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
        <section aria-label="Declared reachability">
          <h3>Reachable from here</h3>
          <p>Each component appears once by one shortest declared chain. Ties follow document order.</p>
          {levels.length === 0 ? <p>No outgoing relationships are declared.</p> : (
            <div className="connection-explorer__levels">
              <div className="connection-explorer__level-first">
                <h4>1 hop <span>{String(levels[0]?.length ?? 0)} components</span></h4>
                <ReachableRows key={startId} entries={levels[0] ?? []} labels={labels} onEnd={chooseEnd} />
              </div>
              {levels.slice(1).map((level, index) => <ReachableLevel key={`${startId}-${String(index + 2)}`} entries={level} depth={index + 2} labels={labels} onEnd={chooseEnd} />)}
            </div>
          )}
        </section>
      </div>
      <p className="connection-explorer__boundary">This is a declared connection chain. Run Trace to see where a simulated request actually went.</p>
    </section>
  );
}

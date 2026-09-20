/**
 * The accessible path to the graph.
 *
 * The canvas is a pointer convenience, so everything it can do is reachable here: select a node or a
 * relationship, and read the whole document as a list. Selection here drives the same reducer action the
 * canvas uses.
 *
 * UI-003 adds the run's live queue depth per component, as a number, so the animated surface is never the
 * only place a figure exists.
 */

import type { Edge, Node, NodeId } from "@azmuth-hld/contracts";
import { Icon } from "@azmuth-hld/ui";

import { NODE_KIND_ICONS } from "../graph/families";
import {
  configurationBadge,
  NODE_KIND_LABELS,
  relationshipLabel,
  type Selection,
} from "../graph/model";

/** Props for the system tree. */
export interface SystemTreeProps {
  readonly nodes: readonly Node[];
  readonly edges: readonly Edge[];
  readonly selection: Selection | null;
  readonly onSelect: (selection: Selection | null) => void;
  readonly containerRef?: React.RefObject<HTMLUListElement | null>;
  /** Queue depth at the playback position per component, or `null` before a run. */
  readonly liveQueues?: Readonly<Record<NodeId, number>> | null;
}

/** The document as two focusable lists: components, then relationships. */
export function SystemTree({ nodes, edges, selection, onSelect, containerRef, liveQueues = null }: SystemTreeProps) {
  const labelOf = (id: NodeId): string => nodes.find((node) => node.id === id)?.label ?? id;

  return (
    <div className="tree">
      <p className="tree__group-label" id="tree-nodes-label">
        {`Components · ${String(nodes.length)}`}
      </p>
      <ul className="tree__list" aria-labelledby="tree-nodes-label" ref={containerRef}>
        {nodes.map((node) => {
          const badge = configurationBadge(node);
          const isSelected = selection?.kind === "node" && selection.id === node.id;
          return (
            <li key={node.id}>
              <button
                type="button"
                className="tree__row"
                aria-current={isSelected ? "true" : undefined}
                onClick={() => onSelect({ kind: "node", id: node.id })}
              >
                <Icon name={NODE_KIND_ICONS[node.kind]} size={14} />
                <span className="tree__label">{node.label}</span>
                <span className="tree__meta">
                  {badge === null ? NODE_KIND_LABELS[node.kind] : `${NODE_KIND_LABELS[node.kind]} · ${badge}`}
                </span>
                {liveQueues === null || liveQueues[node.id] === undefined ? null : (
                  <span className="tree__live ui-tabular" data-testid={`tree-queue-${node.id}`}>
                    {`queue ${String(liveQueues[node.id])}`}
                  </span>
                )}
              </button>
            </li>
          );
        })}
      </ul>

      <p className="tree__group-label" id="tree-edges-label">
        {`Relationships · ${String(edges.length)}`}
      </p>
      <ul className="tree__list" aria-labelledby="tree-edges-label">
        {edges.map((edge) => {
          const isSelected = selection?.kind === "edge" && selection.id === edge.id;
          return (
            <li key={edge.id}>
              <button
                type="button"
                className="tree__row"
                aria-current={isSelected ? "true" : undefined}
                onClick={() => onSelect({ kind: "edge", id: edge.id })}
              >
                <Icon name="link" size={14} />
                <span className="tree__label">
                  {labelOf(edge.source)}
                  <span className="tree__relationship">{` ${relationshipLabel(edge.relationship)} `}</span>
                  {labelOf(edge.target)}
                </span>
              </button>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

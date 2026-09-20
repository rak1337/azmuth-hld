/**
 * Semantic system tree: the accessible path to the graph.
 *
 * It lists the same nodes as the canvas, reports containment with `aria-level`, and is operable from
 * the keyboard alone: Up/Down move focus, Home/End jump to the ends, Enter or Space selects. Focus and
 * selection are separate: arrowing through the tree does not change what the inspector shows until
 * the user selects.
 *
 * Selection is exposed as `aria-selected` and, for sighted users, also as a visible marker glyph, so
 * it is never conveyed by colour alone.
 */

import { useCallback, useEffect, useRef, useState, type KeyboardEvent, type RefObject } from "react";

import type { Node, NodeId } from "@azmuth-hld/contracts";

import { NODE_KIND_LABELS } from "../graph/model";

interface TreeRow {
  readonly node: Node;
  readonly level: number;
}

/**
 * Orders nodes for display: roots first, then each node's children.
 *
 * A node whose `parent_id` is unknown, absent or part of a containment cycle is treated as a root so
 * a malformed document still renders instead of disappearing.
 */
function buildRows(nodes: readonly Node[]): readonly TreeRow[] {
  const known = new Set(nodes.map((node) => node.id));
  const childrenOf = new Map<string | null, Node[]>();
  for (const node of nodes) {
    const parent =
      node.parent_id !== undefined && node.parent_id !== null && known.has(node.parent_id)
        ? node.parent_id
        : null;
    const bucket = childrenOf.get(parent);
    if (bucket === undefined) {
      childrenOf.set(parent, [node]);
    } else {
      bucket.push(node);
    }
  }

  const rows: TreeRow[] = [];
  const seen = new Set<string>();
  const visit = (parent: string | null, level: number): void => {
    for (const child of childrenOf.get(parent) ?? []) {
      if (seen.has(child.id)) {
        continue;
      }
      seen.add(child.id);
      rows.push({ node: child, level });
      visit(child.id, level + 1);
    }
  };
  visit(null, 1);

  for (const node of nodes) {
    if (!seen.has(node.id)) {
      seen.add(node.id);
      rows.push({ node, level: 1 });
    }
  }

  return rows;
}

/** Props for the system tree. */
export interface SystemTreeProps {
  readonly nodes: readonly Node[];
  readonly selectedNodeId: NodeId | null;
  readonly onSelect: (id: NodeId) => void;
  /** Attached to the `role="tree"` element so a caller can restore focus after a deletion. */
  readonly containerRef?: RefObject<HTMLUListElement | null>;
}

/** The accessible tree region. */
export function SystemTree({ nodes, selectedNodeId, onSelect, containerRef }: SystemTreeProps) {
  const rows = buildRows(nodes);
  const firstId = rows[0]?.node.id ?? null;
  const [focusedId, setFocusedId] = useState<NodeId | null>(selectedNodeId ?? firstId);
  const itemRefs = useRef(new Map<NodeId, HTMLLIElement>());

  // Keep the roving tabindex near the selection without stealing DOM focus.
  useEffect(() => {
    if (selectedNodeId !== null) {
      setFocusedId(selectedNodeId);
    }
  }, [selectedNodeId]);

  // A deleted node must not stay as the roving tabindex target.
  useEffect(() => {
    if (focusedId !== null && !nodes.some((node) => node.id === focusedId)) {
      setFocusedId(firstId);
    }
  }, [nodes, focusedId, firstId]);

  const focusRow = useCallback((id: NodeId): void => {
    setFocusedId(id);
    itemRefs.current.get(id)?.focus();
  }, []);

  const handleKeyDown = (event: KeyboardEvent<HTMLUListElement>): void => {
    if (rows.length === 0) {
      return;
    }
    const currentIndex = focusedId === null ? -1 : rows.findIndex((row) => row.node.id === focusedId);

    if (event.key === "ArrowDown") {
      event.preventDefault();
      const next = rows[Math.min(rows.length - 1, currentIndex + 1)];
      if (next !== undefined) {
        focusRow(next.node.id);
      }
      return;
    }
    if (event.key === "ArrowUp") {
      event.preventDefault();
      const next = rows[Math.max(0, currentIndex - 1)];
      if (next !== undefined) {
        focusRow(next.node.id);
      }
      return;
    }
    if (event.key === "Home") {
      event.preventDefault();
      const next = rows[0];
      if (next !== undefined) {
        focusRow(next.node.id);
      }
      return;
    }
    if (event.key === "End") {
      event.preventDefault();
      const next = rows[rows.length - 1];
      if (next !== undefined) {
        focusRow(next.node.id);
      }
      return;
    }
    if (event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      if (focusedId !== null) {
        onSelect(focusedId);
      }
    }
  };

  const tabbableId = focusedId ?? firstId;

  // The `role="tree"` element is always rendered, even when it has no items: it is the stable focus
  // target that focus returns to after a deletion, and an empty tree is valid ARIA.
  return (
    <div className="tree-region">
      {rows.length === 0 ? (
        <p className="empty-state">
          Empty. No nodes in the graph yet. Use “Add node” in the toolbar to create one.
        </p>
      ) : null}
      <ul
        className="system-tree"
        role="tree"
        aria-label="System tree"
        tabIndex={-1}
        ref={containerRef}
        onKeyDown={handleKeyDown}
      >
        {rows.map((row) => {
          const selected = row.node.id === selectedNodeId;
          return (
            <li
              key={row.node.id}
              role="treeitem"
              aria-level={row.level}
              aria-selected={selected}
              tabIndex={row.node.id === tabbableId ? 0 : -1}
              className={selected ? "tree-item tree-item-selected" : "tree-item"}
              ref={(element) => {
                if (element === null) {
                  itemRefs.current.delete(row.node.id);
                } else {
                  itemRefs.current.set(row.node.id, element);
                }
              }}
              onFocus={() => setFocusedId(row.node.id)}
              onClick={() => onSelect(row.node.id)}
            >
              <span className="tree-marker" aria-hidden="true">
                {selected ? "▶" : "·"}
              </span>
              <span className="tree-label">{row.node.label}</span>
              <span className="tree-kind">{NODE_KIND_LABELS[row.node.kind]}</span>
              {selected ? <span className="tree-selected-text">selected</span> : null}
            </li>
          );
        })}
      </ul>
    </div>
  );
}

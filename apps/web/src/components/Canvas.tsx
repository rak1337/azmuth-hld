/**
 * React Flow canvas for the UI-001 spike.
 *
 * The canvas is a pointer-oriented editing surface: nodes are dragged here and clicking one selects
 * it. It is deliberately not the accessible path to the graph — `SystemTree` is — so every action
 * available here is also reachable from the tree and the inspector.
 *
 * Dragging only changes the view position held in editor state; it never changes the contract
 * document. React Flow keeps the in-progress drag in its own store and reports the final position on
 * drag stop, so one drag produces exactly one undoable mutation.
 */

import {
  Background,
  Controls,
  Handle,
  Position,
  ReactFlow,
  type Edge as FlowEdge,
  type Node as FlowNode,
  type NodeProps,
} from "@xyflow/react";
import "@xyflow/react/dist/style.css";

import type { Edge, Node, NodeId, NodeKind } from "@azmuth-hld/contracts";

import { NODE_KIND_LABELS, positionForIndex, type Point } from "../graph/model";

interface CanvasNodeData extends Record<string, unknown> {
  readonly label: string;
  readonly kind: NodeKind;
}

type CanvasFlowNode = FlowNode<CanvasNodeData, "workbench">;

function WorkbenchNodeView({ data, selected }: NodeProps<CanvasFlowNode>) {
  return (
    <div className={selected ? "graph-node graph-node-selected" : "graph-node"}>
      <Handle type="target" position={Position.Top} />
      <span className="graph-node-label">{data.label}</span>
      <span className="graph-node-kind">{NODE_KIND_LABELS[data.kind]}</span>
      <Handle type="source" position={Position.Bottom} />
    </div>
  );
}

/** Defined once: a new object every render makes React Flow remount every node. */
const nodeTypes = { workbench: WorkbenchNodeView };

/** Props for the canvas region. */
export interface CanvasProps {
  /** Contract nodes. Positions come from `layout`, never from the document. */
  readonly nodes: readonly Node[];
  readonly edges: readonly Edge[];
  readonly layout: Readonly<Record<NodeId, Point>>;
  readonly selectedNodeId: NodeId | null;
  readonly onSelectNode: (id: NodeId | null) => void;
  /** Called once per completed drag with the final view position. */
  readonly onMoveNode: (id: NodeId, position: Point) => void;
}

/** The canvas region. Renders an explicit empty state when there is nothing to draw. */
export function Canvas({
  nodes,
  edges,
  layout,
  selectedNodeId,
  onSelectNode,
  onMoveNode,
}: CanvasProps) {
  if (nodes.length === 0) {
    return (
      <p className="empty-state">
        Empty. No nodes to draw. Use “Add node” in the toolbar; the new node appears here and in the
        system tree.
      </p>
    );
  }

  const flowNodes: CanvasFlowNode[] = nodes.map((node, index) => ({
    id: node.id,
    type: "workbench",
    position: layout[node.id] ?? positionForIndex(index),
    data: { label: node.label, kind: node.kind },
    selected: node.id === selectedNodeId,
    ariaLabel: `${node.label}, kind ${NODE_KIND_LABELS[node.kind]}`,
  }));

  const flowEdges: FlowEdge[] = edges.map((edge) => ({
    id: edge.id,
    source: edge.source,
    target: edge.target,
    label: edge.relationship,
  }));

  return (
    <div className="canvas-flow" data-testid="graph-canvas">
      <ReactFlow
        nodes={flowNodes}
        edges={flowEdges}
        nodeTypes={nodeTypes}
        onNodeClick={(_event, node) => onSelectNode(node.id)}
        onPaneClick={() => onSelectNode(null)}
        onNodeDragStop={(_event, node) =>
          onMoveNode(node.id, { x: node.position.x, y: node.position.y })
        }
        nodesConnectable={false}
        fitView
      >
        <Background />
        <Controls showInteractive={false} />
      </ReactFlow>
    </div>
  );
}

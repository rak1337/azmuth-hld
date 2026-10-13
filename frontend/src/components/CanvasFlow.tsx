import { useCallback, useLayoutEffect, useState } from "react";
import { applyNodeChanges, ReactFlow, type Edge, type NodeChange, type ReactFlowProps } from "@xyflow/react";
import type { CanvasFlowNode } from "./GraphNode";

/** Keep pointer-rate geometry updates out of the editor, simulation and undo history. */
export function CanvasFlow({ nodes = [], onNodesChange, ...props }: ReactFlowProps<CanvasFlowNode, Edge>) {
  const [liveNodes, setLiveNodes] = useState(nodes);
  useLayoutEffect(() => {
    setLiveNodes(before => {
      const current = new Map(before.map(node => [node.id, node]));
      return nodes.map(node => {
        const live = current.get(node.id);
        // Selection/configuration can change during a gesture. Keep the pointer's position.
        return live?.dragging ? { ...node, position: live.position, dragging: true } : node;
      });
    });
  }, [nodes]);
  const changeNodes = useCallback((changes: NodeChange<CanvasFlowNode>[]) => {
    setLiveNodes(before => applyNodeChanges(changes, before));
    onNodesChange?.(changes);
  }, [onNodesChange]);
  return <ReactFlow {...props} nodes={liveNodes} onNodesChange={changeNodes} />;
}

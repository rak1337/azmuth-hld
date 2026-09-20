/**
 * The canvas.
 *
 * It mounts at zero nodes. That is the whole point of this rebuild: the previous surface replaced the
 * canvas with a paragraph when the document was empty, so the primary surface of a visualizing tool did
 * not exist on first load. Here the flow surface is always present and the empty state is an overlay
 * inside it.
 *
 * The canvas is a pointer convenience, not the only path: every action here is also reachable from the
 * system tree and the inspector.
 *
 * UI-003 adds two things to it and neither is a second source of truth: the node cards' live state area
 * is filled from the frame's own trace-derived fields, and the traffic overlay is a single drawing
 * surface mounted inside React Flow so it shares the viewport rather than guessing at it.
 */

import {
  Controls,
  ReactFlow,
  type Connection,
  type Edge as FlowEdge,
  type ReactFlowInstance,
} from "@xyflow/react";
import "@xyflow/react/dist/style.css";
import { useEffect, useRef, type MutableRefObject } from "react";

import type { Edge, Node, NodeId } from "@azmuth-hld/contracts";
import { Button, EmptyState } from "@azmuth-hld/ui";

import { configurationBadge, relationshipLabel, type Point, type Selection } from "../graph/model";
import { NODE_HEIGHT, NODE_WIDTH } from "../graph/layout";
import type { FrameStation, SimulationFrame } from "../sim/frame";
import { TrafficCanvas } from "../sim/TrafficCanvas";
import { GraphEdge } from "./GraphEdge";
import { GraphNode, type CanvasFlowNode, type GraphNodeData, type NodeStateSummary } from "./GraphNode";

/** Defined once: a new object every render would remount every node. */
const nodeTypes = { workbench: GraphNode };
const edgeTypes = { workbench: GraphEdge };

/** The live simulation state the canvas overlays, or `null` before a run. */
export interface CanvasTraffic {
  readonly frame: SimulationFrame;
  /** Station whose inside is open, so the overlay can dim everything else. */
  readonly selectedStationId: string | null;
  readonly reducedMotion: boolean;
}

/** Props for the canvas region. */
export interface CanvasProps {
  readonly nodes: readonly Node[];
  readonly edges: readonly Edge[];
  readonly layout: Readonly<Record<NodeId, Point>>;
  readonly selection: Selection | null;
  readonly onSelect: (selection: Selection | null) => void;
  readonly onMoveNode: (id: NodeId, position: Point) => void;
  /** Called with the chosen relationship, or with `null` when the pair permits none. */
  readonly onConnect: (source: NodeId, target: NodeId) => void;
  readonly onAddNode: () => void;
  readonly onLoadExample: () => void;
  /** Filled in on init so the palette can place a node where the user is actually looking. */
  readonly viewportCentreRef: MutableRefObject<(() => Point) | null>;
  /** Filled in on init so layout actions can re-fit the view. */
  readonly fitViewRef: MutableRefObject<(() => void) | null>;
  /** The run's traffic, or `null` when no run is loaded. */
  readonly traffic?: CanvasTraffic | null;
  /** Station the engine reports as the bottleneck, marked on its card. */
  readonly bottleneckStationId?: string | null;
}

/**
 * The band a station's live state falls into.
 *
 * It comes from the same frame-derived figures the card prints beside it, so the colour and the number
 * cannot disagree. The station's aggregate utilisation band is a different quantity and appears in the
 * drill-down, named as utilisation.
 */
function liveBand(station: FrameStation): NodeStateSummary["band"] {
  if (station.servers === 0) {
    return "idle";
  }
  if (station.busyServers >= station.servers) {
    return "saturated";
  }
  if (station.busyServers > 0 || station.queueDepth > 0) {
    return "busy";
  }
  return "idle";
}

/** The canvas region. */
export function Canvas({
  nodes,
  edges,
  layout,
  selection,
  onSelect,
  onMoveNode,
  onConnect,
  onAddNode,
  onLoadExample,
  viewportCentreRef,
  fitViewRef,
  traffic = null,
  bottleneckStationId = null,
}: CanvasProps) {
  const hostRef = useRef<HTMLDivElement | null>(null);
  const instanceRef = useRef<ReactFlowInstance<CanvasFlowNode, FlowEdge> | null>(null);

  useEffect(() => {
    // Both refs are cleared on unmount so a stale instance can never be called after teardown.
    return () => {
      viewportCentreRef.current = null;
      fitViewRef.current = null;
    };
  }, [viewportCentreRef, fitViewRef]);

  const flowNodes: CanvasFlowNode[] = nodes.map((node, index) => {
    const station = traffic?.frame.stations.find((candidate) => candidate.id === node.id) ?? null;
    const data: GraphNodeData = {
      label: node.label,
      kind: node.kind,
      badge: configurationBadge(node),
      bottleneck: bottleneckStationId === node.id,
      ...(station === null
        ? {}
        : {
            state: {
              queueDepth: station.queueDepth,
              busyServers: station.busyServers,
              servers: station.servers,
              band: liveBand(station),
              // Whether the frame-derived gauge is a lower bound, which it is on a truncated trace.
              lowerBound: station.lowerBound,
            } satisfies NodeStateSummary,
          }),
    };
    return {
      id: node.id,
      type: "workbench",
      position: layout[node.id] ?? { x: index * 40, y: index * 40 },
      data,
      selected: selection?.kind === "node" && selection.id === node.id,
    };
  });

  const flowEdges: FlowEdge[] = edges.map((edge) => ({
    id: edge.id,
    source: edge.source,
    target: edge.target,
    type: "workbench",
    label: relationshipLabel(edge.relationship),
    selected: selection?.kind === "edge" && selection.id === edge.id,
    ariaLabel: `${relationshipLabel(edge.relationship)} relationship`,
  }));

  return (
    <div className="canvas-host" data-testid="canvas-host" ref={hostRef}>
      {/* The arrow head is drawn once and inherits the path colour, so no colour literal is needed. */}
      <svg className="canvas-host__defs" aria-hidden="true" focusable="false">
        <defs>
          <marker
            id="azmuth-hld-arrow"
            viewBox="0 0 10 10"
            refX="9"
            refY="5"
            markerWidth="6"
            markerHeight="6"
            orient="auto-start-reverse"
          >
            <path d="M 0 1 L 9 5 L 0 9 z" fill="context-stroke" />
          </marker>
        </defs>
      </svg>

      <ReactFlow
        nodes={flowNodes}
        edges={flowEdges}
        nodeTypes={nodeTypes}
        edgeTypes={edgeTypes}
        minZoom={0.15}
        maxZoom={2.5}
        fitView
        fitViewOptions={{ padding: 0.25, maxZoom: 1 }}
        nodesConnectable
        deleteKeyCode={null}
        onInit={(instance) => {
          instanceRef.current = instance;
          viewportCentreRef.current = () => {
            const rect = hostRef.current?.getBoundingClientRect();
            if (rect === undefined) {
              return { x: 0, y: 0 };
            }
            const centre = instance.screenToFlowPosition({
              x: rect.x + rect.width / 2,
              y: rect.y + rect.height / 2,
            });
            return {
              x: Math.round(centre.x - NODE_WIDTH / 2),
              y: Math.round(centre.y - NODE_HEIGHT / 2),
            };
          };
          fitViewRef.current = () => {
            void instance.fitView({ padding: 0.25, maxZoom: 1 });
          };
        }}
        onNodeClick={(_event, node) => onSelect({ kind: "node", id: node.id })}
        onEdgeClick={(_event, edge) => onSelect({ kind: "edge", id: edge.id })}
        onPaneClick={() => onSelect(null)}
        onNodeDragStop={(_event, node) => onMoveNode(node.id, { x: node.position.x, y: node.position.y })}
        onConnect={(connection: Connection) => {
          if (connection.source !== null && connection.target !== null) {
            onConnect(connection.source, connection.target);
          }
        }}
      >
        <Controls showInteractive={false} position="bottom-left" />
        {traffic === null ? null : (
          <TrafficCanvas
            frame={traffic.frame}
            layout={layout}
            hostRef={hostRef}
            reducedMotion={traffic.reducedMotion}
            selectedStationId={traffic.selectedStationId}
          />
        )}
      </ReactFlow>

      {nodes.length === 0 ? (
        <div className="canvas-host__empty">
          <div className="canvas-host__empty-card">
            <EmptyState
              icon="grid"
              title="Start a system"
              body="Add your first component, or open the worked example."
              actions={
                <>
                  <Button variant="primary" icon="plus" onClick={onAddNode}>
                    Add first node
                  </Button>
                  <Button icon="folder" onClick={onLoadExample}>
                    Load example
                  </Button>
                </>
              }
            />
          </div>
        </div>
      ) : null}
    </div>
  );
}

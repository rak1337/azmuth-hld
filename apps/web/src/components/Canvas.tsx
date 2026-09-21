/**
 * The canvas.
 *
 * It mounts at zero nodes. That is the whole point of this rebuild: the previous surface replaced the
 * canvas with a paragraph when the document was empty, so the primary surface of a visualizing tool did
 * not exist on first load. Here the flow surface is always present and the empty state is an overlay
 * inside it.
 *
 * UI-005 makes the canvas a stage for a request rather than a picture of a topology:
 *
 * - Selecting a request fades every card and every edge that is not on its path to 4%, and the overlay
 *   rings the request it is following.
 * - A click on the pane hit-tests the positions the overlay drew and selects the nearest request, so
 *   "one click on a moving dot" works without the canvas taking a pointer event away from the graph.
 * - At a follow speed the camera is moved to the station the playhead is dwelling at, on the hop
 *   boundary — a React state change per hop, never per frame.
 * - The map, the grid, multi-selection and the context menus are here because a drawing surface without
 *   them reads as unfinished; every one of them is view state and none reaches the document.
 *
 * `Canvas` is a pointer convenience, not the only path: every action here is also a command in the
 * command palette.
 */

import {
  Controls,
  MiniMap,
  ReactFlow,
  useReactFlow,
  useViewport,
  type Connection,
  type Edge as FlowEdge,
  type Node as FlowNode,
  type ReactFlowInstance,
  type Viewport,
} from "@xyflow/react";
import "@xyflow/react/dist/style.css";
import { useEffect, useMemo, useRef, useState, type MutableRefObject, type ReactNode } from "react";

import type { Edge, Node, NodeId, NodeKind } from "@azmuth-hld/contracts";
import { Button, EmptyState, Icon } from "@azmuth-hld/ui";

import type { Graph } from "@azmuth-hld/contracts";

import { kindColorVar } from "../graph/families";
import { configurationBadge, relationshipLabel, type Point, type Selection } from "../graph/model";
import { useNodeSpotlight } from "../presentation/useNodeSpotlight";
import { NODE_HEIGHT, NODE_WIDTH, orthogonalPoints, routeEdges, tieredLayout } from "../graph/layout";
import type { GraphEdgeRoute } from "./GraphEdge";
import type { SimulationFrame } from "../sim/frame";
import { particleAtPoint, TrafficCanvas } from "../sim/TrafficCanvas";
import { GraphEdge } from "./GraphEdge";
import { GraphNode, type CanvasFlowNode } from "./GraphNode";
import { TemplateList } from "./TemplatePicker";

/**
 * Where the presented component sits vertically in the canvas: the upper third.
 *
 * Measured rather than guessed. The presentation card is anchored to the bottom of the canvas and is about a
 * third of its height; at 0.34 a card of the example's size clears it at every step, and a graph taller than
 * the canvas still shows the component above the panel rather than under it.
 */
const PRESENTED_VIEWPORT_SHARE = 0.34;

/** Defined once: a new object every render would remount every node. */
const nodeTypes = { workbench: GraphNode };
const edgeTypes = { workbench: GraphEdge };

/** Grid a dragged card snaps to, in flow coordinates. */
export const SNAP_GRID: readonly [number, number] = [16, 16];

/** How near a click has to land to a drawn request to select it, in screen pixels. */
export const PICK_RADIUS_PX = 14;

/** The live simulation state the canvas overlays, or `null` before a run. */
export interface CanvasTraffic {
  readonly frame: SimulationFrame;
  /** Station whose inside is open, so the overlay can dim everything else. */
  readonly selectedStationId: string | null;
  readonly reducedMotion: boolean;
  /** Whether waiting is drawn as chip stacks. */
  readonly pressure: boolean;
  /** The previous run's waiting count per station, or `null` when there is no baseline. */
  readonly ghost: ReadonlyMap<string, number> | null;
  /** Stations on the followed request's path, or `null` when nothing is followed. */
  readonly pathStationIds: ReadonlySet<string> | null;
  readonly followedRequest: number | null;
  /** Station the playhead is dwelling at while following, so the camera can move there. */
  readonly followStationId: string | null;
}

/** The alignment commands a multi-selection offers. */
export type AlignCommand = "left" | "right" | "top" | "bottom" | "distribute-x" | "distribute-y";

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
  /** Opens a reference architecture, after the authoritative validator accepted it. */
  readonly onOpenTemplate: (graph: Graph, label: string) => void;
  /** Opens the command palette, which is where components are chosen. */
  readonly onOpenPalette: () => void;
  /** Filled in on init so the palette can place a node where the user is actually looking. */
  readonly viewportCentreRef: MutableRefObject<(() => Point) | null>;
  /** Filled in on init so layout actions can re-fit the view. */
  readonly fitViewRef: MutableRefObject<(() => void) | null>;
  /** The run's traffic, or `null` when no run is loaded. */
  readonly traffic?: CanvasTraffic | null;
  /** Station the engine reports as the bottleneck, marked on its card. */
  readonly bottleneckStationId?: string | null;
  /**
   * Component being presented, or `null` when presentation mode is off.
   *
   * The spotlight is applied to the elements React Flow has already rendered rather than through the node
   * list, because a rebuilt node object is re-measured and a card that is being measured is not painted.
   * `presentation/useNodeSpotlight.ts` states the whole reason.
   */
  readonly presentedNodeId?: string | null;
  /** Named design checks per node, so a card can say what is wrong with it inline. */
  readonly lintByNode?: ReadonlyMap<string, readonly string[]>;
  /** Called when the reader picks a request by clicking near it, or `null` when the click missed. */
  readonly onPickRequest?: (request: number | null) => void;
  readonly onDeleteSelection?: () => void;
  readonly onTidy?: () => void;
  readonly onResetLayout?: () => void;
  readonly onAlign?: (command: AlignCommand, ids: readonly NodeId[]) => void;
  /** Filled in with a reader that returns the request nearest the pointer, for the `T` key. */
  readonly nearestRequestRef?: MutableRefObject<(() => number | null) | null>;
  /** The selection overlay, positioned against the selected card. */
  readonly selectionOverlay?: ReactNode;
}

/**
 * Moves the view to a station, once per change.
 *
 * The camera follows the *hop*, not the frame: this effect depends on the station the playhead is
 * dwelling at, so a React state change happens when the followed request moves on and never per frame.
 */
function CameraFollow({ stationId, layout }: { readonly stationId: string | null; readonly layout: Readonly<Record<NodeId, Point>> }) {
  const instance = useReactFlow();
  const lastRef = useRef<string | null>(null);
  useEffect(() => {
    if (stationId === null || lastRef.current === stationId) {
      return;
    }
    const at = layout[stationId];
    if (at === undefined) {
      return;
    }
    lastRef.current = stationId;
    void instance.setCenter(at.x + NODE_WIDTH / 2, at.y + NODE_HEIGHT / 2, { zoom: 1, duration: 220 });
  }, [instance, layout, stationId]);
  return null;
}

/** Places its children beside the selected card, in screen coordinates. */
function OverlayAnchor({
  layout,
  nodeId,
  children,
}: {
  readonly layout: Readonly<Record<NodeId, Point>>;
  readonly nodeId: NodeId | null;
  readonly children: ReactNode;
}) {
  const { x: panX, y: panY, zoom } = useViewport();
  if (nodeId === null) {
    return null;
  }
  const at = layout[nodeId];
  if (at === undefined) {
    return null;
  }
  // Beside the card, or on its other side when the card is near the right edge: an overlay that runs off
  // the canvas is a panel the reader cannot reach.
  const WIDTH = 336;
  const right = panX + (at.x + NODE_WIDTH + 16) * zoom;
  const left = right + WIDTH > window.innerWidth - 8 ? panX + at.x * zoom - WIDTH - 16 : right;
  const top = panY + at.y * zoom;
  return (
    <div
      className="selection-anchor"
      style={{ left: `${String(Math.max(8, left))}px`, top: `${String(Math.max(12, top))}px` }}
    >
      {children}
    </div>
  );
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
  onOpenTemplate,
  onOpenPalette,
  viewportCentreRef,
  fitViewRef,
  traffic = null,
  bottleneckStationId = null,
  presentedNodeId = null,
  lintByNode,
  onPickRequest,
  onDeleteSelection,
  onTidy,
  onResetLayout,
  onAlign,
  nearestRequestRef,
  selectionOverlay,
}: CanvasProps) {
  const hostRef = useRef<HTMLDivElement | null>(null);
  const instanceRef = useRef<ReactFlowInstance<CanvasFlowNode, FlowEdge> | null>(null);
  const selectedIdsRef = useRef<readonly NodeId[]>([]);
  const pointerRef = useRef<{ x: number; y: number } | null>(null);
  const [menu, setMenu] = useState<
    | { readonly kind: "pane"; readonly x: number; readonly y: number }
    | { readonly kind: "node"; readonly x: number; readonly y: number; readonly id: NodeId }
    | null
  >(null);

  useEffect(() => {
    // Both refs are cleared on unmount so a stale instance can never be called after teardown.
    return () => {
      viewportCentreRef.current = null;
      fitViewRef.current = null;
      if (nearestRequestRef !== undefined) {
        nearestRequestRef.current = null;
      }
    };
  }, [nearestRequestRef, viewportCentreRef, fitViewRef]);

  /**
   * The canvas nodes.
   *
   * **Identity matters here, expensively.** React Flow reuses a node's internal state — including the
   * measurements it took with a resize observer — only when the node object it is handed is the same
   * object it handed out last time. A fresh object is adopted as a new node, and the adopted node's
   * `measured` is rebuilt from the *user* node, which has never carried measurements; React Flow then
   * renders the card with `visibility: hidden` until it measures again.
   *
   * A playback position changes every animation frame, so anything derived from it must not reach this
   * list. The live gauges therefore do not travel through React Flow at all: `GraphNode` reads them from
   * the simulation context itself, and this list depends only on the document, the layout, the selection,
   * the followed path and the design checks. That is what keeps every card measured and painted while a
   * run is playing.
   */
  const followed = traffic?.pathStationIds ?? null;
  const flowNodes = useMemo<CanvasFlowNode[]>(
    () =>
      nodes.map((node, index) => ({
        id: node.id,
        type: "workbench",
        position: layout[node.id] ?? { x: index * 40, y: index * 40 },
        data: {
          label: node.label,
          kind: node.kind,
          badge: configurationBadge(node),
          bottleneck: bottleneckStationId === node.id,
          dimmed: followed === null ? false : !followed.has(node.id),
          lint: lintByNode?.get(node.id) ?? [],
        },
        selected: selection?.kind === "node" && selection.id === node.id,
      })),
    [nodes, layout, selection, bottleneckStationId, followed, lintByNode],
  );

  /**
   * The tier each node belongs to.
   *
   * A tier is a property of the document (the node's kind), not of where a card happens to sit, so this
   * is derived from the document rather than read from the dragged positions. The positions themselves
   * stay the editor's, which is what makes a manual drag win.
   */
  const tiers = useMemo(() => tieredLayout(nodes, edges), [nodes, edges]);
  const routes = useMemo(() => routeEdges(edges, tiers), [nodes, edges, tiers]);

  /**
   * The relationships touching the presented component, so the spotlight can keep them lit.
   *
   * Held in a `Set` that only changes when the document or the presented component does, so the spotlight
   * effect does not re-run on a render that changed nothing.
   */
  const spotlightEdges = useMemo(() => {
    if (presentedNodeId === null) {
      return new Set<string>();
    }
    return new Set(
      edges
        .filter((edge) => edge.source === presentedNodeId || edge.target === presentedNodeId)
        .map((edge) => edge.id),
    );
  }, [edges, presentedNodeId]);

  useNodeSpotlight(hostRef, presentedNodeId, spotlightEdges);

  /**
   * Where a presented component is brought into view.
   *
   * The presentation card is a panel over the bottom of the canvas, and a first version of this left five of
   * the example's eight components partly behind it — one of them entirely. So the viewport pans to bring the
   * presented component into the upper third as the walk advances, and pans back to where the user was when
   * the walk ends. The zoom is not touched: the graph stays the same size, so stepping does not rescale the
   * architecture under the reader.
   *
   * A pan is a viewport change, not a document change, and it never re-enters the node list, so no card is
   * re-measured for it.
   */
  const savedViewportRef = useRef<Viewport | null>(null);
  useEffect(() => {
    const instance = instanceRef.current;
    if (instance === null) {
      return;
    }
    // Snapping rather than animating is what reduced motion asks for, and it is read here rather than passed
    // in so the effect has no dependency that changes per frame.
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const duration = reduced ? 0 : 200;

    if (presentedNodeId === null) {
      const saved = savedViewportRef.current;
      savedViewportRef.current = null;
      if (saved !== null) {
        void instance.setViewport(saved, { duration });
      }
      return;
    }

    const rect = hostRef.current?.getBoundingClientRect();
    const node = instance.getNode(presentedNodeId);
    if (rect === undefined || node === undefined) {
      return;
    }
    if (savedViewportRef.current === null) {
      savedViewportRef.current = instance.getViewport();
    }
    const viewport = instance.getViewport();
    const width = node.measured?.width ?? NODE_WIDTH;
    const height = node.measured?.height ?? NODE_HEIGHT;
    const centre = { x: node.position.x + width / 2, y: node.position.y + height / 2 };
    void instance.setViewport(
      {
        x: rect.width / 2 - centre.x * viewport.zoom,
        // The upper third: below the header, clear of the presentation card at the bottom.
        y: rect.height * PRESENTED_VIEWPORT_SHARE - centre.y * viewport.zoom,
        zoom: viewport.zoom,
      },
      { duration },
    );
  }, [presentedNodeId]);

  /**
   * The drawn polyline for every hop, keyed by `source->target`.
   *
   * The traffic overlay draws requests on the edge they actually took, so it needs the same geometry the
   * relationship edge is drawn with. Passing the polylines keeps one source of truth: the overlay cannot
   * drift into drawing a straight diagonal while the graph underneath is orthogonal.
   */
  const hopRoutes = useMemo(() => {
    const drawn = new Map<string, readonly { x: number; y: number }[]>();
    for (const edge of edges) {
      const from = layout[edge.source];
      const to = layout[edge.target];
      if (from === undefined || to === undefined) {
        continue;
      }
      drawn.set(
        `${edge.source}->${edge.target}`,
        orthogonalPoints(
          { x: from.x + NODE_WIDTH, y: from.y + NODE_HEIGHT / 2 },
          { x: to.x, y: to.y + NODE_HEIGHT / 2 },
          routes.get(edge.id) ?? { usesChannel: false, channelY: 0, stub: 0 },
        ),
      );
    }
    return drawn;
  }, [edges, layout, routes]);

  const flowEdges = useMemo<FlowEdge[]>(
    () =>
      edges.map((edge) => ({
        id: edge.id,
        source: edge.source,
        target: edge.target,
        type: "workbench",
        // React Flow draws the label itself unless the edge carries one; the route geometry owns the
        // label, so the label is left to `GraphEdge`.
        selected: selection?.kind === "edge" && selection.id === edge.id,
        ariaLabel: `${relationshipLabel(edge.relationship)} relationship`,
        data: {
          route: routes.get(edge.id) ?? { usesChannel: false, channelY: 0, stub: 0 },
          label: relationshipLabel(edge.relationship),
          dimmed: followed === null ? false : !(followed.has(edge.source) && followed.has(edge.target)),
        } satisfies GraphEdgeRoute,
      })),
    [edges, routes, selection, followed],
  );

  /**
   * The `T` key's reader: the request nearest where the pointer last was.
   *
   * It is a ref rather than state so the answer is always the current frame's, and it hit-tests with the
   * same function the click uses, so `T` and a click can never disagree about which dot is nearest.
   */
  useEffect(() => {
    if (nearestRequestRef === undefined) {
      return;
    }
    nearestRequestRef.current = () => {
      const pointer = pointerRef.current;
      const instance = instanceRef.current;
      if (pointer === null || instance === null || traffic === null) {
        return null;
      }
      const flow = instance.screenToFlowPosition(pointer);
      const radius = PICK_RADIUS_PX / Math.max(0.15, instance.getZoom());
      return particleAtPoint(traffic.frame, layout, hopRoutes, flow, radius, traffic.reducedMotion)?.request ?? null;
    };
  }, [hopRoutes, layout, nearestRequestRef, traffic]);

  const minimapColour = (node: FlowNode) => {
    const kind = (node.data as { kind?: string }).kind ?? "";
    return kind === "" ? "var(--color-border-strong)" : `var(${kindColorVar(kind as NodeKind)})`;
  };

  return (
    <div
      className="canvas-host"
      data-testid="canvas-host"
      /*
       * Lets the canvas's own empty state or the presentation spotlight take precedence over the run
       * overlay, which is a sibling: two prompts over the bottom of the canvas is one too many, and a
       * "run simulation" button on a document with no components is an affordance that cannot work.
       */
      data-document={nodes.length === 0 ? "empty" : "loaded"}
      ref={hostRef}
    >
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
        fitViewOptions={{ padding: 0.06, maxZoom: 1 }}
        nodesConnectable
        deleteKeyCode={null}
        // A drawing surface without these reads as unfinished; all of them are view state.
        snapToGrid
        snapGrid={SNAP_GRID as unknown as [number, number]}
        selectionOnDrag
        panOnDrag={[1, 2]}
        panOnScroll
        zoomOnDoubleClick={false}
        multiSelectionKeyCode="Shift"
        onSelectionChange={({ nodes: selected }) => {
          selectedIdsRef.current = selected.map((node) => node.id);
        }}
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
            void instance.fitView({ padding: 0.06, maxZoom: 1 });
          };
        }}
        onNodeClick={(_event, node) => onSelect({ kind: "node", id: node.id })}
        onEdgeClick={(_event, edge) => onSelect({ kind: "edge", id: edge.id })}
        onPaneMouseMove={(event) => {
          pointerRef.current = { x: event.clientX, y: event.clientY };
        }}
        onPaneClick={(event) => {
          setMenu(null);
          // One click on a moving dot: hit-test the positions the overlay drew, in flow coordinates.
          if (traffic !== null && onPickRequest !== undefined) {
            const flow = instanceRef.current?.screenToFlowPosition({ x: event.clientX, y: event.clientY });
            if (flow !== undefined) {
              const radius = PICK_RADIUS_PX / Math.max(0.15, instanceRef.current?.getZoom() ?? 1);
              const picked = particleAtPoint(
                traffic.frame,
                layout,
                hopRoutes,
                flow,
                radius,
                traffic.reducedMotion,
              );
              if (picked !== null) {
                onPickRequest(picked.request);
                onSelect({ kind: "node", id: picked.stationId });
                return;
              }
            }
          }
          onSelect(null);
        }}
        onPaneContextMenu={(event) => {
          event.preventDefault();
          const rect = hostRef.current?.getBoundingClientRect();
          setMenu({
            kind: "pane",
            x: event.clientX - (rect?.x ?? 0),
            y: event.clientY - (rect?.y ?? 0),
          });
        }}
        onNodeContextMenu={(event, node) => {
          event.preventDefault();
          const rect = hostRef.current?.getBoundingClientRect();
          setMenu({
            kind: "node",
            x: event.clientX - (rect?.x ?? 0),
            y: event.clientY - (rect?.y ?? 0),
            id: node.id,
          });
        }}
        onNodeDragStop={(_event, node) => onMoveNode(node.id, { x: node.position.x, y: node.position.y })}
        onConnect={(connection: Connection) => {
          if (connection.source !== null && connection.target !== null) {
            onConnect(connection.source, connection.target);
          }
        }}
      >
        <Controls showInteractive={false} position="bottom-left" />
        <MiniMap
          position="bottom-right"
          pannable
          zoomable
          nodeColor={minimapColour}
          nodeStrokeWidth={2}
          maskColor="var(--color-scrim)"
          ariaLabel="System map"
        />
        {traffic === null ? null : (
          <TrafficCanvas
            frame={traffic.frame}
            layout={layout}
            hopRoutes={hopRoutes}
            hostRef={hostRef}
            reducedMotion={traffic.reducedMotion}
            selectedStationId={traffic.selectedStationId}
            pressure={traffic.pressure}
            ghost={traffic.ghost}
            pathStationIds={traffic.pathStationIds}
            followedRequest={traffic.followedRequest}
            followStationId={traffic.followStationId}
          />
        )}
        <CameraFollow stationId={traffic?.followStationId ?? null} layout={layout} />
        <OverlayAnchor layout={layout} nodeId={selection?.kind === "node" ? selection.id : null}>
          {selectionOverlay}
        </OverlayAnchor>
      </ReactFlow>

      {menu === null ? null : (
        <div
          className="canvas-menu"
          role="menu"
          data-testid="canvas-menu"
          style={{ left: `${String(menu.x)}px`, top: `${String(menu.y)}px` }}
        >
          {menu.kind === "node" ? (
            <>
              <button
                type="button"
                role="menuitem"
                data-testid="canvas-menu-centre"
                onClick={() => {
                  onSelect({ kind: "node", id: menu.id });
                  setMenu(null);
                }}
              >
                <Icon name="cursor" size={13} /> Select and open
              </button>
              <button
                type="button"
                role="menuitem"
                data-testid="canvas-menu-delete"
                onClick={() => {
                  onSelect({ kind: "node", id: menu.id });
                  onDeleteSelection?.();
                  setMenu(null);
                }}
              >
                <Icon name="trash" size={13} /> Delete component
              </button>
            </>
          ) : (
            <>
              <button
                type="button"
                role="menuitem"
                data-testid="canvas-menu-add"
                onClick={() => {
                  onOpenPalette();
                  setMenu(null);
                }}
              >
                <Icon name="plus" size={13} /> Add a component…
              </button>
              <button
                type="button"
                role="menuitem"
                data-testid="canvas-menu-tidy"
                onClick={() => {
                  onTidy?.();
                  setMenu(null);
                }}
              >
                <Icon name="tidy" size={13} /> Tidy up
              </button>
              <button
                type="button"
                role="menuitem"
                data-testid="canvas-menu-reset"
                onClick={() => {
                  onResetLayout?.();
                  setMenu(null);
                }}
              >
                <Icon name="grid" size={13} /> Reset layout
              </button>
              <button
                type="button"
                role="menuitem"
                data-testid="canvas-menu-fit"
                onClick={() => {
                  fitViewRef.current?.();
                  setMenu(null);
                }}
              >
                <Icon name="search" size={13} /> Fit the view
              </button>
              {selectedIdsRef.current.length < 2
                ? null
                : (
                    <>
                      <span className="canvas-menu__label">{`Align ${String(selectedIdsRef.current.length)} selected`}</span>
                      {(["left", "right", "top", "bottom", "distribute-x", "distribute-y"] as const).map((command) => (
                        <button
                          key={command}
                          type="button"
                          role="menuitem"
                          data-testid={`canvas-menu-align-${command}`}
                          onClick={() => {
                            onAlign?.(command, selectedIdsRef.current);
                            setMenu(null);
                          }}
                        >
                          <Icon name="grid" size={13} /> {command.replace("-", " ")}
                        </button>
                      ))}
                    </>
                  )}
            </>
          )}
        </div>
      )}

      {nodes.length === 0 ? (
        <div className="canvas-host__empty">
          <div className="canvas-host__empty-card">
            <EmptyState
              icon="grid"
              title="Start a system"
              body="Add your first component, or open the worked example. Everything you draw is submitted to the engine's validator before it is applied."
              steps={[
                "Add components, and name them the way your team names them",
                "Draw a relationship between two of them; the permitted kind is inferred from the contract",
                "Run the model: every figure the surface then shows comes from the run's own trace",
              ]}
              actions={
                <>
                  <Button variant="primary" icon="plus" onClick={onAddNode}>
                    Add first node
                  </Button>
                  <Button icon="folder" data-testid="load-example" onClick={onLoadExample}>
                    Load example
                  </Button>
                </>
              }
            />
            {/*
             * The template picker: one click from an empty canvas to a real, validated architecture. It
             * is the empty state's own content, not a separate region, and it disappears with the state.
             */}
            <div className="templates" data-testid="template-picker">
              <p className="templates__title">Or open a reference architecture</p>
              <p className="templates__note">
                Each one is checked by the same authoritative validator the example goes through, and its
                components and relationships are the engine&apos;s own contract kinds.
              </p>
              <TemplateList onOpen={onOpenTemplate} />
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}

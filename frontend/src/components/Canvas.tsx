import { flowEndpoints, flowPolyline, isRequestRelationship } from "../sim/flowWiring";
import { FlowReplay } from "../sim/FlowReplay";
import { CanvasFlow } from "./CanvasFlow";
import { vacantCardPosition, type PlacementAnchor } from "../graph/placement";
import { allowedRelationships } from "../graph/matrix";
import { QuickAdd } from "./QuickAdd";
import { DesignTools, type DrawingTool } from "./DesignTools";
import { NODE_FAMILIES, FAMILY_MEMBERS } from "../graph/families";
import { readableRoutes } from "../graph/readableRoutes";
import { useConnectionExplorer } from "./useConnectionExplorer";
import { overlappingCardPairs } from "../graph/overlap";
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
  ConnectionLineType,
  MiniMap,
  useReactFlow,
  useStoreApi,
  useStore,
  useViewport,
  ViewportPortal,
  type Connection,
  type Edge as FlowEdge,
  type Node as FlowNode,
  type ReactFlowInstance,
  type Viewport,
} from "@xyflow/react";
import "@xyflow/react/dist/style.css";
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type MutableRefObject, type ReactNode } from "react";

import type { Edge, Node, NodeId, NodeKind } from "@azmuth-hld/contracts";
import { Button, Icon } from "@azmuth-hld/ui";


import { kindColorVar } from "../graph/families";
import {
  CANVAS_MAX_ZOOM,
  CANVAS_MIN_ZOOM,
  FIT_PADDING_PX,
  READABLE_ZOOM,
  contentBounds,
  fitViewport,
  fittedZoom,
  reanchorViewport,
  type CanvasSize,
} from "../graph/fit";
import { configurationBadge, relationshipLabel, type Point, type Selection } from "../graph/model";
import { useNodeSpotlight } from "../presentation/useNodeSpotlight";
import { GROUP_TOP_INSET, NODE_HEIGHT, NODE_WIDTH, orthogonalPoints, COMPOSITION_AREAS, COMPOSITION_LABELS, compositionArea } from "../graph/layout";
import type { GraphEdgeRoute } from "./GraphEdge";
import type { RecentHandoff, SimulationFrame } from "../sim/frame";
import { nearestParticleRequest, particleAtPoint, TrafficCanvas } from "../sim/TrafficCanvas";
import { GraphEdge } from "./GraphEdge";
import { GraphNode, type CanvasFlowNode } from "./GraphNode";
import { ConnectionExplorer } from "./ConnectionExplorer";

/**
 * Where the presented component sits vertically in the canvas: above the presentation panel.
 *
 * Keep the readable 1× card above the panel at both supported desktop heights.
 * At 0.12 the 1280×720 reference retains clearance without clipping its top.
 */
const PRESENTED_VIEWPORT_SHARE = 0.12;

/** Defined once: a new object every render would remount every node. */
const nodeTypes = { workbench: GraphNode };
const edgeTypes = { workbench: GraphEdge };

/** Grid spacing for canvas helpers; pointer dragging stays continuous. */
export const SNAP_GRID: readonly [number, number] = [16, 16];

/** How near a click has to land to a drawn request to select it, in screen pixels. */
export const PICK_RADIUS_PX = 14;

/** The live simulation state the canvas overlays, or `null` before a run. */
export interface CanvasTraffic {
  readonly frame: SimulationFrame;
  /** Station whose inside is open, so the overlay can dim everything else. */
  readonly selectedStationId: string | null;
  readonly reducedMotion: boolean;
  /** Whether cumulative wire traffic receives additional emphasis. */
  readonly pressure: boolean;
  readonly flowReplay?: boolean;
  /** Stations on the followed request's path, or `null` when nothing is followed. */
  readonly pathStationIds: ReadonlySet<string> | null;
  readonly followedRequest: number | null;
  /** Station the playhead is dwelling at while following, so the camera can move there. */
  readonly followStationId: string | null;
  /** Reported handoffs still inside the pulse window, drawn along their wires. */
  readonly handoffs?: readonly RecentHandoff[];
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
  readonly namingNewComponent?: boolean;
  readonly onRenameNode?: (id: NodeId, label: string, finishAdding: boolean) => void;
  readonly onInspectNode?: (id: NodeId) => void;
  readonly onInspectEdge?: (id: string) => void;
  readonly onMoveNode: (id: NodeId, position: Point) => void;
  readonly onMoveNodes?: (positions: Readonly<Record<NodeId, Point>>) => void;
  /** Called with the chosen relationship, or with `null` when the pair permits none. */
  readonly canConnect?: (source: NodeId, target: NodeId) => boolean;
  readonly onExtend?: (source: NodeId, kind: NodeKind, point: Point, reverse?: boolean) => void;
  readonly onConnect: (source: NodeId, target: NodeId) => void;
  readonly onAddNode: () => void;
  readonly onUndo?: () => void;
  readonly onRedo?: () => void;
  readonly undoAvailable?: boolean;
  readonly redoAvailable?: boolean;
  readonly onPlaceNode?: (kind: NodeKind, position: Point) => void;
  readonly onOpenExamples: () => void;
  /** What the canvas shows before there is anything on it. */
  readonly home: ReactNode;
  /** Opens the command palette, which is where components are chosen. */
  readonly onOpenPalette: () => void;
  /** Opens the existing document-derived component walk. */
  readonly onExploreComponents: () => void;
  /** Filled in on init so the palette can place a node where the user is actually looking. */
  readonly viewportCentreRef: MutableRefObject<(() => PlacementAnchor) | null>;
  /** Filled in on init so layout actions can re-fit the view. */
  readonly fitViewRef: MutableRefObject<(() => void) | null>;
  /** The readable entry camera used when a newly loaded system is too wide to read at overview scale. */
  readonly entryViewRef: MutableRefObject<(() => void) | null>;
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
  readonly onDeleteSelection?: (selection?: Selection) => void;
  readonly onDeleteNodes?: (ids: readonly NodeId[]) => void;
  readonly onTidy?: () => void;
  readonly onResetLayout?: () => void;
  readonly onAlign?: (command: AlignCommand, ids: readonly NodeId[]) => void;
  /** Filled in with a reader that returns the request nearest the pointer, for the `T` key. */
  readonly nearestRequestRef?: MutableRefObject<(() => number | null) | null>;
  /** The selection overlay, positioned against the selected card. */
  readonly selectionOverlay?: ReactNode;
  readonly dockSelection?: boolean;
  readonly libraryOpen?: boolean;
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
    void instance.setCenter(at.x + NODE_WIDTH / 2, at.y + NODE_HEIGHT / 2, { zoom: 1, duration: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? 0 : 150 });
  }, [instance, layout, stationId]);
  return null;
}

/** Keep overview captions readable without rescaling the drawing or its fit bounds. */
/** Below this many connections a drawing is already legible, and dimming on hover would only flicker. */
const FOCUS_MIN_EDGES = 10;

interface QuickAddAt { readonly x: number; readonly y: number; readonly point: Point; readonly source?: NodeId; readonly reverse?: boolean }
type CanvasMenu =
  | { readonly kind: "pane"; readonly x: number; readonly y: number }
  | { readonly kind: "node"; readonly x: number; readonly y: number; readonly id: NodeId };
interface WirePickerAt { readonly ids: readonly string[]; readonly x: number; readonly y: number; readonly restoreId: string }
type CanvasPopover =
  | { readonly kind: "quick-add"; readonly at: QuickAddAt }
  | { readonly kind: "menu"; readonly at: CanvasMenu }
  | { readonly kind: "wires"; readonly at: WirePickerAt };

/** Opens `kind` in place of whatever is open, or closes it only while it is still the one showing. */
function popoverUpdate(kind: CanvasPopover["kind"], at: CanvasPopover["at"] | null) {
  return (current: CanvasPopover | null): CanvasPopover | null => {
    if (at !== null) return { kind, at } as CanvasPopover;
    return current?.kind === kind ? null : current;
  };
}
/** The width the run story occupies at the left of a simulated drawing. */
const RUN_STORY_INSET = 372;

function GroupDecorations({ children }: { readonly children: ReactNode }) {
  const { zoom } = useViewport();
  const scale = Math.max(1, Math.min(2.1, 1 / zoom));
  return <div className="canvas-groups" aria-hidden="true" style={{
    "--group-label-scale": scale,
    "--group-heading-room": `${GROUP_TOP_INSET}px`,
  } as CSSProperties}>{children}</div>;
}

/** A live view control, subscribed to React Flow rather than a second zoom state. */
function ViewportTools({ onFit }: { readonly onFit: () => void }) {
  const flow = useReactFlow();
  const { zoom } = useViewport();
  const store = useStoreApi();
  const connectable = useStore(state => state.nodesConnectable);
  useEffect(() => {
    if (!connectable) { store.getState().cancelConnection(); store.setState({ connectionClickStartHandle: null }); }
  }, [connectable, store]);
  useEffect(() => {
    const cancel = () => { store.getState().cancelConnection(); store.setState({ connectionClickStartHandle: null }); };
    const keyDown = (event: KeyboardEvent) => { if (event.key === "Escape") cancel(); };
    const pointerDown = (event: PointerEvent) => {
      if (event.target instanceof Element && !event.target.closest(".react-flow__handle") && store.getState().connectionClickStartHandle !== null) cancel();
    };
    window.addEventListener("keydown", keyDown);
    window.addEventListener("pointerdown", pointerDown);
    window.addEventListener("blur", cancel);
    return () => { window.removeEventListener("keydown", keyDown); window.removeEventListener("pointerdown", pointerDown); window.removeEventListener("blur", cancel); };
  }, [store]);
  return <div className="viewport-tools nopan nodrag" role="group" aria-label="Zoom">
    <button type="button" aria-label="Zoom out" onClick={() => { void flow.zoomOut({ duration: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? 0 : 150 }); }}>−</button>
    <span className="viewport-tools__percentage" aria-label={`Zoom ${Math.round(zoom * 100)} percent`}>{Math.round(zoom * 100)}%</span>
    <button type="button" aria-label="Zoom in" onClick={() => { void flow.zoomIn({ duration: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? 0 : 150 }); }}>+</button>
    <span className="viewport-tools__divider" />
    <button type="button" onClick={onFit} title="Fit the whole diagram">Fit</button>
  </div>;
}

/** The canvas region. */
export function Canvas({
  nodes,
  edges,
  layout,
  selection,
  onSelect,
  namingNewComponent = false,
  onRenameNode,
  onInspectNode,
  onInspectEdge,
  onMoveNode,
  onMoveNodes,
  onExtend,
  onConnect,
  canConnect,
  onUndo,
  onRedo,
  undoAvailable = false,
  redoAvailable = false,
  onPlaceNode,
  onOpenExamples,
  home,
  onOpenPalette,
  onExploreComponents,
  viewportCentreRef,
  fitViewRef,
  entryViewRef,
  traffic = null,
  bottleneckStationId = null,
  presentedNodeId = null,
  lintByNode,
  onPickRequest,
  onDeleteSelection,
  onDeleteNodes,
  onTidy,
  onResetLayout,
  onAlign,
  nearestRequestRef,
  selectionOverlay,
  dockSelection = false,
  libraryOpen = false,
}: CanvasProps) {
  const hostRef = useRef<HTMLDivElement | null>(null);
  const actionsRef = useRef<HTMLDetailsElement | null>(null);
  const [showMapAids, setShowMapAids] = useState(false);
  const [drawingTool, setDrawingTool] = useState<DrawingTool>("select");
  const instanceRef = useRef<ReactFlowInstance<CanvasFlowNode, FlowEdge> | null>(null);
  const shiftSelectionRef = useRef<readonly NodeId[] | null>(null);
  const selectedIdsRef = useRef<readonly NodeId[]>([]);
  /** Lifts a part and its direct connections out of a large drawing. Written to the DOM so hover never re-renders the graph. */
  const clearNeighbourhood = useCallback(() => {
    const host = hostRef.current;
    if (!host) return;
    host.removeAttribute("data-focus");
    host.querySelectorAll("[data-near]").forEach((element) => { element.removeAttribute("data-near"); });
  }, []);
  const showNeighbourhood = useCallback((id: string) => {
    const host = hostRef.current;
    if (!host || edges.length < FOCUS_MIN_EDGES) return;
    clearNeighbourhood();
    const near = new Set([id]);
    const mark = (selector: string) => host.querySelector(selector)?.setAttribute("data-near", "");
    for (const edge of edges) {
      if (edge.source !== id && edge.target !== id) continue;
      near.add(edge.source);
      near.add(edge.target);
      mark(`.react-flow__edge[data-id="${CSS.escape(edge.id)}"]`);
    }
    for (const nodeId of near) mark(`.react-flow__node[data-id="${CSS.escape(nodeId)}"]`);
    host.setAttribute("data-focus", "");
  }, [clearNeighbourhood, edges]);
  /**
   * The one floating panel the canvas can show: quick-add, the context menu or the wire chooser.
   *
   * They share a value because each takes focus and dismisses on an outside press, so two open at once
   * fight over the keyboard. Opening one replaces the other; closing one never closes a panel that has
   * already replaced it, which is what lets "Add a component here" swap the menu for quick-add.
   */
  const [popover, setPopover] = useState<CanvasPopover | null>(null);
  const quickAdd = popover?.kind === "quick-add" ? popover.at : null;
  const menu = popover?.kind === "menu" ? popover.at : null;
  const wirePicker = popover?.kind === "wires" ? popover.at : null;
  const setQuickAdd = useCallback((at: QuickAddAt | null) => { setPopover(popoverUpdate("quick-add", at)); }, []);
  const setMenu = useCallback((at: CanvasMenu | null) => { setPopover(popoverUpdate("menu", at)); }, []);
  const setWirePicker = useCallback((at: WirePickerAt | null) => { setPopover(popoverUpdate("wires", at)); }, []);
  const closeQuickAdd = useCallback(() => { setQuickAdd(null); hostRef.current?.focus({ preventScroll: true }); }, []);
  useEffect(() => { setQuickAdd(null); }, [dockSelection, drawingTool]);
  const [groupSelection, setGroupSelection] = useState<readonly NodeId[] | null>(null);
  useEffect(() => { setGroupSelection(null); }, [selection, dockSelection]);
  const pointerRef = useRef<{ x: number; y: number } | null>(null);
  /**
   * The viewport this canvas last set, and whether the reader has moved it since.
   *
   * Both exist so a resize can be answered correctly. While the view is still the one the fit produced, a
   * resize is re-fitted, because a reader who has not touched the view expects the document to stay whole.
   * Once the reader has panned or zoomed, the resize only re-anchors their view: moving it back under them
   * would be the canvas arguing with a deliberate gesture.
   */
  const lastAppliedViewportRef = useRef<Viewport | null>(null);
  const userMovedViewportRef = useRef(false);
  const contextMenuRef = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    if (menu === null || contextMenuRef.current === null || hostRef.current === null) return;
    const element = contextMenuRef.current;
    const clamp = () => {
      const host = hostRef.current?.getBoundingClientRect();
      if (host === undefined) return;
      const box = element.getBoundingClientRect();
      const x = Math.max(8, Math.min(menu.x, host.width - box.width - 8));
      const y = Math.max(8, Math.min(menu.y, host.height - box.height - 8));
      element.style.transform = `translate(${x - menu.x}px, ${y - menu.y}px)`;
    };
    clamp();
    const observer = new ResizeObserver(clamp);
    observer.observe(hostRef.current); observer.observe(element);
    return () => observer.disconnect();
  }, [menu]);
  useEffect(() => {
    if (menu === null) return;
    contextMenuRef.current?.querySelector<HTMLButtonElement>('[role="menuitem"]')?.focus();
    const dismiss = (event: PointerEvent) => { if (event.target instanceof Element && !contextMenuRef.current?.contains(event.target)) setMenu(null); };
    document.addEventListener("pointerdown", dismiss);
    return () => document.removeEventListener("pointerdown", dismiss);
  }, [menu]);
  const wirePickerRef = useRef<HTMLDivElement>(null);
  const closeWirePicker = useCallback((id: string) => {
    setWirePicker(null);
    window.requestAnimationFrame(() => window.requestAnimationFrame(() => hostRef.current?.querySelector<HTMLElement>(`.react-flow__edge[data-id="${CSS.escape(id)}"]`)?.focus()));
  }, []);
  useEffect(() => { if (wirePicker !== null) wirePickerRef.current?.querySelector<HTMLButtonElement>(".wire-picker__list button")?.focus(); }, [wirePicker]);
  useEffect(() => { setWirePicker(null); }, [dockSelection, edges, layout]);
  useEffect(() => {
    if (wirePicker === null) return;
    const dismiss = (event: PointerEvent) => {
      if (event.target instanceof Element && !wirePickerRef.current?.contains(event.target)) setWirePicker(null);
    };
    document.addEventListener("pointerdown", dismiss);
    return () => document.removeEventListener("pointerdown", dismiss);
  }, [wirePicker]);
  const [showAllLinks, setShowAllLinks] = useState(false);
  const inspectorVisible = selectionOverlay !== undefined && selectionOverlay !== null;
  const restoreExplorerFocus = useCallback(() => {
    if (dockSelection) hostRef.current?.closest(".canvas-host")?.querySelector<HTMLElement>('summary[aria-label="More drawing tools"]')?.focus();
    else actionsRef.current?.querySelector("summary")?.focus();
  }, [dockSelection]);
  const explorer = useConnectionExplorer({ nodes, edges, available: traffic === null && presentedNodeId === null, dockSelection, inspectorVisible, restoreFocus: restoreExplorerFocus });
  const explorerNodeIds = explorer.nodeIds;
  const explorerEdgeIds = explorer.edgeIds;

  useEffect(() => {
    // Both refs are cleared on unmount so a stale instance can never be called after teardown.
    return () => {
      viewportCentreRef.current = null;
      fitViewRef.current = null;
      entryViewRef.current = null;
      if (nearestRequestRef !== undefined) {
        nearestRequestRef.current = null;
      }
    };
  }, [nearestRequestRef, viewportCentreRef, fitViewRef, entryViewRef]);

  /**
   * Moves the viewport, and remembers that the canvas is the one who moved it.
   *
   * Every programmatic move goes through here — the fit, the presentation walk's pan and its restore — so
   * `onMove` can tell a deliberate gesture from the canvas's own motion and only the former stops a resize
   * from re-fitting.
   */
  const programmaticMovesRef = useRef(0);
  const applyViewport = useCallback((viewport: Viewport, duration = 0) => {
    const instance = instanceRef.current;
    if (instance === null) {
      return;
    }
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) duration = 0;
    lastAppliedViewportRef.current = viewport;
    programmaticMovesRef.current += 1;
    void Promise.resolve(instance.setViewport(viewport, duration === 0 ? undefined : { duration })).finally(() => {
      programmaticMovesRef.current -= 1;
    });
  }, []);

  /**
   * Fits the whole document into the canvas.
   *
   * The bounds come from the layout and the size from the canvas's own client rect, so this does not depend
   * on React Flow having measured the cards yet: calling it in the frame a document lands is exact, not
   * approximate. `graph/fit.ts` holds the policy; the numbers are asserted in `fit.test.ts`.
   */
  const routes = useMemo(() => readableRoutes(edges, layout, undefined, dockSelection ? "compact" : "crossings"), [edges, layout, dockSelection]);
  const overlapPairs = useMemo(() => overlappingCardPairs(nodes.map((node) => node.id), layout), [nodes, layout]);

  const needsReadingView = useCallback(() => {
    const bounds = contentBounds(Object.values(layout));
    const host = hostRef.current;
    if (bounds === null || host === null || host.clientWidth <= 0 || host.clientHeight <= 0) return false;
    return fittedZoom(bounds, { width: host.clientWidth, height: host.clientHeight }) < READABLE_ZOOM;
  }, [layout]);

  const applyReadingView = useCallback(() => {
    const bounds = contentBounds(Object.values(layout));
    const host = hostRef.current;
    if (bounds === null || host === null || host.clientWidth <= 0 || host.clientHeight <= 0) return;
    // Start at the source side of the system. The minimap and Overview expose the rest.
    userMovedViewportRef.current = true;
    applyViewport({
      x: FIT_PADDING_PX - bounds.x,
      // Reading starts above family headings as well as the cards they identify.
      y: FIT_PADDING_PX + GROUP_TOP_INSET - bounds.y,
      zoom: 1,
    });
  }, [applyViewport, layout]);

  const applyFit = useCallback(() => {
    const instance = instanceRef.current;
    const host = hostRef.current;
    if (instance === null || host === null) {
      return;
    }
    const bounds = contentBounds(Object.values(layout));
    if (bounds === null) {
      return;
    }
    const rect = host.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) {
      // Before the shell has a box there is nothing to fit into; the resize observer fits once it has one.
      return;
    }
    const vertices = edges.flatMap(edge => {
      const a = layout[edge.source], b = layout[edge.target], route = routes.get(edge.id);
      return a === undefined || b === undefined || route === undefined ? [] : orthogonalPoints(
        { x: a.x + NODE_WIDTH, y: a.y + NODE_HEIGHT / 2 }, { x: b.x, y: b.y + NODE_HEIGHT / 2 }, route);
    });
    const left = Math.min(bounds.x - 16, ...vertices.map(p => p.x));
    const top = Math.min(bounds.y - (dockSelection ? 16 : GROUP_TOP_INSET), ...vertices.map(p => p.y));
    const right = Math.max(bounds.x + bounds.width + 16, ...vertices.map(p => p.x));
    const bottom = Math.max(bounds.y + bounds.height + 16, ...vertices.map(p => p.y));
    userMovedViewportRef.current = false;
    // Keep the drawing clear of whatever floats over its left edge: the parts drawer, or the run story.
    const inset = rect.width <= 700 ? 0 : dockSelection ? (libraryOpen ? 280 : 0) : RUN_STORY_INSET;
    const fitted = fitViewport({ x: left, y: top, width: right - left, height: bottom - top },
      { width: Math.max(200, rect.width - inset), height: rect.height - (dockSelection ? 100 : 0) });
    applyViewport({ ...fitted, x: fitted.x + inset, y: fitted.y + (dockSelection ? 20 : 0) });
  }, [applyViewport, layout, edges, routes, dockSelection, libraryOpen]);

  const previousDrawerInsetRef = useRef(0);
  const libraryOpenRef = useRef(libraryOpen);
  useEffect(() => {
    libraryOpenRef.current = libraryOpen;
    const host = hostRef.current, instance = instanceRef.current;
    if (!dockSelection || host === null || instance === null) return;
    const inset = libraryOpen && host.clientWidth > 700 ? 280 : 0;
    const delta = (inset - previousDrawerInsetRef.current) / 2;
    previousDrawerInsetRef.current = inset;
    if (delta !== 0) {
      const viewport = instance.getViewport();
      let x = viewport.x + delta;
      const at = selection?.kind === "node" ? layout[selection.id] : undefined;
      if (inset > 0 && at !== undefined && NODE_WIDTH * viewport.zoom < host.clientWidth - inset - 48) {
        const screenX = at.x * viewport.zoom + x;
        x += Math.max(inset + 24, Math.min(screenX, host.clientWidth - NODE_WIDTH * viewport.zoom - 24)) - screenX;
      }
      applyViewport({ ...viewport, x });
    }
  }, [libraryOpen, dockSelection, applyViewport, selection, layout]);

  const focusSelection = useCallback(() => {
    const host = hostRef.current;
    if (host === null || (dockSelection && groupSelection !== null ? groupSelection.length === 0 : selection === null)) return;
    userMovedViewportRef.current = true;
    const inset = dockSelection && libraryOpen && host.clientWidth > 700 ? 280 : 0;
    if (groupSelection !== null && groupSelection.length > 0) {
      const points = groupSelection.flatMap(id => layout[id] === undefined ? [] : [layout[id]!]);
      const bounds = contentBounds(points);
      if (bounds !== null) {
        const fitted = fitViewport(bounds, { width: Math.max(200, host.clientWidth - inset), height: host.clientHeight - 100 });
        applyViewport({ ...fitted, x: fitted.x + inset, y: fitted.y + 20 });
      }
      return;
    }
    if (selection === null) return;
    if (selection.kind === "node") {
      const at = layout[selection.id];
      if (at === undefined) return;
      applyViewport({ x: (host.clientWidth + inset) / 2 - at.x - NODE_WIDTH / 2,
        y: host.clientHeight * .45 - at.y - NODE_HEIGHT / 2, zoom: 1 });
    } else {
      const edge = edges.find(candidate => candidate.id === selection.id);
      if (edge === undefined) return;
      const points = [layout[edge.source], layout[edge.target]].filter((point): point is Point => point !== undefined);
      const bounds = contentBounds(points);
      if (bounds === null) return;
      const fitted = fitViewport(bounds, { width: Math.max(200, host.clientWidth - inset), height: host.clientHeight - 100 });
      applyViewport({ ...fitted, x: fitted.x + inset, y: fitted.y + 40 });
    }
  }, [selection, groupSelection, layout, edges, dockSelection, libraryOpen, applyViewport]);

  const heldToolRef = useRef<DrawingTool | null>(null);
  useEffect(() => {
    if (!dockSelection) return;
    const keyDown = (event: KeyboardEvent) => {
      const target = event.target;
      if (event.metaKey || event.ctrlKey || event.altKey || document.querySelector('[role="dialog"]') !== null ||
          (target instanceof Element && target.closest('input, textarea, select, [contenteditable="true"]'))) return;
      if (event.code === "Space" && !(target instanceof Element && target.closest('button, summary, [role="button"]'))) {
        event.preventDefault();
        if (!event.repeat) { heldToolRef.current = drawingTool; setDrawingTool("pan"); }
      } else if (event.key.toLowerCase() === "v") setDrawingTool("select");
      else if (event.key.toLowerCase() === "h") setDrawingTool("pan");
      else if (event.key === "Escape") setGroupSelection(null);
      else if (event.key.toLowerCase() === "n" && drawingTool === "select" && onPlaceNode !== undefined) {
        const rect = hostRef.current?.getBoundingClientRect();
        if (rect === undefined || instanceRef.current === null) return;
        event.preventDefault();
        const pointer = pointerRef.current;
        const x = pointer !== null && pointer.x >= rect.x && pointer.x <= rect.right ? pointer.x : rect.x + rect.width / 2;
        const y = pointer !== null && pointer.y >= rect.y && pointer.y <= rect.bottom ? pointer.y : rect.y + rect.height / 2;
        const at = instanceRef.current.screenToFlowPosition({ x, y });
        const inset = libraryOpenRef.current && rect.width > 700 ? 280 : 0;
        const corner = instanceRef.current.screenToFlowPosition({ x: rect.x + inset + 16, y: rect.y + 16 });
        const far = instanceRef.current.screenToFlowPosition({ x: rect.right - 16, y: rect.bottom - 100 });
        const point = vacantCardPosition({ x: at.x - NODE_WIDTH / 2, y: at.y - NODE_HEIGHT / 2 }, Object.values(layout), { left: corner.x, top: corner.y, right: far.x, bottom: far.y });
        setQuickAdd({ x: Math.max(8, Math.min(rect.width - 268, x - rect.x)), y: Math.max(8, Math.min(rect.height - 366, y - rect.y)), point });
      }
      else if (event.key.toLowerCase() === "f") { event.preventDefault(); focusSelection(); }
    };
    const keyUp = (event: KeyboardEvent) => { if (event.code === "Space" && heldToolRef.current !== null) { setDrawingTool(heldToolRef.current); heldToolRef.current = null; } };
    const blur = () => { if (heldToolRef.current !== null) { setDrawingTool(heldToolRef.current); heldToolRef.current = null; } };
    window.addEventListener("keydown", keyDown);
    window.addEventListener("keyup", keyUp);
    window.addEventListener("blur", blur);
    return () => { window.removeEventListener("keydown", keyDown); window.removeEventListener("keyup", keyUp); window.removeEventListener("blur", blur); };
  }, [dockSelection, drawingTool, focusSelection, onPlaceNode, layout]);

  const applyEntryView = useCallback(() => {
    // Establish the whole system first; reading and component exploration are explicit actions.
    applyFit();
  }, [applyFit]);

  // `onInit` runs once, so the ref it installs must read the current fit rather than capture the first one.
  const applyFitRef = useRef<(() => void) | null>(null);
  useEffect(() => {
    applyFitRef.current = applyFit;
  }, [applyFit]);
  const applyEntryViewRef = useRef<(() => void) | null>(null);
  useEffect(() => {
    applyEntryViewRef.current = applyEntryView;
  }, [applyEntryView]);

  /**
   * A resize never leaves a card cut.
   *
   * React Flow keeps its transform across a container resize, so a canvas shrunk from 1440x900 to 1280x720
   * used to hold the 1440x900 fit and lose the bottom card off the edge. While the view is still the fit's,
   * the fit is redone for the new box; once the reader has moved the view themselves it is re-anchored
   * around the canvas centre instead, so their zoom and their subject survive the resize.
   */
  const applyPresentationRef = useRef<(() => void) | null>(null);
  const observedCanvasSizeRef = useRef<CanvasSize | null>(null);
  const savedPresentationSizeRef = useRef<CanvasSize | null>(null);
  const restoredPresentationRef = useRef<{ viewport: Viewport; size: CanvasSize } | null>(null);
  useEffect(() => {
    const host = hostRef.current;
    if (host === null) {
      return;
    }
    // Mode changes replace this observer while retaining the same canvas and viewport.
    // Keep its last measured size so Design → Simulate is handled as a real resize.
    let previous: CanvasSize = observedCanvasSizeRef.current ?? { width: 0, height: 0 };
    const observer = new ResizeObserver(() => {
      const next: CanvasSize = { width: host.clientWidth, height: host.clientHeight };
      if (next.width === previous.width && next.height === previous.height) {
        return;
      }
      const before = previous;
      previous = next;
      observedCanvasSizeRef.current = next;
      const drawerInset = dockSelection && libraryOpenRef.current && next.width > 700 ? 280 : 0;
      const drawerDelta = (drawerInset - previousDrawerInsetRef.current) / 2;
      previousDrawerInsetRef.current = drawerInset;
      // The first observation has no prior canvas centre to preserve. Reanchoring from 0×0
      // would move a just-applied reading camera into the lower right corner.
      if (before.width <= 0 || before.height <= 0) return;
      const instance = instanceRef.current;
      if (instance === null) {
        return;
      }
      const restored = restoredPresentationRef.current;
      restoredPresentationRef.current = null;
      if (restored !== null && restored.size.width === next.width && restored.size.height === next.height) {
        applyViewport(restored.viewport);
        return;
      }
      if (applyPresentationRef.current !== null) {
        applyPresentationRef.current();
        return;
      }
      if (!userMovedViewportRef.current) {
        applyFitRef.current?.();
        return;
      }
      const anchored = { ...reanchorViewport(instance.getViewport(), before, next) };
      anchored.x += drawerDelta;
      if (host.closest(".canvas-host")?.getAttribute("data-inspector") === "open" &&
          (next.width < before.width || next.height < before.height)) {
        const selectedId = host.querySelector<HTMLElement>(".react-flow__node.selected")?.dataset.id;
        const selected = selectedId === undefined ? undefined : instance.getNode(selectedId);
        if (selected !== undefined) {
          const gutter = Number.parseFloat(getComputedStyle(host).getPropertyValue("--space-3")) || 0;
          const width = (selected.measured?.width ?? NODE_WIDTH) * anchored.zoom;
          const height = (selected.measured?.height ?? NODE_HEIGHT) * anchored.zoom;
          const x = selected.position.x * anchored.zoom + anchored.x;
          const y = selected.position.y * anchored.zoom + anchored.y;
          if (width + gutter * 2 <= next.width) anchored.x += Math.max(gutter, Math.min(x, next.width - width - gutter)) - x;
          if (height + gutter * 2 <= next.height) anchored.y += Math.max(gutter, Math.min(y, next.height - height - gutter)) - y;
        }
      }
      applyViewport(anchored);
    });
    observer.observe(host);
    return () => {
      observer.disconnect();
    };
  }, [applyViewport, dockSelection]);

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
  const neighborhood = useMemo(() => {
    const ids = new Set<NodeId>();
    if (!dockSelection) return ids;
    if (groupSelection !== null) {
      for (const id of groupSelection) ids.add(id);
      for (const edge of edges) if (groupSelection.includes(edge.source) || groupSelection.includes(edge.target)) { ids.add(edge.source); ids.add(edge.target); }
      return ids;
    }
    if (selection === null) return ids;
    if (selection.kind === "node") {
      ids.add(selection.id);
      for (const edge of edges) if (edge.source === selection.id || edge.target === selection.id) { ids.add(edge.source); ids.add(edge.target); }
    } else {
      const edge = edges.find(candidate => candidate.id === selection.id);
      if (edge !== undefined) { ids.add(edge.source); ids.add(edge.target); }
    }
    return ids;
  }, [dockSelection, selection, edges, groupSelection]);
  const flowNodes = useMemo<CanvasFlowNode[]>(
    () =>
      nodes.map((node, index) => ({
        id: node.id,
        type: "workbench",
        position: layout[node.id] ?? { x: index * 40, y: index * 40 },
        // React Flow's minimap omits custom nodes until their dimensions are known.
        width: NODE_WIDTH,
        height: NODE_HEIGHT,
        data: {
          label: node.label,
          naming: namingNewComponent && selection?.kind === "node" && selection.id === node.id,
          onRename: dockSelection ? onRenameNode : undefined,
          onConfigure: dockSelection ? onInspectNode : undefined,
          canConnect: dockSelection ? canConnect : undefined,
          kind: node.kind,
          badge: configurationBadge(node),
          bottleneck: bottleneckStationId === node.id,
          dimmed: followed === null ? false : !followed.has(node.id),
          connectionMuted: explorerNodeIds.size > 0 ? !explorerNodeIds.has(node.id) : neighborhood.size > 0 && !neighborhood.has(node.id),
          lint: lintByNode?.get(node.id) ?? [],
        },
        selected: dockSelection && groupSelection !== null ? groupSelection.includes(node.id) : selection?.kind === "node" && selection.id === node.id,
      })),
    [nodes, layout, selection, bottleneckStationId, followed, lintByNode, explorerNodeIds, neighborhood, namingNewComponent, onRenameNode, onInspectNode, dockSelection, canConnect, groupSelection],
  );

  /**
   * The tier each node belongs to.
   *
   * A tier is a property of the document (the node's kind), not of where a card happens to sit, so this
   * is derived from the document rather than read from the dragged positions. The positions themselves
   * stay the editor's, which is what makes a manual drag win.
   */
  const compositionGroups = useMemo(() => COMPOSITION_AREAS.map(area => ({ area, ids: nodes.filter(node => compositionArea(node) === area).map(node => node.id) })), [nodes]);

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
   * the walk ends. Overview zoom is raised to 1× so the focused card is readable; larger user zoom is
   * retained. Stepping keeps this readable scale, and exiting restores the original pan and zoom.
   *
   * A pan is a viewport change, not a document change, and it never re-enters the node list, so no card is
   * re-measured for it.
   */
  const savedViewportRef = useRef<Viewport | null>(null);
  useEffect(() => {
    const positionPresented = () => {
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
          const size = savedPresentationSizeRef.current;
          if (size !== null) restoredPresentationRef.current = { viewport: saved, size };
          savedPresentationSizeRef.current = null;
          applyViewport(saved, duration);
        }
        return;
      }

      const rect = hostRef.current?.getBoundingClientRect();
      const node = instance.getNode(presentedNodeId);
      if (rect === undefined || node === undefined) {
        return;
      }
      if (savedViewportRef.current === null) {
        restoredPresentationRef.current = null;
        savedViewportRef.current = instance.getViewport();
        savedPresentationSizeRef.current = observedCanvasSizeRef.current;
      }
      const viewport = instance.getViewport();
      const zoom = Math.max(1, viewport.zoom);
      const width = node.measured?.width ?? NODE_WIDTH;
      const height = node.measured?.height ?? NODE_HEIGHT;
      const centre = { x: node.position.x + width / 2, y: node.position.y + height / 2 };
      const panel = hostRef.current?.closest(".app")?.querySelector(".present")?.getBoundingClientRect();
      const lowerEdge = Math.min(rect.bottom, panel === undefined ? rect.bottom : panel.top - 16);
      const screenCentreY = Math.max(height * zoom / 2 + 8,
        Math.min(rect.height * PRESENTED_VIEWPORT_SHARE, lowerEdge - rect.top - height * zoom / 2 - 8));
      applyViewport(
        {
          x: rect.width / 2 - centre.x * zoom,
          // Above the presentation card, at a readable scale.
          y: screenCentreY - centre.y * zoom,
          zoom,
        },
        duration,
      );
    };
    applyPresentationRef.current = presentedNodeId === null ? null : positionPresented;
    positionPresented();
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
      if (!isRequestRelationship(edge.relationship)) continue;
      const from = layout[edge.source];
      const to = layout[edge.target];
      if (from === undefined || to === undefined) {
        continue;
      }
      const { from: trafficFrom, to: trafficTo } = flowEndpoints(edge);
      if (drawn.has(`${trafficFrom}->${trafficTo}`)) continue;
      const points = orthogonalPoints(
        { x: from.x + NODE_WIDTH, y: from.y + NODE_HEIGHT / 2 },
        { x: to.x, y: to.y + NODE_HEIGHT / 2 },
        routes.get(edge.id) ?? { usesChannel: false, channelY: 0, stub: 0 },
      );
      drawn.set(`${trafficFrom}->${trafficTo}`, flowPolyline(edge, points));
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
          quietLabels: dockSelection,
          focused: explorerEdgeIds.has(edge.id) || (dockSelection && groupSelection !== null ? groupSelection.includes(edge.source) || groupSelection.includes(edge.target) : false) || ((!dockSelection || groupSelection === null) && selection?.kind === "node" && (selection.id === edge.source || selection.id === edge.target)),
          contextMuted: followed === null && (dockSelection && groupSelection !== null ? groupSelection.length > 0 && !groupSelection.includes(edge.source) && !groupSelection.includes(edge.target) : explorerEdgeIds.size > 0
            ? !explorerEdgeIds.has(edge.id)
            : selection !== null && (selection.kind === "node"
              ? selection.id !== edge.source && selection.id !== edge.target
              : selection.id !== edge.id)),
          dimmed: followed === null ? false : !(followed.has(edge.source) && followed.has(edge.target)),
        } satisfies GraphEdgeRoute,
      })),
    [edges, routes, selection, followed, explorerEdgeIds, dockSelection, groupSelection],
  );

  /**
   * The `T` key's reader: the request nearest where the pointer last was.
   *
   * It is a ref rather than state so the answer is always the current frame's, and it hit-tests with the
   * same function the click uses, so `T` and a click can never disagree about which dot is nearest.
   *
   * The radius is the click's, not the key's. Requiring a dot within 14px of the pointer made `T` a key
   * that silently did nothing whenever the pointer happened to be a card's width from a dot — and a
   * keyboard reader has no pointer at all. So the radius is tried first, and when it finds nothing the
   * key answers with the nearest dot there is, measured from the pointer (or from the middle of the canvas
   * when the pointer has never been over it). That is what the key says it does: follow the nearest.
   */
  useEffect(() => {
    if (nearestRequestRef === undefined) {
      return;
    }
    nearestRequestRef.current = () => {
      const instance = instanceRef.current;
      if (instance === null || traffic === null) {
        return null;
      }
      const pointer = pointerRef.current;
      const rect = hostRef.current?.getBoundingClientRect();
      const origin =
        pointer ??
        (rect === undefined ? null : { x: rect.x + (rect.width + (dockSelection && libraryOpenRef.current && rect.width > 700 ? 280 : 0)) / 2, y: rect.y + rect.height / 2 });
      if (origin === null) {
        return null;
      }
      const flow = instance.screenToFlowPosition(origin);
      const radius = PICK_RADIUS_PX / Math.max(0.15, instance.getZoom());
      const near = particleAtPoint(traffic.frame, layout, hopRoutes, flow, radius, traffic.reducedMotion);
      if (near !== null) {
        return near.request;
      }
      return nearestParticleRequest(traffic.frame, layout, hopRoutes, flow, traffic.reducedMotion);
    };
  }, [hopRoutes, layout, nearestRequestRef, traffic]);

  const minimapColour = (node: FlowNode) => {
    const kind = (node.data as { kind?: string }).kind ?? "";
    return kind === "" ? "var(--color-border-strong)" : `var(${kindColorVar(kind as NodeKind)})`;
  };

  const pickWire = (event: { clientX: number; clientY: number }, id: string) => {
    const instance = instanceRef.current;
    if (!dockSelection || instance === null) { onSelect({ kind: "edge", id }); return; }
    const at = instance.screenToFlowPosition({ x: event.clientX, y: event.clientY });
    const tolerance = 6 / instance.getViewport().zoom;
    const candidates = edges.filter(edge => {
      const source = layout[edge.source], target = layout[edge.target], route = routes.get(edge.id);
      if (source === undefined || target === undefined || route === undefined) return false;
      const points = orthogonalPoints({ x: source.x + NODE_WIDTH, y: source.y + NODE_HEIGHT / 2 },
        { x: target.x, y: target.y + NODE_HEIGHT / 2 }, route);
      return points.some((point, index) => {
        const next = points[index + 1];
        if (next === undefined) return false;
        const x = Math.max(Math.min(point.x, next.x), Math.min(at.x, Math.max(point.x, next.x)));
        const y = Math.max(Math.min(point.y, next.y), Math.min(at.y, Math.max(point.y, next.y)));
        return Math.hypot(at.x - x, at.y - y) <= tolerance;
      });
    });
    if (candidates.length < 2) { setWirePicker(null); onSelect({ kind: "edge", id }); return; }
    setWirePicker({ ids: candidates.map(edge => edge.id), restoreId: id,
      x: Math.min(event.clientX + 12, Math.max(8, window.innerWidth - 328)),
      y: Math.min(event.clientY + 12, Math.max(8, window.innerHeight - 300)) });
  };

  return (
    <div
      className="canvas-host"
      data-testid="canvas-host"
      onPointerDownCapture={event => {
        if (dockSelection && event.shiftKey && event.target instanceof Element && event.target.closest(".react-flow__node")) shiftSelectionRef.current = groupSelection ?? (selection?.kind === "node" ? [selection.id] : []);
        else shiftSelectionRef.current = null;
      }}
      onKeyDownCapture={(event) => {
        if (!dockSelection || !(event.target instanceof Element)) return;
        if ((event.key === "Delete" || event.key === "Backspace") && !event.target.closest('input, textarea, select, [contenteditable="true"], button, summary, [role="dialog"], [role="menu"], [role="toolbar"]') && groupSelection !== null && groupSelection.length > 0 && onDeleteNodes !== undefined) {
          event.preventDefault(); event.stopPropagation(); onDeleteNodes(groupSelection); setGroupSelection(null); return;
        }
        if (drawingTool === "select" && !event.metaKey && !event.ctrlKey && !event.altKey && !event.target.closest('input, textarea, select, [contenteditable="true"], [role="dialog"], [role="menu"], .drawing-tools, .group-tools')) {
          const direction = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[event.key];
          const ids = groupSelection ?? (selection?.kind === "node" ? [selection.id] : []);
          if (direction !== undefined && ids.length > 0) {
            event.preventDefault(); event.stopPropagation();
            const distance = event.shiftKey ? 64 : 16;
            const positions = Object.fromEntries(ids.flatMap(id => layout[id] === undefined ? [] : [[id, { x: layout[id]!.x + direction[0]! * distance, y: layout[id]!.y + direction[1]! * distance }]]));
            if (ids.length > 1 && onMoveNodes !== undefined) onMoveNodes(positions);
            else ids.forEach(id => { if (positions[id] !== undefined) onMoveNode(id, positions[id]!); });
            return;
          }
        }
        const edge = (event.target as Element).closest(".react-flow__edge");
        const id = edge?.getAttribute("data-id");
        if (id !== null && id !== undefined && (event.key === "Enter" || event.key === " ")) {
          event.preventDefault(); event.stopPropagation(); onSelect({ kind: "edge", id }); closeWirePicker(id);
        }
      }}
      /*
       * Lets the canvas's own empty state or the presentation spotlight take precedence over the run
       * overlay, which is a sibling: two prompts over the bottom of the canvas is one too many, and a
       * "run simulation" button on a document with no components is an affordance that cannot work.
       */
      data-drawing-tool={dockSelection ? drawingTool : undefined}
      data-document={nodes.length === 0 ? "empty" : "loaded"}
      data-connection-view={dockSelection && showAllLinks ? "all" : "context"}
      data-links={(needsReadingView() || (dockSelection && edges.length > 24)) && !showAllLinks ? "quiet" : "all"}
      data-presentation={presentedNodeId === null ? undefined : "on"}
      data-explorer={explorer.visible && !inspectorVisible ? "open" : "closed"}
      data-inspector={inspectorVisible ? "open" : "closed"}
    >
      <div className="canvas-workspace">
      <div className="canvas-map">
      {dockSelection && drawingTool === "select" && groupSelection !== null && groupSelection.length > 1 ? <div className="group-tools" role="toolbar" aria-label="Selected components">
        <span>{groupSelection.length} selected</span>
        <button type="button" onClick={focusSelection} title="Focus selection · F">Focus</button>
        <details><summary>Align</summary><div>
          {(["left", "right", "top", "bottom", "distribute-x", "distribute-y"] as const).map(command => <button key={command} type="button" aria-label={{ left: "Align left", right: "Align right", top: "Align top", bottom: "Align bottom", "distribute-x": "Space horizontally", "distribute-y": "Space vertically" }[command]} disabled={command.startsWith("distribute") && groupSelection.length < 3} onClick={event => { onAlign?.(command, groupSelection); event.currentTarget.closest("details")?.removeAttribute("open"); }}>
            {{ left: "Align left", right: "Align right", top: "Align top", bottom: "Align bottom", "distribute-x": "Space horizontally", "distribute-y": "Space vertically" }[command]}
          </button>)}
        </div></details>
        <button type="button" aria-label="Delete selected components" title="Delete selected components" onClick={() => { onDeleteNodes?.(groupSelection); setGroupSelection(null); }}><Icon name="trash" size={14} /></button>
        <button type="button" aria-label="Clear group selection" onClick={() => { setGroupSelection(null); onSelect(null); }}><Icon name="close" size={14} /></button>
      </div> : null}
      {dockSelection ? <DesignTools tool={drawingTool} onTool={setDrawingTool} libraryOpen={libraryOpen} onParts={onOpenPalette} onArrange={onTidy} onUndo={onUndo} onRedo={onRedo} undoAvailable={undoAvailable} redoAvailable={redoAvailable} hasNodes={nodes.length > 0} onFocus={(groupSelection !== null ? groupSelection.length === 0 : selection === null) ? undefined : focusSelection} showAllLinks={showAllLinks} onAllLinks={() => setShowAllLinks(value => !value)} showMinimap={showMapAids} onMinimap={() => setShowMapAids(value => !value)} onConnections={() => { onSelect(null); explorer.setOpen(true); }} onReadingView={needsReadingView() ? applyReadingView : undefined} /> : nodes.length > 0 ? <div className="canvas-toolbar" role="group" aria-label="Canvas controls" data-testid="canvas-toolbar">
      {nodes.length === 0 ? null : (
        <details
          className="canvas-actions"
          ref={actionsRef}
          onToggle={(event) => {
            event.currentTarget.querySelector("summary")?.setAttribute("aria-expanded", String(event.currentTarget.open));
          }}
          onKeyDown={(event) => {
            if (event.key === "Escape") {
              event.preventDefault();
          event.stopPropagation();
              actionsRef.current!.open = false;
              actionsRef.current!.querySelector("summary")?.focus();
            }
          }}
          onBlur={(event) => {
            if (!event.currentTarget.contains(event.relatedTarget)) {
              event.currentTarget.open = false;
            }
          }}
        >
          <summary className="canvas-actions__trigger" role="button" aria-expanded="false" aria-controls="canvas-actions-panel">
            <Icon name="grid" size={14} />
            Canvas tools
            <Icon name="chevronDown" size={13} />
          </summary>
          <div className="canvas-actions__panel" id="canvas-actions-panel" role="group" aria-label="Canvas actions">
            {traffic !== null ? <>
              <Button onClick={() => { if (actionsRef.current) actionsRef.current.open = false; onOpenExamples?.(); }}>Load example</Button>
              <Button icon="plus" onClick={() => { if (actionsRef.current) actionsRef.current.open = false; onOpenPalette?.(); }}>Edit components</Button>
            </> : null}
      {needsReadingView() && presentedNodeId === null ? <>
        <Button size="sm" onClick={applyReadingView}>Read from start</Button>
        <Button size="sm" onClick={onExploreComponents}>Explore components</Button>
      </> : null}
            <Button icon="grid" onClick={() => { actionsRef.current!.open = false; onTidy?.(); }}>Arrange</Button>
      {nodes.length > 0 && needsReadingView() && presentedNodeId === null ? (
        <div className="canvas-map-nav" role="group" aria-label="Map views" data-testid="canvas-map-nav">
          <div className="canvas-map-nav__top">
            <span className="canvas-map-nav__label">System map</span>
            {traffic === null ? <button ref={explorer.triggerRef} type="button" className="canvas-map-nav__explore" aria-expanded={explorer.open} onClick={() => { if (actionsRef.current) actionsRef.current.open = false; onSelect(null); explorer.setOpen(true); }}>Connections</button> : null}
          </div>
          <div className="canvas-map-nav__actions">
          </div>
          <div className="canvas-map-nav__actions">
            <Button size="sm" onClick={() => setShowAllLinks((shown) => !shown)}>
              {showAllLinks ? "Quiet links" : "Show all links"}
            </Button>
          </div>
        </div>
      ) : null}
      <Button size="sm" variant={showMapAids ? "secondary" : "ghost"} aria-pressed={showMapAids} title={showMapAids ? "Hide map aids" : "Show map aids"} onClick={() => setShowMapAids((shown) => !shown)}>
        Minimap &amp; zoom
      </Button>
          </div>
        </details>
      )}
      {traffic !== null ? null : <Button icon="plus" onClick={onOpenPalette}>Add component</Button>}
      <Button size="sm" onClick={() => fitViewRef.current?.()}>Whole map</Button>

      </div> : null}
      <div className="canvas-surface" data-testid="canvas-surface" ref={hostRef} tabIndex={-1}
        onDoubleClickCapture={event => {
          if (!dockSelection || drawingTool !== "select" || onPlaceNode === undefined || !(event.target instanceof Element) || !event.target.classList.contains("react-flow__pane")) return;
          const rect = hostRef.current?.getBoundingClientRect();
          const instance = instanceRef.current;
          if (rect === undefined || instance === null) return;
          event.preventDefault(); event.stopPropagation();
          const at = instance.screenToFlowPosition({ x: event.clientX, y: event.clientY });
          setQuickAdd({ x: Math.max(8, Math.min(rect.width - 268, event.clientX - rect.x)), y: Math.max(8, Math.min(rect.height - 366, event.clientY - rect.y)), point: { x: at.x - NODE_WIDTH / 2, y: at.y - NODE_HEIGHT / 2 } });
        }}
        onDragOver={(event) => { if (dockSelection && event.dataTransfer.types.includes("application/azmuth-component")) { event.preventDefault(); event.dataTransfer.dropEffect = "copy"; } }}
        onDrop={(event) => {
          if (!dockSelection) return;
          const kind = event.dataTransfer.getData("application/azmuth-component");
          const known = NODE_FAMILIES.flatMap(family => FAMILY_MEMBERS[family]);
          if (!known.includes(kind as NodeKind) || instanceRef.current === null) return;
          event.preventDefault();
          const point = instanceRef.current.screenToFlowPosition({ x: event.clientX, y: event.clientY });
          onPlaceNode?.(kind as NodeKind, { x: point.x - NODE_WIDTH / 2, y: point.y - NODE_HEIGHT / 2 });
        }}>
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

      <CanvasFlow
        nodes={flowNodes}
        edges={flowEdges}
        nodeTypes={nodeTypes}
        edgeTypes={edgeTypes}
        minZoom={CANVAS_MIN_ZOOM}
        maxZoom={CANVAS_MAX_ZOOM}
        nodesConnectable={!dockSelection || drawingTool === "select"}
        elementsSelectable={!dockSelection || drawingTool === "select"}
        connectionLineType={dockSelection ? ConnectionLineType.SmoothStep : ConnectionLineType.Bezier}
        connectionLineStyle={dockSelection ? { stroke: "var(--color-accent)", strokeWidth: 2 } : undefined}
        isValidConnection={connection => connection.source !== null && connection.target !== null && connection.source !== connection.target && (canConnect?.(connection.source, connection.target) ?? true)}
        deleteKeyCode={null}
        // A drawing surface without these reads as unfinished; all of them are view state.
        snapToGrid={false}
        snapGrid={SNAP_GRID as unknown as [number, number]}
        selectionOnDrag={!dockSelection || drawingTool === "select"}
        nodesDraggable={!dockSelection || drawingTool === "select"}
        panOnDrag={dockSelection && drawingTool === "select" ? [1, 2] : [0, 1, 2]}
        selectionKeyCode="Shift"
        panOnScroll
        zoomOnDoubleClick={false}
        multiSelectionKeyCode="Shift"
        onNodesChange={changes => {
          if (!dockSelection || shiftSelectionRef.current !== null || !changes.some(change => change.type === "select")) return;
          setGroupSelection(before => {
            const next = new Set(before ?? (selection?.kind === "node" ? [selection.id] : []));
            for (const change of changes) if (change.type === "select") { if (change.selected) next.add(change.id); else next.delete(change.id); }
            return [...next];
          });
        }}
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
              x: rect.x + (rect.width + (dockSelection && libraryOpenRef.current && rect.width > 700 ? 280 : 0)) / 2,
              y: rect.y + rect.height / 2,
            });
            const inset = dockSelection && libraryOpenRef.current && rect.width > 700 ? 280 : 0;
            const corner = instance.screenToFlowPosition({ x: rect.x + inset + 16, y: rect.y + 16 });
            const far = instance.screenToFlowPosition({ x: rect.right - 16, y: rect.bottom - 100 });
            return {
              bounds: { left: corner.x, top: corner.y, right: far.x, bottom: far.y },
              x: Math.round(centre.x - NODE_WIDTH / 2),
              y: Math.round(centre.y - NODE_HEIGHT / 2),
            };
          };
          fitViewRef.current = () => {
            applyFitRef.current?.();
          };
          entryViewRef.current = () => {
            applyEntryViewRef.current?.();
          };
        }}
        // A move the canvas made itself is not the reader moving the view; see `applyViewport`. React Flow
        // reports a programmatic `setViewport`/`setCenter` with a null event and a gesture with a real one.
        onMove={(event, viewport) => {
          if (event === null || programmaticMovesRef.current > 0) {
            return;
          }
          const applied = lastAppliedViewportRef.current;
          if (
            applied !== null &&
            Math.abs(applied.zoom - viewport.zoom) < 1e-4 &&
            Math.abs(applied.x - viewport.x) < 0.5 &&
            Math.abs(applied.y - viewport.y) < 0.5
          ) {
            return;
          }
          setWirePicker(null);
          userMovedViewportRef.current = true;
        }}
        onNodeMouseEnter={(_event, node) => { showNeighbourhood(node.id); }}
        onNodeMouseLeave={clearNeighbourhood}
        onNodeClick={(event, node) => {
          if (dockSelection && drawingTool === "pan") return;
          if (dockSelection && event.shiftKey) {
            const ids = new Set(shiftSelectionRef.current ?? groupSelection ?? (selection?.kind === "node" ? [selection.id] : []));
            if (ids.has(node.id)) ids.delete(node.id); else ids.add(node.id);
            setGroupSelection([...ids]); setWirePicker(null); queueMicrotask(() => { shiftSelectionRef.current = null; }); return;
          }
          setGroupSelection(null); setWirePicker(null); onSelect({ kind: "node", id: node.id });
        }}
        onEdgeClick={(event, edge) => { if (!dockSelection || drawingTool === "select") pickWire(event, edge.id); }}
        onEdgeDoubleClick={(_event, edge) => { if (wirePicker === null && (!dockSelection || drawingTool === "select")) onInspectEdge?.(edge.id); }}
        onPaneMouseMove={(event) => {
          pointerRef.current = { x: event.clientX, y: event.clientY };
        }}
        onPaneClick={(event) => {
          if (dockSelection && drawingTool === "pan") return;
          setGroupSelection(null);
          setMenu(null);
          setWirePicker(null);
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
        onNodeDragStop={(_event, node, moved) => {
          if (moved.length > 1 && onMoveNodes !== undefined) onMoveNodes(Object.fromEntries(moved.map(item => [item.id, { x: item.position.x, y: item.position.y }])));
          else onMoveNode(node.id, { x: node.position.x, y: node.position.y });
        }}
        onSelectionDragStop={(_event, moved) => {
          const positions = Object.fromEntries(moved.map(item => [item.id, { x: item.position.x, y: item.position.y }]));
          if (onMoveNodes !== undefined) onMoveNodes(positions);
          else moved.forEach(item => onMoveNode(item.id, item.position));
        }}
        onConnectEnd={(event, connection) => {
          if (!dockSelection || drawingTool !== "select" || onExtend === undefined || connection.isValid || connection.fromHandle === null || connection.fromNode === null || event.type === "touchcancel") return;
          const release = "changedTouches" in event ? event.changedTouches[0] : event;
          if (release === undefined || !Number.isFinite(release.clientX) || !Number.isFinite(release.clientY)) return;
          const target = document.elementFromPoint(release.clientX, release.clientY);
          if (target === null || !target.classList.contains("react-flow__pane")) return;
          const rect = hostRef.current?.getBoundingClientRect();
          if (rect === undefined || instanceRef.current === null) return;
          const at = instanceRef.current.screenToFlowPosition({ x: release.clientX, y: release.clientY });
          setQuickAdd({ x: Math.max(8, Math.min(rect.width - 268, release.clientX - rect.x)), y: Math.max(8, Math.min(rect.height - 366, release.clientY - rect.y)), point: { x: at.x - NODE_WIDTH / 2, y: at.y - NODE_HEIGHT / 2 }, source: connection.fromNode.id, reverse: connection.fromHandle.type === "target" });
        }}
        onConnect={(connection: Connection) => {
          if (connection.source !== null && connection.target !== null) {
            onConnect(connection.source, connection.target);
          }
        }}
      >
        {dockSelection && quickAdd?.source !== undefined && layout[quickAdd.source] !== undefined ? <ViewportPortal>
          <svg className="flow-extension-preview" width="1" height="1" aria-hidden="true">
            <path markerStart={quickAdd.reverse ? "url(#azmuth-hld-arrow)" : undefined} markerEnd={quickAdd.reverse ? undefined : "url(#azmuth-hld-arrow)"} d={(() => {
              const at = layout[quickAdd.source]!;
              const x1 = at.x + (quickAdd.reverse ? 0 : NODE_WIDTH), y1 = at.y + NODE_HEIGHT / 2;
              const x2 = quickAdd.point.x + (quickAdd.reverse ? NODE_WIDTH : 0), y2 = quickAdd.point.y + NODE_HEIGHT / 2;
              const bend = Math.max(60, Math.abs(x2 - x1) / 2), direction = quickAdd.reverse ? -1 : 1;
              return `M${x1},${y1} C${x1 + direction * bend},${y1} ${x2 - direction * bend},${y2} ${x2},${y2}`;
            })()} />
            <rect x={quickAdd.point.x} y={quickAdd.point.y} width={NODE_WIDTH} height={NODE_HEIGHT} rx="12" />
          </svg>
        </ViewportPortal> : null}
        {dockSelection ? null : <ViewportPortal>
          <GroupDecorations>
            {compositionGroups.map(({ area, ids }) => {
              const points = ids.flatMap((id) => layout[id] === undefined ? [] : [layout[id]!]);
              const first = nodes.find((node) => node.id === ids[0]);
              if (points.length === 0 || first === undefined) return null;
              const left = Math.min(...points.map((p) => p.x)), top = Math.min(...points.map((p) => p.y));
              const right = Math.max(...points.map((p) => p.x)) + NODE_WIDTH;
              const bottom = Math.max(...points.map((p) => p.y)) + NODE_HEIGHT;
              // Manual positions can make an area envelope span unrelated cards.
              // Omit that decoration until clear; never rearrange the user's layout.
              const family = area;
              const containsForeignCard = nodes.some((node) => {
                const point = layout[node.id];
                return point !== undefined && compositionArea(node) !== family
                  && point.x < right + 16 && point.x + NODE_WIDTH > left - 16
                  && point.y < bottom + 16 && point.y + NODE_HEIGHT > top - GROUP_TOP_INSET;
              });
              if (containsForeignCard) return null;
              return <div key={area} className="canvas-group" style={{ left: left - 16, top: top - GROUP_TOP_INSET, width: right - left + 32, height: bottom - top + GROUP_TOP_INSET + 16 }}>
                <span>{COMPOSITION_LABELS[area]}</span>
              </div>;
            })}
          </GroupDecorations>
        </ViewportPortal>}
        {!dockSelection && showMapAids && nodes.length > 0 ? <Controls showInteractive={false} position="bottom-left" /> : null}
        {nodes.length > 0 && showMapAids ? <MiniMap
          position="bottom-right"
          style={{ width: 180, height: 120, margin: "var(--space-3)" }}
          pannable
          zoomable
          nodeColor={minimapColour}
          nodeStrokeWidth={2}
          bgColor="var(--color-surface)"
          maskColor="var(--color-map-mask)"
          maskStrokeColor="var(--color-map-viewport)"
          maskStrokeWidth={1}
          ariaLabel="System map"
        /> : null}
        {traffic === null ? null : <FlowReplay layout={layout} hopRoutes={hopRoutes} nodes={nodes} />}
        {traffic === null || traffic.flowReplay ? null : (
          <TrafficCanvas
            frame={traffic.frame}
            layout={layout}
            hopRoutes={hopRoutes}
            hostRef={hostRef}
            reducedMotion={traffic.reducedMotion}
            selectedStationId={traffic.selectedStationId}
            pressure={traffic.pressure}
            pathStationIds={traffic.pathStationIds}
            followedRequest={traffic.followedRequest}
            followStationId={traffic.followStationId}
            handoffs={traffic.handoffs}
          />
        )}
        {dockSelection ? <ViewportTools onFit={applyFit} /> : null}
        <CameraFollow stationId={traffic?.followStationId ?? null} layout={layout} />

      </CanvasFlow>


      {dockSelection && quickAdd !== null ? <QuickAdd reverse={quickAdd.reverse} sourceName={nodes.find(node => node.id === quickAdd.source)?.label} x={quickAdd.x} y={quickAdd.y} onClose={closeQuickAdd} allowed={kind => { const source = nodes.find(node => node.id === quickAdd.source); return source === undefined || (quickAdd.reverse ? allowedRelationships(kind, source.kind) : allowedRelationships(source.kind, kind)).length > 0; }} onAdd={kind => { if (quickAdd.source !== undefined) onExtend?.(quickAdd.source, kind, quickAdd.point, quickAdd.reverse); else onPlaceNode?.(kind, quickAdd.point); closeQuickAdd(); }} /> : null}
      {wirePicker === null ? null : <div ref={wirePickerRef} className="wire-picker nodrag nopan" role="dialog" aria-label="Choose connection"
        style={{ left: wirePicker.x, top: wirePicker.y }} onKeyDown={(event) => {
          if (event.key === "Escape") { event.preventDefault(); event.stopPropagation(); closeWirePicker(wirePicker.restoreId); }
        }}>
        <div className="wire-picker__head"><span>Choose connection</span><button type="button" aria-label="Close connection chooser" onClick={() => closeWirePicker(wirePicker.restoreId)}>×</button></div>
        <div className="wire-picker__list">{wirePicker.ids.map(id => {
          const edge = edges.find(candidate => candidate.id === id);
          if (edge === undefined) return null;
          const source = nodes.find(node => node.id === edge.source)?.label ?? edge.source;
          const target = nodes.find(node => node.id === edge.target)?.label ?? edge.target;
          return <button key={id} type="button" onClick={() => { if (onInspectEdge !== undefined) onInspectEdge(id); else onSelect({ kind: "edge", id }); closeWirePicker(id); }}>
            <span>{source} → {target}</span><small>{relationshipLabel(edge.relationship)}</small>
          </button>;
        })}</div>
      </div>}
      {menu === null ? null : (
        <div
          ref={contextMenuRef}
          className="canvas-menu"
          role="menu"
          aria-label={menu.kind === "node" ? "Component actions" : "Canvas actions"}
          onKeyDown={event => {
            event.stopPropagation();
            if (event.key === "Escape") { event.preventDefault(); setMenu(null); hostRef.current?.focus({ preventScroll: true }); }
            if (event.key === "Tab") setMenu(null);
            const items = [...event.currentTarget.querySelectorAll<HTMLButtonElement>('[role="menuitem"]:not(:disabled)')];
            const index = items.indexOf(document.activeElement as HTMLButtonElement);
            if (["ArrowDown", "ArrowUp", "Home", "End"].includes(event.key) && items.length > 0) {
              event.preventDefault();
              const next = event.key === "Home" ? 0 : event.key === "End" ? items.length - 1 : (index + (event.key === "ArrowDown" ? 1 : -1) + items.length) % items.length;
              items[next]?.focus();
            }
          }}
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
                <Icon name="cursor" size={13} /> Select component
              </button>
              <button
                type="button"
                role="menuitem"
                data-testid="canvas-menu-delete"
                onClick={() => {
                  onDeleteSelection?.({ kind: "node", id: menu.id });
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
                  if (dockSelection && onPlaceNode !== undefined && instanceRef.current !== null) {
                    const rect = hostRef.current?.getBoundingClientRect();
                    if (rect !== undefined) {
                      const at = instanceRef.current.screenToFlowPosition({ x: rect.x + menu.x, y: rect.y + menu.y });
                      setQuickAdd({ x: Math.max(8, Math.min(rect.width - 268, menu.x)), y: Math.max(8, Math.min(rect.height - 366, menu.y)), point: { x: at.x - NODE_WIDTH / 2, y: at.y - NODE_HEIGHT / 2 } });
                    }
                  } else onOpenPalette();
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

      {overlapPairs > 0 ? (
        <div className="canvas-overlap-hint" role="status" data-testid="canvas-overlap-hint">
          <Icon name="info" size={14} />
          <span>{overlapPairs === 1 ? "Two components overlap." : `${String(overlapPairs)} component pairs overlap.`} Move them apart or try Arrange.</span>
          {onTidy === undefined ? null : <Button icon="grid" onClick={onTidy}>Arrange</Button>}
        </div>
      ) : null}
      {nodes.length === 0 ? (
        <div className="canvas-host__empty">{home}</div>
      ) : null}
      </div>
      </div>
      {inspectorVisible ? <div className="design-inspector" data-testid="design-inspector">{selectionOverlay}</div> : explorer.visible ? (
        <ConnectionExplorer
          nodes={nodes}
          edges={edges}
          startId={explorer.startId}
          endId={explorer.endId}
          path={explorer.path}
          onStart={explorer.setStart}
          onEnd={explorer.setEnd}
          onClose={explorer.close}
          onPick={(id) => {
            onSelect({ kind: "node", id });
            const point = layout[id];
            const host = hostRef.current;
            const instance = instanceRef.current;
            if (point !== undefined && host !== null && instance !== null) {
              const zoom = Math.max(1, instance.getViewport().zoom);
              setWirePicker(null);
              userMovedViewportRef.current = true;
              applyViewport({
                x: host.clientWidth * 0.5 - (point.x + NODE_WIDTH / 2) * zoom,
                y: host.clientHeight * 0.4 - (point.y + NODE_HEIGHT / 2) * zoom,
                zoom,
              });
            }
            explorer.close();
          }}
        />
      ) : null}

      </div>
    </div>
  );
}

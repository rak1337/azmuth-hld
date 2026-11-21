import { vacantCardPosition, type PlacementAnchor } from "./graph/placement";
/**
 * The workbench.
 *
 * UI-005 reorganises the surface around one object: **a request**. The canvas is the stage, and one bar
 * is the whole chrome. Everything else is a lens:
 *
 * - **Trace** follows one request. Clicking near a moving dot selects it, everything off its path fades to
 *   4%, and its ribbon — hollow waiting, solid service — is one row at the bottom of the canvas. At or
 *   below 0.5x playback walks its hops and dwells at each one, which is what "slowing down" is for.
 * - **Pressure** draws waiting as chip stacks that grow and puts one sentence in the largest type on the
 *   screen, naming the binding constraint, with three lines under it: what the queue did, what the
 *   capacity response projects would help, and what it shows would not.
 * - **Levers** puts a capacity handle on the selected station's own card; the run re-simulates under the
 *   playhead and the previous run's stack stays as the ghost it is read against.
 *
 * Three things this surface deliberately keeps apart, as the previous rebuilds did:
 *
 * - Rust owns validation. The example and the reference architectures are submitted to the authoritative
 *   validator before they are applied, and an unreachable validator is never acceptance.
 * - View state (layout, selection, theme, toasts, playback, which request is followed) never enters the
 *   contract document.
 * - The simulation is the engine's. The document is the only input to a run; the playhead is UI state and
 *   never re-enters the engine.
 */

import { useCallback, useEffect, useMemo, useReducer, useRef, useState } from "react";

import { browserDownload } from "./export/download";
import { ciCheckFile, ciCheckFilename } from "./review/ciCheck";
import { importFile } from "./review/imports";
import { loadTargets } from "./review/targets";
import { ReviewPanel } from "./review/ReviewPanel";
import type { Graph, NodeId, NodeKind, Relationship } from "@azmuth-hld/contracts";
import { Drawer, Icon, ToastViewport, useToasts } from "@azmuth-hld/ui";

import { CausalTimeline } from "./sim/CausalTimeline";
import { RunPanel } from "./sim/settings/RunPanel";

import { EXPORT_LABELS } from "./export";

import { Bar } from "./components/Bar";
import { Canvas, type AlignCommand, type CanvasTraffic } from "./components/Canvas";
import { ComponentLibrary } from "./components/ComponentLibrary";
import { CommandPalette, type PaletteCommand } from "./components/CommandPalette";
import { DiagnosticsDrawer } from "./components/DiagnosticsDrawer";
import { Inspector } from "./components/Inspector";
import { ShortcutSheet } from "./components/ShortcutSheet";
import { type ValidationState } from "./components/StatusBar";
import { exampleGraph, EXAMPLE_GRAPH_LABEL } from "./graph/example";
import { EXPORT_NOTES, EXPORT_ORDER, useWorkbenchTools } from "./tools/useWorkbenchTools";
import { takeLabHandoff } from "./app/handoff";
import { keepLabEditor, keepLabMode, keptLabEditor, keptLabMode } from "./app/labMemory";
import { hrefFor, switchPlace, useRoute } from "./app/route";
import { LESSONS } from "./learn/lessons";
import { LearnApp } from "./learn/LearnApp";
import { useWorkbenchKeys } from "./tools/useWorkbenchKeys";
import { layeredLayout } from "./graph/layout";
import { lintDocument } from "./graph/lint";
import {
  CONTRACT_LIMITS,
  createEditorState,
  createEmptyEditorState,
  createSeededGraph,
  findEdge,
  findNode,
  layoutForNodes,
  toGraph,
  type EdgeBehaviorInput,
  type EditorState,
  type NodeConfigurationInput,
  type Point,
  type Selection,
} from "./graph/model";
import { loadStoredGraph, saveGraph } from "./graph/persistence";
import { canRedo, canUndo, editorReducer, MAX_HISTORY, relationshipForPair, edgeAddRefusal } from "./graph/reducer";
import { isRelationshipAllowed } from "./graph/matrix";
import { summariseErrors, validateWithDomain } from "./graph/validation";
import { PressureHeadline } from "./sim/PressureHeadline";
import { PresentationMode } from "./presentation/PresentationMode";
import { Ribbon } from "./components/Ribbon";
import { Levers } from "./sim/Levers";
import { RunStory } from "./sim/RunStory";
import { AtlasHome } from "./atlas/AtlasHome";
import type { AtlasSystem, Journey } from "./atlas/journeys";
import { SelectionOverlay } from "./sim/SelectionOverlay";
import { SimulationOverlay } from "./sim/SimulationOverlay";
import { SimulationProvider, useSimulation } from "./sim/SimulationProvider";
import { defaultRunSettings, type RunSettings } from "./sim/runInputs";
import { StationDrilldown } from "./sim/StationDrilldown";
import { LENSES } from "./sim/playback";
import { recentHandoffs } from "./sim/frame";
import { applyTheme } from "./theme";
import { INITIAL_SURFACE, libraryVisible, surfaceReducer, type ViewMode } from "./workbench/surface";

/** Reads `?benchmark=<n>`, the opt-in rendering-scale seed. Never a default. */
function benchmarkNodeCount(search: string): number | null {
  const raw = new URLSearchParams(search).get("benchmark");
  if (raw === null) {
    return null;
  }
  const count = Number.parseInt(raw, 10);
  return Number.isFinite(count) && count > 0 ? Math.min(count, CONTRACT_LIMITS.max_nodes) : null;
}

/** Initial editor state: empty, or the deterministic benchmark seed when the query asks for one. */
function seedEditorState(): EditorState {
  const count = benchmarkNodeCount(window.location.search);
  if (count !== null) return createEditorState(createSeededGraph(count));
  const retained = import.meta.hot?.data?.editorState as EditorState | undefined;
  if (retained !== undefined) return retained;
  // Back from Learn: the drawing is where the reader left it.
  return keptLabEditor() ?? createEmptyEditorState();
}

/** The workbench application. */
export function App() {
  const route = useRoute();
  // The Lab unmounts while the course is open, so its keyboard shortcuts never fire on a lesson.
  if (route.kind !== "lab") return <LearnApp route={route} />;
  return <SimulationProviderBridge />;
}

/**
 * The provider needs the document, and the document lives in the editor reducer, so the two are wired
 * here: one wrapper reads the document the editor holds and hands it to the provider, which then owns
 * the run, the frame and the transport for everything below it.
 */
function SimulationProviderBridge() {
  const [editorDocument, setEditorDocument] = useState<Graph | null>(null);

  const handleDocument = useCallback((document: Graph) => {
    setEditorDocument(document);
  }, []);

  return (
    <SimulationProvider document={editorDocument ?? emptyDocument()}>
      <Workbench onDocumentChange={handleDocument} />
    </SimulationProvider>
  );
}

/** The document the provider sees before the editor has reported one. Nothing can run against it. */
function emptyDocument(): Graph {
  return {
    schema_version: "0.3.0",
    graph_id: "graph-empty",
    revision: "rev-0000",
    nodes: [],
    edges: [],
    provenance: {},
  };
}

/** The workbench surface. Everything below the provider. */
/** Wall-clock milliseconds a reported handoff stays visible as a pulse along its wire. */
const HANDOFF_PULSE_MS = 700;

function Workbench({ onDocumentChange }: { readonly onDocumentChange: (document: Graph) => void }) {
  const { toasts, push, dismiss } = useToasts();
  const [editor, dispatch] = useReducer(editorReducer, undefined, seedEditorState);
  // HMR retains an active drawing; a fresh page always starts empty.
  useEffect(() => {
    if (import.meta.hot?.data !== undefined) import.meta.hot.data.editorState = editor;
    keepLabEditor(editor);
  }, [editor]);
  const [validation, setValidation] = useState<ValidationState>({ kind: "unchecked" });
  const [pendingRelationship, setPendingRelationship] = useState<Relationship | null>(null);
  /**
   * Everything around the canvas: the view, the library, the details panel and the one modal sheet.
   * Handlers send what the reader did; `workbench/surface.ts` decides the screen and documents each event.
   */
  const [surface, send] = useReducer(surfaceReducer, INITIAL_SURFACE, (initial) => ({ ...initial, mode: keptLabMode() }));
  useEffect(() => {
    keepLabMode(surface.mode);
  }, [surface.mode]);
  const viewMode = surface.mode;
  const showLibrary = libraryVisible(surface);
  const viewportCentreRef = useRef<(() => PlacementAnchor) | null>(null);
  const fitViewRef = useRef<(() => void) | null>(null);
  const entryViewRef = useRef<(() => void) | null>(null);
  /** The request nearest the pointer, filled in by the canvas as the pointer moves; read by `T`. */
  const nearestRequestRef = useRef<(() => number | null) | null>(null);

  const simulation = useSimulation();
  const {
    frame,
    state: simulationState,
    selectStation,
    setSettings,
    armReplay,
    setSpeed,
    selectRequest,
    setPaletteOpen,
    setShortcutsOpen,
    setLens,
    followSlowest,
    followLongestWaiting,
    pathStationIds,
    following,
    followStop,
    ribbon,
    selectedRequest,
  } = simulation;

  const changeView = useCallback((mode: ViewMode) => { send({ type: "mode", mode }); }, []);
  // However the reader gets back to design, playback stops and the timeline closes with the view.
  const previousViewRef = useRef(viewMode);
  useEffect(() => {
    const left = previousViewRef.current === "simulate" && viewMode === "design";
    previousViewRef.current = viewMode;
    if (!left) return;
    simulation.pause();
    if (simulationState.timelineOpen) simulation.toggleTimeline();
  }, [simulation, simulationState.timelineOpen, viewMode]);

  const document = useMemo(() => toGraph(editor), [editor]);
  /** Which of the three lenses the canvas is showing. */
  const lens = simulationState.lens;

  // The run's only input is the document the editor holds. A new object identity per edit is what makes
  // the provider's debounced re-run fire exactly once per change.
  useEffect(() => {
    onDocumentChange(document);
  }, [document, onDocumentChange]);

  useEffect(() => {
    applyTheme();
  }, []);

  /**
   * Fits the view when the document's *shape* changes — a load, a template, or a component or
   * relationship added or removed — so a freshly loaded graph fills the canvas instead of sitting in one
   * corner of it.
   *
   * Deliberately not keyed on the document object: a rename produces a new document and must not move the
   * viewport under the user, and a manual drag moves cards without a document change and is never
   * re-fitted.
   */
  const fittedShapeRef = useRef<string>("");
  const fittedGraphIdRef = useRef<string>("");
  useEffect(() => {
    const shape = `${document.graph_id}:${String(document.nodes.length)}:${String(document.edges.length)}`;
    if (fittedShapeRef.current === shape) {
      return;
    }
    fittedShapeRef.current = shape;
    const loadedAnotherGraph = fittedGraphIdRef.current !== document.graph_id;
    fittedGraphIdRef.current = document.graph_id;
    if (document.nodes.length === 0 || (!loadedAnotherGraph && (viewMode === "design" || document.nodes.length > 1))) {
      return;
    }
    window.requestAnimationFrame(() => {
      if (loadedAnotherGraph) entryViewRef.current?.();
      else fitViewRef.current?.();
    });
  }, [document, viewMode]);

  // A refusal is the reducer's, but it is reported as a notice rather than replacing the surface.
  useEffect(() => {
    if (editor.notice !== null) {
      push({ tone: "warn", title: "Not changed", message: editor.notice, persistent: true });
      dispatch({ type: "notice/dismiss" });
    }
  }, [editor.notice, push]);

  const selectedNode =
    editor.selection?.kind === "node" ? findNode(editor.document, editor.selection.id) : undefined;
  const selectedEdge =
    editor.selection?.kind === "edge" ? findEdge(editor.document, editor.selection.id) : undefined;

  /** The named design checks, from the document alone. This is the linting the drawing tools ship. */
  const checks = useMemo(() => lintDocument(editor.document), [editor.document]);

  const clearSelection = useCallback(() => {
    send({ type: "details/close" });
    dispatch({ type: "node/select", id: null });
    selectStation(null);
  }, [selectStation]);

  const handleSelect = useCallback(
    (selection: Selection | null) => {
      send({ type: "details/close" });
      if (selection === null) {
        clearSelection();
        return;
      }
      if (selection.kind === "node") {
        dispatch({ type: "node/select", id: selection.id });
        selectStation(selection.id);
      } else {
        dispatch({ type: "edge/select", id: selection.id });
        selectStation(null);
      }
    },
    [clearSelection, selectStation],
  );

  // The drill-down's own selection is mirrored onto the canvas, so opening a component from anywhere
  // highlights it without changing what the overlay edits.
  useEffect(() => {
    const station = simulationState.selectedStationId;
    if (viewMode !== "simulate" || station === null) {
      return;
    }
    if (editor.selection?.kind === "node" && editor.selection.id === station) {
      return;
    }
    dispatch({ type: "node/select", id: station });
  }, [editor.selection, simulationState.selectedStationId, viewMode]);

  // Restore an open inspector for a new report or view, while respecting its close action.
  const inspectorRunRef = useRef({ report: simulation.report, viewMode });
  useEffect(() => {
    const previous = inspectorRunRef.current;
    const newReport = simulation.report !== null && previous.report !== simulation.report;
    const enteredSimulation = previous.viewMode !== viewMode && viewMode === "simulate";
    inspectorRunRef.current = { report: simulation.report, viewMode };
    if ((newReport || enteredSimulation) && viewMode === "simulate" && frame !== null && simulationState.selectedStationId === null && editor.selection?.kind === "node" && frame.stations.some(station => station.id === editor.selection?.id)) {
      selectStation(editor.selection.id);
    }
  }, [editor.selection, frame, selectStation, simulation.report, simulationState.selectedStationId, viewMode]);

  const handleAddNode = useCallback(
    (kind: NodeKind, dropPosition?: Point) => {
      send({ type: "details/close" });
      setPaletteOpen(false);
      const centre = dropPosition ?? viewportCentreRef.current?.();
      // Add near the current view, taking the first free slot instead of covering a card.
      let position = centre;
      if (centre !== undefined && dropPosition === undefined) {
        position = vacantCardPosition(centre, Object.values(editor.layout), viewportCentreRef.current?.().bounds);
      }
      dispatch(position === undefined ? { type: "node/add", kind } : { type: "node/add", kind, position });
    },
    [editor.layout, setPaletteOpen],
  );

  const handleCanConnect = useCallback((source: NodeId, target: NodeId) => {
    const sourceKind = findNode(editor.document, source)?.kind;
    const targetKind = findNode(editor.document, target)?.kind;
    const relationship = pendingRelationship !== null && sourceKind !== undefined && targetKind !== undefined &&
      isRelationshipAllowed(sourceKind, pendingRelationship, targetKind) ? pendingRelationship : relationshipForPair(editor.document, source, target);
    return relationship !== null && edgeAddRefusal(editor.document, source, target, relationship) === null;
  }, [editor.document, pendingRelationship]);

  const handleConnect = useCallback(
    (source: NodeId, target: NodeId) => {
      send({ type: "details/close" });
      // A relationship the user picked in the palette wins, but only where the matrix permits it. The
      // reducer refuses the rest, so the choice can never author an edge the validator would reject.
      const sourceKind = findNode(editor.document, source)?.kind;
      const targetKind = findNode(editor.document, target)?.kind;
      if (
        pendingRelationship !== null &&
        sourceKind !== undefined &&
        targetKind !== undefined &&
        isRelationshipAllowed(sourceKind, pendingRelationship, targetKind)
      ) {
        dispatch({ type: "edge/add", source, target, relationship: pendingRelationship });
        return;
      }
      // Otherwise the relationship is inferred from the generated matrix so a drawn edge is always legal.
      const relationship = relationshipForPair(editor.document, source, target);
      if (relationship === null) {
        dispatch({ type: "edge/add", source, target, relationship: "calls" });
        return;
      }
      dispatch({ type: "edge/add", source, target, relationship });
    },
    [editor.document, pendingRelationship],
  );

  const handleRenameOnCard = useCallback((id: string, label: string) => {
    dispatch({ type: "node/rename", id, label });
  }, []);
  const handleInspectNode = useCallback((id: string) => {
    handleSelect({ kind: "node", id });
    send({ type: "inspect" });
  }, [handleSelect]);

  const handleDeleteSelection = useCallback((selection: Selection | null = editor.selection) => {
    if (selection?.kind === "node") dispatch({ type: "node/delete", id: selection.id });
    else if (selection?.kind === "edge") dispatch({ type: "edge/delete", id: selection.id });
  }, [editor.selection]);

  const handleTidy = useCallback(() => {
    dispatch({ type: "layout/apply", layout: layeredLayout(editor.document.nodes, editor.document.edges) });
    window.requestAnimationFrame(() => fitViewRef.current?.());
  }, [editor.document.nodes, editor.document.edges]);

  const handleResetLayout = useCallback(() => {
    dispatch({ type: "layout/apply", layout: layoutForNodes(editor.document.nodes) });
    window.requestAnimationFrame(() => fitViewRef.current?.());
  }, [editor.document.nodes]);

  /**
   * Align or distribute several selected cards.
   *
   * One `layout/apply` for every card, so a single undo puts them all back. Positions come from the
   * layout the editor holds, not from React Flow's internal selection, so what is written is what the
   * document already had.
   */
  const handleAlign = useCallback(
    (command: AlignCommand, ids: readonly NodeId[]) => {
      const placed = ids
        .map((id) => ({ id, at: editor.layout[id] }))
        .filter((entry): entry is { id: NodeId; at: Point } => entry.at !== undefined);
      if (placed.length < 2) {
        return;
      }
      const xs = placed.map((entry) => entry.at.x);
      const ys = placed.map((entry) => entry.at.y);
      const ordered = [...placed].sort((left, right) => left.at.x - right.at.x);
      const moved: Record<NodeId, Point> = {};
      for (const entry of placed) {
        let at = entry.at;
        switch (command) {
          case "left":
            at = { x: Math.min(...xs), y: entry.at.y };
            break;
          case "right":
            at = { x: Math.max(...xs), y: entry.at.y };
            break;
          case "top":
            at = { x: entry.at.x, y: Math.min(...ys) };
            break;
          case "bottom":
            at = { x: entry.at.x, y: Math.max(...ys) };
            break;
          case "distribute-x": {
            const rank = ordered.findIndex((candidate) => candidate.id === entry.id);
            const step = (Math.max(...xs) - Math.min(...xs)) / Math.max(1, ordered.length - 1);
            at = { x: Math.round(Math.min(...xs) + step * rank), y: entry.at.y };
            break;
          }
          case "distribute-y": {
            const byY = [...placed].sort((left, right) => left.at.y - right.at.y);
            const rank = byY.findIndex((candidate) => candidate.id === entry.id);
            const step = (Math.max(...ys) - Math.min(...ys)) / Math.max(1, placed.length - 1);
            at = { x: entry.at.x, y: Math.round(Math.min(...ys) + step * rank) };
            break;
          }
        }
        moved[entry.id] = at;
      }
      dispatch({ type: "layout/apply", layout: moved });
    },
    [editor.layout],
  );

  /**
   * Run settings travel with a loaded document but live outside the editor's history, so each load
   * records the documents and settings on either side of it. Undo or redo across that load puts the
   * matching settings back; every other undo leaves the settings alone.
   */
  const loadBoundaries = useRef<{ before: Graph; after: Graph | null; settingsBefore: RunSettings; settingsAfter: RunSettings }[]>([]);
  const shownDocument = useRef(editor.document);
  const settingsNow = useRef(simulation.settings);
  settingsNow.current = simulation.settings;
  const loadWithSettings = useCallback(
    (graph: Graph, name: string | undefined, settings: RunSettings) => {
      loadBoundaries.current = [
        ...loadBoundaries.current.slice(-(MAX_HISTORY - 1)),
        { before: shownDocument.current, after: null, settingsBefore: settingsNow.current, settingsAfter: settings },
      ];
      setSettings(settings);
      dispatch({ type: "document/load", graph, name });
    },
    [setSettings],
  );
  useEffect(() => {
    const previous = shownDocument.current;
    const current = editor.document;
    shownDocument.current = current;
    if (previous === current) return;
    const boundaries = loadBoundaries.current;
    const pending = boundaries.at(-1);
    if (pending !== undefined && pending.after === null && pending.before === previous) {
      pending.after = current;
      return;
    }
    for (const boundary of boundaries) {
      if (boundary.after === previous && boundary.before === current) setSettings(boundary.settingsBefore);
      else if (boundary.before === previous && boundary.after === current) setSettings(boundary.settingsAfter);
    }
  }, [editor.document, setSettings]);

  /** Applies a document only when the authoritative validator accepted it. */
  const applyValidated = useCallback(
    async (
      graph: Graph,
      successTitle: string,
      name?: string,
      settings: RunSettings = defaultRunSettings(),
      onApplied?: () => void,
      undoable = false,
    ) => {
      setValidation({ kind: "checking" });
      const verdict = await validateWithDomain(graph);
      if (verdict.kind === "invalid") {
        setValidation({ kind: "invalid", errors: verdict.report.errors.length });
        push({
          tone: "error",
          title: "This system has a problem, so it was not opened",
          message: summariseErrors(verdict.report),
          persistent: true,
        });
        return;
      }
      if (verdict.kind === "unreachable") {
        setValidation({ kind: "unreachable" });
        push({
          tone: "warn",
          title: "Validation unavailable, so nothing was applied",
          message: `${verdict.message}. Semantic rules were not checked.`,
          persistent: true,
          action: {
            label: "Apply unverified",
            run: () => {
              loadWithSettings(graph, name, settings);
              onApplied?.();
              push({ tone: "warn", title: "Opened without a full check", message: "This system may not simulate correctly." });
            },
          },
        });
        return;
      }
      setValidation({ kind: "valid" });
      send({ type: "library/close" });
      loadWithSettings(graph, name, settings);
      onApplied?.();
      push({
        tone: "ok",
        title: successTitle,
        message: `${String(graph.nodes.length)} components, ${String(graph.edges.length)} connections.`,
        // Opening over someone's design is one step in the undo history; say so where they will see it.
        ...(undoable ? { action: { label: "Undo", run: () => { dispatch({ type: "history/undo" }); } } } : {}),
      });
    },
    [push, loadWithSettings],
  );

  const handleLoadExample = useCallback(() => {
    void applyValidated(exampleGraph(), `${EXAMPLE_GRAPH_LABEL} opened`, EXAMPLE_GRAPH_LABEL);
  }, [applyValidated]);

  /**
   * UI-006's export, share and presentation, re-homed into UI-005's surface.
   *
   * The operations live in one hook so the bar's cluster, the command palette's commands and the selection
   * overlay's present control all run the same implementation rather than three that can drift.
   */
  const tools = useWorkbenchTools({
    document: editor.document,
    layout: editor.layout,
    onApply: applyValidated,
    onNotify: push,
  });

  const handleOpenTemplate = useCallback(
    (graph: Graph, label: string) => {
      void applyValidated(graph, `${label} opened`, label);
    },
    [applyValidated],
  );

  /** Opens a system on the question it was picked for: its traffic, the right view, playing from the start. */
  const handleJourney = useCallback(
    (journey: Journey) => {
      void applyValidated(journey.system.graph, journey.question, journey.system.label, journey.settings, () => {
        armReplay();
        setLens(journey.lens);
        // The default window is one model second: at full speed it would be over before anyone could look.
        if (journey.lens !== "flow") setSpeed(0.25);
        send({ type: "mode", mode: "simulate" });
        if (journey.focus !== undefined) handleSelect({ kind: "node", id: journey.focus });
      });
    },
    [applyValidated, armReplay, handleSelect, setLens, setSpeed],
  );

  const handleOpenSystem = useCallback(
    (system: AtlasSystem) => {
      void applyValidated(system.graph, `${system.label} opened`, system.label);
    },
    [applyValidated],
  );

  // A lesson's "Open this in the Lab" lands here once, as a run ready to replay.
  useEffect(() => {
    const handoff = takeLabHandoff();
    if (handoff === null) return;
    // The design that was open stays one undo away rather than being lost.
    const replacing = editor.document.nodes.length > 0;
    void applyValidated(
      handoff.graph,
      `${handoff.label} opened from Learn`,
      handoff.label,
      handoff.settings,
      () => {
        armReplay();
        setSpeed(0.25);
        send({ type: "mode", mode: "simulate" });
        if (handoff.focus !== undefined) handleSelect({ kind: "node", id: handoff.focus });
      },
      replacing,
    );
    // Taken once, on mount: a later render must not reapply it.
  }, []);

  const handleSave = useCallback(async () => {
    const graph = toGraph(editor);
    setValidation({ kind: "checking" });
    const verdict = await validateWithDomain(graph);
    if (verdict.kind === "invalid") {
      setValidation({ kind: "invalid", errors: verdict.report.errors.length });
      push({
        tone: "error",
        title: "Save refused",
        message: summariseErrors(verdict.report),
        persistent: true,
      });
      return;
    }
    if (verdict.kind === "unreachable") {
      setValidation({ kind: "unreachable" });
      push({
        tone: "warn",
        title: "Save refused: validation unavailable",
        message: `${verdict.message}. Nothing was written.`,
        persistent: true,
      });
      return;
    }
    setValidation({ kind: "valid" });
    const result = saveGraph(graph, editor.systemName);
    push(
      result.ok
        ? { tone: "ok", title: "Saved", message: "Accepted by the validator and stored in this browser." }
        : { tone: "error", title: "Save failed", message: result.message, persistent: true },
    );
  }, [editor, push]);

  // Stable closers: a drawer re-subscribes its Escape listener whenever `onClose` changes identity.
  const closeRunSheet = useCallback(() => { send({ type: "sheet/close", sheet: "run" }); }, []);
  const closeChecksSheet = useCallback(() => { send({ type: "sheet/close", sheet: "checks" }); }, []);
  const closeDiagnosticsSheet = useCallback(() => { send({ type: "sheet/close", sheet: "diagnostics" }); }, []);
  const toggleParts = useCallback(() => { send({ type: "library/toggle" }); }, []);
  const browseExamples = useCallback(() => { send({ type: "library/examples" }); }, []);

  const handleLoad = useCallback(() => {
    const stored = loadStoredGraph();
    if (!stored.ok) {
      push({ tone: "error", title: "Nothing to load", message: stored.message, persistent: true });
      return;
    }
    void applyValidated(stored.value.graph, "Stored document loaded", stored.value.name);
  }, [applyValidated, push]);

  useWorkbenchKeys({
    surface,
    send,
    paletteOpen: simulationState.paletteOpen,
    shortcutsOpen: simulationState.shortcutsOpen,
    timelineOpen: simulationState.timelineOpen,
    hasSelection: editor.selection !== null,
    setPaletteOpen,
    setShortcutsOpen,
    setLens,
    clearSelection,
    handleDeleteSelection,
    selectRequest,
    nearestRequest: () => nearestRequestRef.current?.(),
    followSlowest,
    followLongestWaiting,
    dispatch,
    playback: simulation,
  });

  // A handoff stays visible for this long on screen, whatever the playback speed, so the wires read as busy.
  const handoffWindowMs = HANDOFF_PULSE_MS * simulationState.speed;
  const handoffs = useMemo(
    () => (simulation.frameIndex === null || simulation.reducedMotion ? [] : recentHandoffs(simulation.frameIndex, simulationState.position, handoffWindowMs)),
    [simulation.frameIndex, simulation.reducedMotion, simulationState.position, handoffWindowMs],
  );

  const traffic: CanvasTraffic | null =
    frame === null
      ? null
      : {
          frame,
          selectedStationId: simulationState.selectedStationId,
          reducedMotion: simulation.reducedMotion,
          pressure: lens === "pressure" || lens === "levers" || lens === "flow",
          flowReplay: lens === "flow",
          pathStationIds: selectedRequest === null ? null : pathStationIds,
          followedRequest: selectedRequest,
          followStationId: following ? (followStop?.stationId ?? null) : null,
          handoffs,
        };

  const importInputRef = useRef<HTMLInputElement | null>(null);
  /** Reads a Terraform plan (`terraform show -json`) or an OTLP JSON trace and opens the design it describes. */
  const handleImportFile = useCallback(
    async (file: File) => {
      const outcome = importFile(await file.text());
      if (!outcome.ok) {
        push({ tone: "error", title: `${file.name} was not imported`, message: outcome.message, persistent: true });
        return;
      }
      const { format, graph, problems, notes, serviceMs, replay } = outcome.result;
      const source = format === "terraform" ? "a Terraform plan" : "an OpenTelemetry trace";
      const defaults = defaultRunSettings();
      // A trace with enough requests replays them: its routes as workloads, over the stretch it recorded.
      const settings = {
        ...defaults,
        serviceMs: { ...defaults.serviceMs, ...serviceMs },
        ...(replay ? { workloads: replay.workloads, durationMs: replay.durationMs, pathSource: undefined, pathTarget: undefined } : {}),
      };
      await applyValidated(graph, `Imported from ${source}`, file.name.replace(/\.json$/i, ""), settings, undefined, true);
      const lines = [...problems.map((problem) => `Skipped: ${problem}`), ...notes];
      if (lines.length > 0) push({ tone: problems.length > 0 ? "warn" : "info", title: `What ${source} gave`, message: lines.join(" · "), persistent: true });
    },
    [applyValidated, push],
  );

  /** The commands the palette offers, which is also where the old toolbar's actions went. */
  const commands = useMemo<readonly PaletteCommand[]>(
    () => [
      { id: "run", label: "Run the simulation", hint: "re-simulate the document now", run: () => { changeView("simulate"); simulation.runNow(); }, disabled: editor.document.nodes.length === 0 },
      { id: "sweep", label: "Sweep the offered load", hint: "ask the capacity route where the system binds", run: () => { changeView("simulate"); simulation.runSweep(); } },
      { id: "run-panel", label: "Simulation inputs and facts", hint: "the assumptions every figure rests on", run: () => { send({ type: "sheet/open", sheet: "run" }); } },
      { id: "timeline", label: "Causal timeline", hint: "every retained event, as a waterfall", run: () => { changeView("simulate"); simulation.toggleTimeline(); } },
      ...LENSES.map((entry) => ({
        id: `lens-${entry.id}`,
        label: `${entry.label} lens`,
        hint: entry.hint,
        run: () => {
          changeView("simulate");
          setLens(entry.id);
        },
      })),
      { id: "follow-slowest", label: "Follow the slowest request", hint: "F — the largest reported end-to-end latency", run: () => { changeView("simulate"); followSlowest(); } },
      { id: "follow-waiting", label: "Follow the request that waited longest", hint: "X — the largest sum of reported waits", run: () => { changeView("simulate"); followLongestWaiting(); } },
      { id: "undo", label: "Undo", hint: "⌘Z", run: () => dispatch({ type: "history/undo" }), disabled: !canUndo(editor) },
      { id: "redo", label: "Redo", hint: "⇧⌘Z", run: () => dispatch({ type: "history/redo" }), disabled: !canRedo(editor) },
      { id: "tidy", label: "Tidy up: arrange in layers", hint: "lay the document out in role tiers", run: handleTidy },
      { id: "reset", label: "Reset the layout", hint: "back to the deterministic grid", run: handleResetLayout },
      { id: "fit", label: "Fit the view", hint: "zoom so the whole document is visible", run: () => fitViewRef.current?.() },
      { id: "load-example", label: `Load ${EXAMPLE_GRAPH_LABEL}`, hint: "the worked example this project's evidence uses", run: handleLoadExample },
      { id: "save", label: "Save to this browser", hint: "checked by the validator first", run: () => void handleSave() },
      { id: "load", label: "Load the stored document", hint: "the last document saved here", run: handleLoad },
      { id: "delete", label: "Delete the selection", hint: "Delete", run: handleDeleteSelection, disabled: editor.selection === null },
      { id: "review", label: "Design review", hint: "targets, capacity, cost, failure drills, traffic shapes, endpoint mix, assumptions", run: () => { send({ type: "sheet/open", sheet: "review" }); } },
      { id: "import", label: "Import a Terraform plan or OpenTelemetry trace…", hint: "terraform show -json, or an OTLP JSON export", run: () => importInputRef.current?.click() },
      {
        id: "ci-check",
        label: "Export a CI check file",
        hint: "this design, these settings and the review targets, for azmuth-check",
        disabled: editor.document.nodes.length === 0,
        run: () => {
          const file = ciCheckFile(editor.document, simulation.settings, loadTargets(editor.document.graph_id));
          browserDownload.save(ciCheckFilename(editor.document), new Blob([`${JSON.stringify(file, null, 2)}\n`], { type: "application/json;charset=utf-8" }));
        },
      },
      { id: "checks", label: "Show the design checks", hint: "the rules the document fails, named", run: () => { send({ type: "sheet/open", sheet: "checks" }); } },
      // Every chapter of the field guide is a jump away, so a name typed here finds the lesson too.
      ...LESSONS.map((lesson, index) => ({
        id: `chapter-${lesson.id}`,
        label: `Chapter ${String(index + 1)}: ${lesson.title}`,
        hint: lesson.summary,
        run: () => { switchPlace(hrefFor({ kind: "lesson", lessonId: lesson.id, step: 0 })); },
      })),
      // UI-006's tools, re-homed: the palette is where UI-005 put every command the old toolbar carried.
      ...EXPORT_ORDER.map((format) => {
        // A drawing export on a document with nothing to draw is disabled, and says why on the command
        // itself rather than doing nothing. UI-006 stated the reason on the control; the command states it.
        const nothingToDraw = (format === "png" || format === "svg") && editor.document.nodes.length === 0;
        // The states UI-006's menu items defined — busy while a file is produced, and which one was last
        // written — are on the command, which is now the control.
        const busyHere = tools.busy === format;
        const lastWritten = tools.lastProduced?.endsWith(`.${format === "mermaid" ? "mmd" : format}`) === true;
        return {
          id: `export-${format}`,
          label: busyHere ? `Exporting ${EXPORT_LABELS[format]}…` : `Export as ${EXPORT_LABELS[format]}`,
          hint: nothingToDraw
            ? "Nothing to draw yet: the document declares no components"
            : lastWritten
              ? `${EXPORT_NOTES[format]} · last exported`
              : EXPORT_NOTES[format],
          disabled: nothingToDraw || tools.busy !== null,
          run: () => {
            tools.exportNow(format);
          },
        };
      }),
      {
        id: "share",
        label: tools.copied ? "Share link copied" : "Copy a share link",
        hint: "the document in the address; it is never sent to a server",
        run: tools.shareNow,
      },
      {
        id: "present",
        label: tools.presenting ? "Exit component presentation" : "Present the components",
        hint: "W — walk the graph one component at a time",
        run: () => {
          if (tools.presenting) {
            tools.closePresenting();
            return;
          }
          tools.startPresenting();
        },
      },
      { id: "shortcuts", label: "Keyboard shortcuts", hint: "?", run: () => setShortcutsOpen(true) },
      { id: "diagnostics", label: "Diagnostics", hint: "the trace's own counts and the run's provenance", run: () => { send({ type: "sheet/open", sheet: "diagnostics" }); } },
    ],
    [
      editor,
      followLongestWaiting,
      followSlowest,
      handleDeleteSelection,
      handleLoad,
      handleLoadExample,
      handleResetLayout,
      handleSave,
      handleTidy,
      setLens,
      setShortcutsOpen,
      simulation,
      changeView,
      tools,
    ],
  );

  const stations = useMemo(
    () => editor.document.nodes.map((node) => ({ id: node.id, label: node.label, kind: node.kind })),
    [editor.document.nodes],
  );

  /*
   * Pressure is a lens on the whole system, so it does not show a card overlay: an anchored panel drawn
   * over the sentence that names the constraint is the clutter this redesign removes, and the chip stacks
   * are already the station-level reading in that lens. The *selection* is untouched, so switching back to
   * Trace or Levers restores the overlay exactly where it was.
   */
  const selectionOverlay =
    editor.selection === null || (viewMode === "design" && !surface.detailsOpen) || (viewMode === "simulate" && lens === "pressure") || tools.presenting ? undefined : (
      <SelectionOverlay
        key={`${editor.selection.kind}:${editor.selection.id}`}
        title={selectedNode?.label ?? selectedEdge?.id ?? "Selection"}
        subtitle={
          selectedNode === undefined
            ? "relationship"
            : `${selectedNode.kind.replace(/_/g, " ")}${viewMode === "simulate" && simulationState.selectedStationId === selectedNode.id && frame !== null ? " · followed on the canvas" : ""}`
        }
        checks={selectedNode === undefined ? [] : (checks.byNode.get(selectedNode.id) ?? [])}
        onPresent={selectedNode === undefined ? undefined : () => tools.startPresenting(selectedNode.id)}
        onClose={clearSelection}
      >
        {/*
         * In the Levers lens the handles come first: the lens exists to be dragged, and a reader who has
         * to scroll past the drill-down to find the lever has been given a panel instead of a lever.
         */}
        {viewMode !== "simulate" || lens !== "levers" || selectedNode === undefined ? null : (
          <Levers
            nodeId={selectedNode.id}
            kind={selectedNode.kind}
            configuration={selectedNode.configuration as Readonly<Record<string, unknown>>}
            onConfigure={(id, configuration: NodeConfigurationInput) =>
              dispatch({ type: "node/configure", id, configuration })
            }
          />
        )}
        {viewMode !== "simulate" || frame === null || simulationState.selectedStationId === null ? null : (
          <div className="app__inspector-drill">
            <StationDrilldown />
          </div>
        )}
        <details className="selection-editor" open={viewMode === "design"}>
        <summary>{selectedNode === undefined ? "Edit relationship" : "Edit component"}</summary>
        <Inspector
          directEditing={viewMode === "design"}
          document={editor.document}
          selection={editor.selection}
          onSelect={handleSelect}
          onRename={(id, label) => dispatch({ type: "node/rename", id, label })}
          onChangeKind={(id, kind) => dispatch({ type: "node/changeKind", id, kind })}
          onConfigure={(id, configuration: NodeConfigurationInput) =>
            dispatch({ type: "node/configure", id, configuration })
          }
          onAddEdge={(source, target, relationship: Relationship) =>
            dispatch({ type: "edge/add", source, target, relationship })
          }
          onUpdateEdge={(id, change: { relationship?: Relationship; behavior?: EdgeBehaviorInput }) =>
            dispatch({ type: "edge/update", id, ...change })
          }
          onDeleteNode={(id) => dispatch({ type: "node/delete", id })}
          onDeleteEdge={(id) => dispatch({ type: "edge/delete", id })}
        />
        </details>
      </SelectionOverlay>
    );

  return (
    <div className="app" data-view={viewMode} data-empty={editor.document.nodes.length === 0 || undefined}>
      <main className="app__stage" data-library={showLibrary ? "open" : "closed"}>

        <ComponentLibrary onTabChange={(tab) => { send({ type: "library/tab", tab }); }} requestedTab={surface.library.tab} onLoadExample={handleLoadExample} focusRequest={surface.library.focusRequest} open={showLibrary} onClose={() => { send({ type: "library/close" }); }} onAdd={(kind) => { changeView("design"); handleAddNode(kind); }} onOpenTemplate={handleOpenTemplate} />
        <div className="app__canvas">
        <Canvas
          dockSelection={viewMode === "design"}
          libraryOpen={showLibrary}
          nodes={editor.document.nodes}
          edges={editor.document.edges}
          layout={editor.layout}
          selection={editor.selection}
          onSelect={handleSelect}
          onRenameNode={handleRenameOnCard}
          onInspectNode={handleInspectNode}
          onInspectEdge={(id) => { handleSelect({ kind: "edge", id }); send({ type: "inspect" }); }}
          onMoveNode={(id, position) => dispatch({ type: "node/move", id, position })}
          onMoveNodes={positions => dispatch({ type: "layout/apply", layout: { ...editor.layout, ...positions } })}
          onUndo={() => dispatch({ type: "history/undo" })}
          onRedo={() => dispatch({ type: "history/redo" })}
          undoAvailable={canUndo(editor)}
          redoAvailable={canRedo(editor)}
          onPlaceNode={handleAddNode}
          onExtend={(source, kind, position, reverse) => { send({ type: "details/close" }); dispatch({ type: "node/extend", source, kind, reverse, position: { x: Math.round(position.x / 16) * 16, y: Math.round(position.y / 16) * 16 } }); }}
          onConnect={handleConnect}
          canConnect={handleCanConnect}
          onAddNode={() => handleAddNode("service")}
          onOpenExamples={browseExamples}
          onOpenPalette={toggleParts}
          onExploreComponents={() => tools.startPresenting()}
          viewportCentreRef={viewportCentreRef}
          fitViewRef={fitViewRef}
          entryViewRef={entryViewRef}
          traffic={viewMode === "simulate" ? traffic : null}
          presentedNodeId={tools.presentedNodeId}
          bottleneckStationId={simulationState.bottleneckStationId}
          lintByNode={checks.byNode}
          onPickRequest={(request) => selectRequest(request)}
          onDeleteSelection={handleDeleteSelection}
          onDeleteNodes={ids => { dispatch({ type: "nodes/delete", ids }); dispatch({ type: "node/select", id: null }); selectStation(null); }}
          onTidy={handleTidy}
          onResetLayout={handleResetLayout}
          onAlign={handleAlign}
          nearestRequestRef={nearestRequestRef}
          selectionOverlay={selectionOverlay}
          home={
            <AtlasHome
              onJourney={handleJourney}
              onOpenSystem={handleOpenSystem}
              onAddComponents={toggleParts}
              onBrowseExamples={browseExamples}
              onOpenSaved={handleLoad}
            />
          }
        />
        {viewMode === "simulate" && lens === "pressure" ? <PressureHeadline /> : null}
        {/*
         * The ribbon is a function of a *followed request*, so it is not on a canvas before one is followed:
         * an empty strip across the bottom of the drawing reads as a dead band, not as an instruction. It
         * never covers the empty state either, which is the one screen a first-time visitor has to be able
         * to click through. How to follow one is in the bar's note, next to the state it belongs to.
         */}
        {viewMode !== "simulate" || frame === null ? null : lens === "trace" || ribbon !== null ? <Ribbon /> : null}
        {viewMode === "simulate" && editor.document.nodes.length > 0 ? <SimulationOverlay document={editor.document} /> : null}
        {viewMode === "simulate" && editor.document.nodes.length > 0 && !tools.presenting ? <RunStory document={editor.document} onInspect={(id) => handleSelect({ kind: "node", id })} /> : null}
        </div>
      </main>

      <Bar
        systemName={editor.systemName}
        onRenameSystem={(name) => dispatch({ type: "system/rename", name })}
        document={editor.document}
        selection={editor.selection}
        validation={validation}
        libraryOpen={showLibrary}
        viewMode={viewMode}
        onChangeView={changeView}
        onToggleLibrary={toggleParts}
        onSave={() => void handleSave()}
        onLoad={handleLoad}
        onOpenDiagnostics={() => { send({ type: "sheet/open", sheet: "diagnostics" }); }}
        onOpenRun={() => { send({ type: "sheet/open", sheet: "run" }); }}
            onOpenReview={() => { send({ type: "sheet/open", sheet: "review" }); }}
        onOpenExamples={browseExamples}
        checkCount={checks.checks.length}
        documentChecks={checks.documentChecks}
        onOpenChecks={() => { send({ type: "sheet/open", sheet: "checks" }); }}
      />

      <CommandPalette
        open={simulationState.paletteOpen}
        onClose={() => setPaletteOpen(false)}
        onAdd={handleAddNode}
        selectedKind={selectedNode?.kind ?? null}
        pendingRelationship={pendingRelationship}
        onPickRelationship={setPendingRelationship}
        commands={commands}
        stations={stations}
        onSelectStation={(id) => handleSelect({ kind: "node", id })}
      />
      <ShortcutSheet viewMode={viewMode} open={simulationState.shortcutsOpen} onClose={() => setShortcutsOpen(false)} />

      <input
        ref={importInputRef}
        type="file"
        accept=".json,application/json"
        hidden
        data-testid="import-file"
        onChange={(event) => {
          const file = event.currentTarget.files?.[0];
          event.currentTarget.value = "";
          if (file) void handleImportFile(file);
        }}
      />
      <Drawer open={surface.sheet === "review"} onClose={() => { send({ type: "sheet/close", sheet: "review" }); }} title="Design review">

        <ReviewPanel document={editor.document} />

      </Drawer>

      <Drawer open={surface.sheet === "run"} onClose={closeRunSheet} title="Run settings">
        <RunPanel document={editor.document} />
      </Drawer>

      <Drawer open={simulationState.timelineOpen} onClose={() => simulation.toggleTimeline()} title="Event timeline">
        <CausalTimeline />
      </Drawer>

      <Drawer open={surface.sheet === "checks"} onClose={closeChecksSheet} title="Design checks">
        <div className="checks" data-testid="checks">
          <p className="checks__note">
            These are the rules the document itself fails, each naming the rule it implements. They are not
            a substitute for the validator: the validator decides whether a document is legal.
          </p>
          {checks.checks.length === 0 && checks.documentChecks.length === 0 ? (
            <p className="checks__pass" data-testid="checks-pass">
              <Icon name="check" size={13} /> No check fails on this document.
            </p>
          ) : (
            <ul className="checks__list">
              {checks.documentChecks.map((check) => (
                <li key={check} className="checks__row">
                  <Icon name="alert" size={13} />
                  <span>{check}</span>
                </li>
              ))}
              {checks.checks.map((check) => (
                <li key={`${check.nodeId}:${check.rule}`} className="checks__row">
                  <Icon name="alert" size={13} />
                  <span className="checks__node ui-tabular">
                    {findNode(editor.document, check.nodeId)?.label ?? check.nodeId}
                  </span>
                  <span>{check.message}</span>
                </li>
              ))}
            </ul>
          )}
        </div>
      </Drawer>

      {/*
       * A share link the clipboard refused. UI-006 showed it under the toolbar; the toolbar is gone, so it
       * is a drawer like the run inputs and the checks — the reader can select the link from a field, and
       * nothing about it is ever sent to a server.
       */}
      <Drawer open={tools.shareFallback !== null} onClose={tools.dismissShareFallback} title="Share link">
        <div className="share-fallback" data-testid="share-fallback">
          <p className="share-fallback__note">
            The clipboard was refused, so the link is here instead. It carries the document in the address
            fragment and is never sent to a server.
          </p>
          <label className="share-fallback__label" htmlFor="share-fallback-field">
            {`Share link (${String(tools.shareFallback?.length ?? 0)} characters)`}
          </label>
          <input
            id="share-fallback-field"
            className="share-fallback__field"
            readOnly
            value={tools.shareFallback ?? ""}
            onFocus={(event) => event.currentTarget.select()}
            data-testid="share-field"
          />
        </div>
      </Drawer>

      {/*
       * UI-006's presentation walk. The card is a fixed overlay at the foot of the canvas, the bar cannot
       * hold it, and the palette is closed by the time it opens, so it is rendered here.
       */}
      {tools.presenting ? (
        <PresentationMode
          document={editor.document}
          layout={editor.layout}
          stepIndex={tools.stepIndex}
          onStepIndexChange={tools.setStepIndex}
          onExit={tools.closePresenting}
        />
      ) : null}

      {/*
       * The walk's length, readable by a test and by assistive technology. Worded distinctly from the status
       * bar's own "N components" figure, so an exact text query is not ambiguous.
       */}
      <span className="ui-visually-hidden" data-testid="walk-total">{`Walk: ${String(tools.walkTotal)} components`}</span>

      <ToastViewport toasts={toasts} onDismiss={dismiss} />
      <DiagnosticsDrawer open={surface.sheet === "diagnostics"} onClose={closeDiagnosticsSheet} document={editor.document} />
    </div>
  );
}

import { vacantCardPosition, type PlacementAnchor } from "./graph/placement";
import { readDevelopmentDraft, writeDevelopmentDraft } from "./graph/developmentDraft";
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

import type { Graph, NodeId, NodeKind, Relationship } from "@azmuth-hld/contracts";
import { Drawer, Icon, ToastViewport, useToasts } from "@azmuth-hld/ui";

import { CausalTimeline } from "./sim/CausalTimeline";
import { RunPanel } from "./sim/RunPanel";

import { EXPORT_LABELS } from "./export";

import { Bar } from "./components/Bar";
import { SelectedInterior } from "./sim/SelectedInterior";
import { Canvas, type AlignCommand, type CanvasTraffic } from "./components/Canvas";
import { ComponentLibrary } from "./components/ComponentLibrary";
import { CommandPalette, type PaletteCommand } from "./components/CommandPalette";
import { DiagnosticsDrawer } from "./components/DiagnosticsDrawer";
import { Inspector } from "./components/Inspector";
import { ShortcutSheet } from "./components/ShortcutSheet";
import { type ValidationState } from "./components/StatusBar";
import { exampleGraph, EXAMPLE_GRAPH_LABEL } from "./graph/example";
import { EXPORT_NOTES, EXPORT_ORDER, useWorkbenchTools } from "./tools/useWorkbenchTools";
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
import { canRedo, canUndo, editorReducer, relationshipForPair, edgeAddRefusal } from "./graph/reducer";
import { isRelationshipAllowed } from "./graph/matrix";
import { summariseErrors, validateWithDomain } from "./graph/validation";
import { PressureHeadline } from "./sim/PressureHeadline";
import { PresentationMode } from "./presentation/PresentationMode";
import { Ribbon } from "./components/Ribbon";
import { Levers } from "./sim/Levers";
import { SelectionOverlay } from "./sim/SelectionOverlay";
import { SimulationOverlay } from "./sim/SimulationOverlay";
import { SimulationProvider, useSimulation } from "./sim/SimulationProvider";
import { StationDrilldown } from "./sim/StationDrilldown";
import { LENSES } from "./sim/playback";
import { applyTheme } from "./theme";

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
  if (import.meta.env.DEV) {
    try { const draft = readDevelopmentDraft(window.sessionStorage); if (draft !== undefined) return draft; } catch { /* Storage may be unavailable. */ }
  }
  return createEmptyEditorState();
}

/** The workbench application. */
export function App() {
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
function Workbench({ onDocumentChange }: { readonly onDocumentChange: (document: Graph) => void }) {
  const { toasts, push, dismiss } = useToasts();
  const [editor, dispatch] = useReducer(editorReducer, undefined, seedEditorState);
  // Development refreshes retain the drawing while the user watches UI changes.
  // Recovery is tab-scoped and development-only; explicit saved documents are untouched.
  useEffect(() => {
    if (import.meta.hot?.data !== undefined) import.meta.hot.data.editorState = editor;
    if (import.meta.env.DEV && benchmarkNodeCount(window.location.search) === null) {
      try { writeDevelopmentDraft(window.sessionStorage, editor); } catch { /* Keep drawing if storage is disabled. */ }
    }
  }, [editor]);
  const [detailsOpen, setDetailsOpen] = useState(false);
  const [namingNewComponent, setNamingNewComponent] = useState(false);
  const [validation, setValidation] = useState<ValidationState>({ kind: "unchecked" });
  const [pendingRelationship, setPendingRelationship] = useState<Relationship | null>(null);
  const [diagnosticsOpen, setDiagnosticsOpen] = useState(false);
  const [checksOpen, setChecksOpen] = useState(false);
  /**
   * The run panel and the causal timeline.
   *
   * Both are things the design does not put on the screen permanently: the timeline's job is done by the
   * ribbon, and the run inputs are an assumption sheet rather than a control a reader needs in front of
   * them while following a request. They are reachable from the palette and from the bar, and they leave
   * again — which is the whole point of cutting five permanent regions to two.
   */
  const [libraryOpen, setLibraryOpen] = useState(false);
  const [partsFocusRequest, setPartsFocusRequest] = useState(0);
  const [libraryTab, setLibraryTab] = useState<"parts" | "templates">("parts");
  const [viewMode, setViewMode] = useState<"design" | "simulate">("design");
  const [runOpen, setRunOpen] = useState(false);
  const viewportCentreRef = useRef<(() => PlacementAnchor) | null>(null);
  const fitViewRef = useRef<(() => void) | null>(null);
  const entryViewRef = useRef<(() => void) | null>(null);
  /** The request nearest the pointer, filled in by the canvas as the pointer moves; read by `T`. */
  const nearestRequestRef = useRef<(() => number | null) | null>(null);

  const simulation = useSimulation();
  const {
    frame,
    ghostFrame,
    state: simulationState,
    selectStation,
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

  const changeView = useCallback((mode: "design" | "simulate") => {
    if (mode === "design") {
      simulation.pause();
      setRunOpen(false);
      if (simulationState.timelineOpen) simulation.toggleTimeline();
    }
    setViewMode(mode);
  }, [simulation, simulationState.timelineOpen]);

  const document = useMemo(() => toGraph(editor), [editor]);
  /** Which of the three lenses the canvas is showing. */
  const lens = simulationState.lens;

  // The run's only input is the document the editor holds. A new object identity per edit is what makes
  // the provider's debounced re-run fire exactly once per change.
  useEffect(() => {
    onDocumentChange(document);
  }, [document, onDocumentChange]);

  useEffect(() => {
    applyTheme("dark");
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
    setDetailsOpen(false);
    setNamingNewComponent(false);
    dispatch({ type: "node/select", id: null });
    selectStation(null);
  }, [selectStation]);

  const handleSelect = useCallback(
    (selection: Selection | null) => {
      setDetailsOpen(false);
      setNamingNewComponent(false);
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

  const handleAddNode = useCallback(
    (kind: NodeKind, dropPosition?: Point) => {
      setDetailsOpen(false);
      setNamingNewComponent(false);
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
      setDetailsOpen(false);
      setNamingNewComponent(false);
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

  const handleRenameOnCard = useCallback((id: string, label: string, finishAdding: boolean) => {
    dispatch({ type: "node/rename", id, label });
    // A previous card losing focus must not cancel the newly added card's name input.
    if (finishAdding) setNamingNewComponent(false);
  }, []);
  const handleInspectNode = useCallback((id: string) => {
    setLibraryOpen(false);
    handleSelect({ kind: "node", id });
    setDetailsOpen(true);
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
   * Several `node/move` actions in one handler: the reducer applies them in order, and undo sees one
   * interaction because each move commits a step. Positions come from the layout the editor holds, not
   * from React Flow's internal selection, so what is written is what the document already had.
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
        dispatch({ type: "node/move", id: entry.id, position: at });
      }
    },
    [editor.layout],
  );

  /** Applies a document only when the authoritative validator accepted it. */
  const applyValidated = useCallback(
    async (graph: Graph, successTitle: string) => {
      setValidation({ kind: "checking" });
      const verdict = await validateWithDomain(graph);
      if (verdict.kind === "invalid") {
        setValidation({ kind: "invalid", errors: verdict.report.errors.length });
        push({
          tone: "error",
          title: "The validator rejected this document",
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
              dispatch({ type: "document/load", graph });
              push({ tone: "warn", title: "Applied without semantic verification", message: "The document may be invalid." });
            },
          },
        });
        return;
      }
      setValidation({ kind: "valid" });
      dispatch({ type: "document/load", graph });
      push({
        tone: "ok",
        title: successTitle,
        message: `${String(graph.nodes.length)} components and ${String(graph.edges.length)} relationships, accepted by the validator.`,
      });
    },
    [push],
  );

  const handleLoadExample = useCallback(() => {
    void applyValidated(exampleGraph(), `${EXAMPLE_GRAPH_LABEL} loaded`);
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
      void applyValidated(graph, `${label} loaded`);
    },
    [applyValidated],
  );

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
    const result = saveGraph(graph);
    push(
      result.ok
        ? { tone: "ok", title: "Saved", message: "Accepted by the validator and stored in this browser." }
        : { tone: "error", title: "Save failed", message: result.message, persistent: true },
    );
  }, [editor, push]);

  const handleLoad = useCallback(() => {
    const stored = loadStoredGraph();
    if (!stored.ok) {
      push({ tone: "error", title: "Nothing to load", message: stored.message, persistent: true });
      return;
    }
    void applyValidated(stored.value.graph, "Stored document loaded");
  }, [applyValidated, push]);

  // Keyboard: the whole surface has to work without a pointer, and the sheet in the bar lists exactly
  // these keys. Space opens the palette because the design says so; playback is Enter or K.
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      const target = event.target;
      // A slider is not a text field: after scrubbing, `F`, `T`, `X` and the lens keys must still work.
      // Only controls that take text (or a select, or a rich-text surface) swallow the shortcuts.
      const inputType = target instanceof HTMLInputElement ? target.type : "";
      const typing =
        target instanceof HTMLElement &&
        (target.isContentEditable ||
          target.tagName === "TEXTAREA" ||
          target.tagName === "SELECT" ||
          (target.tagName === "INPUT" && !["range", "checkbox", "radio", "button", "submit", "reset"].includes(inputType)));

      // Native range navigation belongs to the focused control, including service/replica levers.
      if (inputType === "range" && ["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown", "Home", "End", "PageUp", "PageDown"].includes(event.key)) return;

      if (event.key === "Escape") {
        if (diagnosticsOpen) {
          setDiagnosticsOpen(false);
        } else if (checksOpen) {
          setChecksOpen(false);
        } else if (simulationState.paletteOpen) {
          setPaletteOpen(false);
        } else if (simulationState.shortcutsOpen) {
          setShortcutsOpen(false);
        } else if (runOpen) {
          // The drawers are closable from the surface that opened them. A drawer's own Escape listener is
          // not enough on its own: this handler runs first and its state update can re-render the drawer,
          // tearing that listener down before the event reaches it.
          setRunOpen(false);
        } else if (simulationState.timelineOpen) {
          simulation.toggleTimeline();
        } else if (viewMode === "design" && libraryOpen) {
          setLibraryOpen(false);
        } else if (!typing) {
          clearSelection();
        }
        return;
      }
      if (typing) {
        return;
      }
      // Let native controls consume Space before the canvas shortcut sees it.
      if (event.code === "Space" && target instanceof HTMLElement && target.closest("button, summary, [role='button']")) {
        return;
      }
      if (viewMode === "design" && event.code === "Space") return;
      if (viewMode === "design" && !event.metaKey && !event.ctrlKey && !event.altKey && (event.key === "/" || event.key.toLowerCase() === "a")) {
        event.preventDefault();
        if (!simulationState.paletteOpen && !simulationState.shortcutsOpen) { setDetailsOpen(false); setLibraryTab("parts"); setLibraryOpen(true); setPartsFocusRequest(value => value + 1); }
        return;
      }
      if (event.code === "Space" || event.key === "/" || ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k")) {
        event.preventDefault();
        setPaletteOpen(!simulationState.paletteOpen);
        return;
      }
      if (event.key === "?") {
        event.preventDefault();
        setShortcutsOpen(!simulationState.shortcutsOpen);
        return;
      }
      if (simulationState.paletteOpen || simulationState.shortcutsOpen) {
        return;
      }
      // Enter activates a focused control. The playback shortcut only applies on the canvas/body;
      // consuming it here would make the overlap recovery and every other button keyboard-inert.
      if (event.key === "Enter" && target instanceof Element && target.closest("button, summary, a, [role='button']")) {
        return;
      }
      // Playback keys. They move the playhead only; no key here can start a run.
      if (viewMode === "simulate" && (event.key === "Enter" || event.key.toLowerCase() === "k")) {
        event.preventDefault();
        simulation.toggle();
        return;
      }
      if (viewMode === "simulate" && event.key === "ArrowRight") {
        event.preventDefault();
        simulation.step(1);
        return;
      }
      if (viewMode === "simulate" && event.key === "ArrowLeft") {
        event.preventDefault();
        simulation.step(-1);
        return;
      }
      if (viewMode === "simulate" && event.key.toLowerCase() === "r") {
        event.preventDefault();
        simulation.nextRejection();
        return;
      }
      if (viewMode === "simulate" && event.key.toLowerCase() === "s") {
        event.preventDefault();
        simulation.nextSaturation();
        return;
      }
      if (viewMode === "simulate" && event.key.toLowerCase() === "t") {
        event.preventDefault();
        const nearest = nearestRequestRef.current?.();
        if (nearest !== null && nearest !== undefined) {
          selectRequest(nearest);
        }
        return;
      }
      if (viewMode === "simulate" && event.key.toLowerCase() === "f") {
        event.preventDefault();
        followSlowest();
        return;
      }
      if (viewMode === "simulate" && event.key.toLowerCase() === "x") {
        event.preventDefault();
        followLongestWaiting();
        return;
      }
      if (viewMode === "simulate" && event.key.toLowerCase() === "p") {
        event.preventDefault();
        setLens("pressure");
        return;
      }
      if (viewMode === "simulate" && event.key.toLowerCase() === "l") {
        event.preventDefault();
        setLens("levers");
        return;
      }
      if (viewMode === "simulate" && event.key === "1") {
        event.preventDefault();
        setLens("trace");
        return;
      }
      const meta = event.metaKey || event.ctrlKey;
      if (meta && event.key.toLowerCase() === "z") {
        event.preventDefault();
        dispatch(event.shiftKey ? { type: "history/redo" } : { type: "history/undo" });
        return;
      }
      if (event.key === "Delete" || event.key === "Backspace") {
        if (editor.selection !== null) {
          event.preventDefault();
          handleDeleteSelection();
        }
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [
    viewMode,
    libraryOpen,
    checksOpen,
    clearSelection,
    diagnosticsOpen,
    editor.selection,
    followLongestWaiting,
    followSlowest,
    handleDeleteSelection,
    runOpen,
    selectRequest,
    setLens,
    setPaletteOpen,
    setShortcutsOpen,
    simulation,
    simulationState.paletteOpen,
    simulationState.shortcutsOpen,
  ]);

  const ghostQueue = useMemo(() => {
    if (ghostFrame === null) {
      return null;
    }
    const queues = new Map<string, number>();
    for (const station of ghostFrame.stations) {
      queues.set(station.id, station.queueDepth);
    }
    return queues;
  }, [ghostFrame]);


  /**
   * Pressure is a lens on the whole system, so it clears a station selection.
   *
   * A card overlay anchored over the sentence that names the constraint is precisely the clutter this
   * redesign removes — and the chip stacks are already the station-level reading in that lens. There is
   * nothing to lose: the selection is one click away in either of the other two lenses.
   */
  const traffic: CanvasTraffic | null =
    frame === null
      ? null
      : {
          frame,
          selectedStationId: simulationState.selectedStationId,
          reducedMotion: simulation.reducedMotion,
          pressure: lens === "pressure" || lens === "levers",
          ghost: lens === "pressure" || lens === "levers" ? ghostQueue : null,
          pathStationIds: selectedRequest === null ? null : pathStationIds,
          followedRequest: selectedRequest,
          followStationId: following ? (followStop?.stationId ?? null) : null,
        };

  /** The commands the palette offers, which is also where the old toolbar's actions went. */
  const commands = useMemo<readonly PaletteCommand[]>(
    () => [
      { id: "run", label: "Run the simulation", hint: "re-simulate the document now", run: () => { changeView("simulate"); simulation.runNow(); }, disabled: editor.document.nodes.length === 0 },
      { id: "sweep", label: "Sweep the offered load", hint: "ask the capacity route where the system binds", run: () => { changeView("simulate"); simulation.runSweep(); } },
      { id: "run-panel", label: "Simulation inputs and facts", hint: "the assumptions every figure rests on", run: () => { changeView("simulate"); setRunOpen(true); } },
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
      { id: "checks", label: "Show the design checks", hint: "the rules the document fails, named", run: () => setChecksOpen(true) },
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
      { id: "diagnostics", label: "Diagnostics", hint: "the trace's own counts and the run's provenance", run: () => setDiagnosticsOpen(true) },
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
    editor.selection === null || (viewMode === "design" && !detailsOpen) || (viewMode === "simulate" && lens === "pressure") || tools.presenting ? undefined : (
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
         * The run's drill-down sits above the editor rather than replacing it. Replacing it would take
         * the document's own controls away exactly when a component is selected, and the two answer
         * different questions: what is inside it now, and what it is.
         */}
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
        {viewMode !== "simulate" || selectedNode === undefined ? null : <SelectedInterior node={selectedNode} />}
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
      </SelectionOverlay>
    );

  return (
    <div className="app" data-view={viewMode}>
      <main className="app__stage" data-library={libraryOpen && viewMode === "design" ? "open" : "closed"}>

        <ComponentLibrary onTabChange={setLibraryTab} requestedTab={libraryTab} onLoadExample={handleLoadExample} focusRequest={partsFocusRequest} open={libraryOpen && viewMode === "design"} onClose={() => setLibraryOpen(false)} onAdd={handleAddNode} onOpenTemplate={handleOpenTemplate} />
        <div className="app__canvas">
        <Canvas
          dockSelection={viewMode === "design"}
          libraryOpen={libraryOpen}
          nodes={editor.document.nodes}
          edges={editor.document.edges}
          layout={editor.layout}
          selection={editor.selection}
          onSelect={handleSelect}
          namingNewComponent={viewMode === "design" && namingNewComponent}
          onRenameNode={handleRenameOnCard}
          onInspectNode={handleInspectNode}
          onInspectEdge={(id) => { setLibraryOpen(false); handleSelect({ kind: "edge", id }); setDetailsOpen(true); }}
          onMoveNode={(id, position) => dispatch({ type: "node/move", id, position })}
          onMoveNodes={positions => dispatch({ type: "layout/apply", layout: { ...editor.layout, ...positions } })}
          onUndo={() => dispatch({ type: "history/undo" })}
          onRedo={() => dispatch({ type: "history/redo" })}
          undoAvailable={canUndo(editor)}
          redoAvailable={canRedo(editor)}
          onPlaceNode={handleAddNode}
          onExtend={(source, kind, position, reverse) => { setDetailsOpen(false); setNamingNewComponent(false); dispatch({ type: "node/extend", source, kind, reverse, position: { x: Math.round(position.x / 16) * 16, y: Math.round(position.y / 16) * 16 } }); }}
          onConnect={handleConnect}
          canConnect={handleCanConnect}
          onAddNode={() => handleAddNode("service")}
          onLoadExample={handleLoadExample}
          onOpenTemplate={handleOpenTemplate}
          onOpenPalette={() => { if (viewMode === "design") { setDetailsOpen(false); setLibraryTab("parts"); setLibraryOpen(value => libraryTab === "templates" ? true : !value); } else setPaletteOpen(true); }}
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
        />
        {viewMode === "simulate" && lens === "pressure" ? <PressureHeadline /> : null}
        {/*
         * The ribbon is a function of a *followed request*, so it is not on a canvas before one is followed:
         * an empty strip across the bottom of the drawing reads as a dead band, not as an instruction. It
         * never covers the empty state either, which is the one screen a first-time visitor has to be able
         * to click through. How to follow one is in the bar's note, next to the state it belongs to.
         */}
        {viewMode !== "simulate" || frame === null ? null : lens === "trace" || ribbon !== null ? <Ribbon /> : null}
        {viewMode === "simulate" ? <SimulationOverlay /> : null}
        </div>
      </main>

      <Bar
        document={editor.document}
        selection={editor.selection}
        validation={validation}
        libraryOpen={libraryOpen}
        viewMode={viewMode}
        onChangeView={changeView}
        onOpenExamples={() => { changeView("design"); setDetailsOpen(false); setLibraryTab("templates"); setLibraryOpen(true); setPartsFocusRequest(value => value + 1); }}
        onToggleLibrary={() => { setLibraryTab("parts"); setLibraryOpen((value) => libraryTab === "templates" ? true : !value); }}
        onSave={() => void handleSave()}
        onLoad={handleLoad}
        onOpenDiagnostics={() => setDiagnosticsOpen(true)}
        onOpenRun={() => { changeView("simulate"); setRunOpen(true); }}
        checkCount={checks.checks.length}
        documentChecks={checks.documentChecks}
        onOpenChecks={() => setChecksOpen(true)}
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

      <Drawer open={runOpen} onClose={() => setRunOpen(false)} title="Simulation run">
        <RunPanel document={editor.document} />
      </Drawer>

      <Drawer open={simulationState.timelineOpen} onClose={() => simulation.toggleTimeline()} title="Causal timeline">
        <CausalTimeline />
      </Drawer>

      <Drawer open={checksOpen} onClose={() => setChecksOpen(false)} title="Design checks">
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
      <DiagnosticsDrawer open={diagnosticsOpen} onClose={() => setDiagnosticsOpen(false)} document={editor.document} />
    </div>
  );
}

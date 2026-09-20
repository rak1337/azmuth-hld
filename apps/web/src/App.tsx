/**
 * The workbench.
 *
 * Dark-first, canvas-dominant, and built so the graph is the product: the canvas is always mounted, an
 * empty document still shows a way in, and every relationship is authored as a real contract edge.
 *
 * Three things this surface deliberately keeps apart:
 *
 * - Rust owns validation. The example and any loaded document are submitted to the authoritative
 *   validator before they are applied, and an unreachable validator is never treated as acceptance: the
 *   user has to accept running unverified, and the result is labelled as such.
 * - View state (layout, selection, theme, toasts, playback) never enters the contract document.
 * - The simulation is the engine's. The document is the only input to a run; the playhead is UI state
 *   and never re-enters the engine. `SimulationProvider` owns both and keeps them apart.
 */

import { useCallback, useEffect, useMemo, useReducer, useRef, useState } from "react";

import type { Graph, NodeId, NodeKind, Relationship } from "@azmuth-hld/contracts";
import {
  IconButton,
  SplitPane,
  ToastViewport,
  Toolbar,
  ToolbarGroup,
  ToolbarSeparator,
  useToasts,
} from "@azmuth-hld/ui";

import { Canvas, type CanvasTraffic } from "./components/Canvas";
import { DiagnosticsDrawer } from "./components/DiagnosticsDrawer";
import { Inspector } from "./components/Inspector";
import { Palette } from "./components/Palette";
import { StatusBar, type ValidationState } from "./components/StatusBar";
import { SystemTree } from "./components/SystemTree";
import { ThemeToggle } from "./components/ThemeToggle";
import { TransportBar } from "./components/TransportBar";
import { exampleGraph, EXAMPLE_GRAPH_LABEL } from "./graph/example";
import { WorkbenchTools } from "./tools/WorkbenchTools";
import { layeredLayout } from "./graph/layout";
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
import { canRedo, canUndo, editorReducer, relationshipForPair } from "./graph/reducer";
import { isRelationshipAllowed } from "./graph/matrix";
import { summariseErrors, validateWithDomain } from "./graph/validation";
import { CausalTimeline } from "./sim/CausalTimeline";
import { RunPanel } from "./sim/RunPanel";
import { SimulationOverlay } from "./sim/SimulationOverlay";
import { SimulationProvider, useSimulation } from "./sim/SimulationProvider";
import { StationDrilldown } from "./sim/StationDrilldown";
import { applyTheme, readStoredTheme, switchTheme, type Theme } from "./theme";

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
  return count === null ? createEmptyEditorState() : createEditorState(createSeededGraph(count));
}

/** The workbench application. */
export function App() {
  return (
    <SimulationProviderBridge />
  );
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
    schema_version: "0.1.0",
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
  const [theme, setTheme] = useState<Theme>(() => readStoredTheme());
  const [validation, setValidation] = useState<ValidationState>({ kind: "unchecked" });
  const [railOpen, setRailOpen] = useState(true);
  /**
   * The relationship the next drawn connection uses, or `null` to infer one from the matrix.
   *
   * Pure view state: it is never written into a document, is not undoable, and is ignored when the
   * matrix does not permit it for the pair actually drawn.
   */
  const [pendingRelationship, setPendingRelationship] = useState<Relationship | null>(null);
  const [secondaryWidth, setSecondaryWidth] = useState(288);
  const [diagnosticsOpen, setDiagnosticsOpen] = useState(false);
  /**
   * Component presentation mode: which component is on show, or `null` when the mode is off.
   *
   * View state, like the selection and the playhead. It never enters the document, and the canvas uses it
   * only to dim everything else — see `presentation/useNodeSpotlight.ts`.
   */
  const [presentedNodeId, setPresentedNodeId] = useState<NodeId | null>(null);
  const viewportCentreRef = useRef<(() => Point) | null>(null);
  const fitViewRef = useRef<(() => void) | null>(null);

  const simulation = useSimulation();
  const { frame, state: simulationState, selectStation } = simulation;

  const document = useMemo(() => toGraph(editor), [editor]);

  // The run's only input is the document the editor holds. A new object identity per edit is what makes
  // the provider's debounced re-run fire exactly once per change.
  useEffect(() => {
    onDocumentChange(document);
  }, [document, onDocumentChange]);

  useEffect(() => {
    applyTheme(theme);
  }, [theme]);

  /**
   * Fits the view when the document's *shape* changes — a load, or a component or relationship added or
   * removed — so a freshly loaded graph fills the canvas instead of sitting in one corner of it.
   *
   * Deliberately not keyed on the document object: a rename produces a new document and must not move
   * the viewport under the user, and a manual drag moves cards without a document change and is never
   * re-fitted.
   */
  const fittedShapeRef = useRef<string>("");
  useEffect(() => {
    const shape = `${document.graph_id}:${String(document.nodes.length)}:${String(document.edges.length)}`;
    if (fittedShapeRef.current === shape) {
      return;
    }
    fittedShapeRef.current = shape;
    if (document.nodes.length === 0) {
      return;
    }
    window.requestAnimationFrame(() => fitViewRef.current?.());
  }, [document]);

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

  const handleSelect = useCallback(
    (selection: Selection | null) => {
      if (selection === null) {
        dispatch({ type: "node/select", id: null });
        selectStation(null);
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
    [selectStation],
  );

  // The drill-down's own selection is mirrored onto the canvas, so opening a component from the panel
  // highlights it without changing what the inspector edits.
  useEffect(() => {
    const station = simulationState.selectedStationId;
    if (station === null) {
      return;
    }
    if (editor.selection?.kind === "node" && editor.selection.id === station) {
      return;
    }
    dispatch({ type: "node/select", id: station });
  }, [editor.selection, simulationState.selectedStationId]);

  const handleAddNode = useCallback(
    (kind: NodeKind) => {
      const centre = viewportCentreRef.current?.();
      // Placed where the user is looking, but cascaded deterministically so a second node is never
      // hidden exactly underneath the first.
      const ordinal = editor.document.nodes.length;
      const position =
        centre === undefined
          ? undefined
          : {
              // Spaced by more than a card, so a new component never covers an existing one's handles.
              x: centre.x + (ordinal % 3) * 208,
              y: centre.y + Math.floor(ordinal / 3) * 96,
            };
      dispatch(position === undefined ? { type: "node/add", kind } : { type: "node/add", kind, position });
    },
    [editor.document.nodes.length],
  );

  const handleConnect = useCallback(
    (source: NodeId, target: NodeId) => {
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

  const handleDeleteSelection = useCallback(() => {
    if (selectedNode !== undefined) {
      dispatch({ type: "node/delete", id: selectedNode.id });
    } else if (selectedEdge !== undefined) {
      dispatch({ type: "edge/delete", id: selectedEdge.id });
    }
  }, [selectedNode, selectedEdge]);

  const handleTidy = useCallback(() => {
    dispatch({ type: "layout/apply", layout: layeredLayout(editor.document.nodes, editor.document.edges) });
    window.requestAnimationFrame(() => fitViewRef.current?.());
  }, [editor.document.nodes, editor.document.edges]);

  const handleResetLayout = useCallback(() => {
    dispatch({ type: "layout/apply", layout: layoutForNodes(editor.document.nodes) });
    window.requestAnimationFrame(() => fitViewRef.current?.());
  }, [editor.document.nodes]);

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
          title: "Validator unreachable, so nothing was applied",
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
        title: "Save refused: the validator is unreachable",
        message: `${verdict.message}. Nothing was written.`,
        persistent: true,
        action: {
          label: "Save unverified",
          run: () => {
            const result = saveGraph(graph);
            push(
              result.ok
                ? { tone: "warn", title: "Saved without semantic verification", message: "The document may be invalid." }
                : { tone: "error", title: "Save failed", message: result.message, persistent: true },
            );
          },
        },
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

  // Keyboard: the whole surface has to work without a pointer.
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      const target = event.target;
      const typing =
        target instanceof HTMLElement &&
        (target.tagName === "INPUT" || target.tagName === "SELECT" || target.tagName === "TEXTAREA" || target.isContentEditable);

      if (event.key === "Escape") {
        if (diagnosticsOpen) {
          setDiagnosticsOpen(false);
        } else if (!typing) {
          dispatch({ type: "node/select", id: null });
          selectStation(null);
        }
        return;
      }
      if (typing) {
        return;
      }
      // Playback keys. They move the playhead only; no key here can start a run.
      if (event.code === "Space") {
        event.preventDefault();
        simulation.toggle();
        return;
      }
      if (event.key === "ArrowRight") {
        event.preventDefault();
        simulation.step(1);
        return;
      }
      if (event.key === "ArrowLeft") {
        event.preventDefault();
        simulation.step(-1);
        return;
      }
      if (event.key.toLowerCase() === "r") {
        event.preventDefault();
        simulation.nextRejection();
        return;
      }
      if (event.key.toLowerCase() === "s") {
        event.preventDefault();
        simulation.nextSaturation();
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
  }, [diagnosticsOpen, editor.selection, handleDeleteSelection, selectStation, simulation]);

  const traffic: CanvasTraffic | null =
    frame === null
      ? null
      : {
          frame,
          selectedStationId: simulationState.selectedStationId,
          reducedMotion: simulation.reducedMotion,
        };

  const canvasRegion = useMemo(
    () => (
      <div className="canvas-region">
        <Canvas
          nodes={editor.document.nodes}
          edges={editor.document.edges}
          layout={editor.layout}
          selection={editor.selection}
          onSelect={handleSelect}
          onMoveNode={(id, position) => dispatch({ type: "node/move", id, position })}
          onConnect={handleConnect}
          onAddNode={() => handleAddNode("service")}
          onLoadExample={handleLoadExample}
          viewportCentreRef={viewportCentreRef}
          fitViewRef={fitViewRef}
          traffic={traffic}
          presentedNodeId={presentedNodeId}
        />
        <div className="canvas-region__toolbar">
          <Toolbar label="Workbench">
            <ToolbarGroup>
              <IconButton icon="undo" label="Undo" disabled={!canUndo(editor)} onClick={() => dispatch({ type: "history/undo" })} />
              <IconButton icon="redo" label="Redo" disabled={!canRedo(editor)} onClick={() => dispatch({ type: "history/redo" })} />
            </ToolbarGroup>
            <ToolbarSeparator />
            <ToolbarGroup>
              <IconButton icon="tidy" label="Tidy up: arrange in layers" onClick={handleTidy} />
              <IconButton icon="grid" label="Reset layout" onClick={handleResetLayout} />
            </ToolbarGroup>
            <ToolbarSeparator />
            <ToolbarGroup>
              <IconButton icon="folder" label={`Load ${EXAMPLE_GRAPH_LABEL}`} onClick={handleLoadExample} data-testid="load-example" />
              <IconButton icon="save" label="Save to this browser" onClick={() => void handleSave()} data-testid="save-graph" />
              <IconButton icon="list" label="Load the stored document" onClick={handleLoad} data-testid="load-graph" />
            </ToolbarGroup>
            <ToolbarSeparator />
            <ToolbarGroup>
              <IconButton
                icon="trash"
                label="Delete selection"
                disabled={editor.selection === null}
                onClick={handleDeleteSelection}
              />
            </ToolbarGroup>
          </Toolbar>
        </div>
        <SimulationOverlay />
      </div>
    ),
    [
      editor,
      handleConnect,
      handleDeleteSelection,
      handleAddNode,
      handleLoad,
      handleLoadExample,
      handleResetLayout,
      handleSelect,
      handleTidy,
      handleSave,
      pendingRelationship,
      presentedNodeId,
      selectedNode?.kind,
      traffic,
    ],
  );

  return (
    <div className="app">
      <header className="app__header">
        <div className="app__brand">
          <span className="app__mark" aria-hidden="true">
            <LogoMark />
          </span>
          <h1 className="app__title">Azmuth HLD</h1>
          <span className="app__tagline">System Graph workbench</span>
        </div>
        <div className="app__header-actions">
          <WorkbenchTools
            document={editor.document}
            layout={editor.layout}
            onApply={applyValidated}
            onNotify={push}
            onPresentNode={setPresentedNodeId}
          />
          <ThemeToggle
            theme={theme}
            onToggle={() => {
              const next: Theme = theme === "dark" ? "light" : "dark";
              switchTheme(next);
              setTheme(next);
            }}
          />
          <IconButton icon="sliders" label="Diagnostics" onClick={() => setDiagnosticsOpen(true)} />
        </div>
      </header>

      <div className="app__body">
        {railOpen ? (
          <aside className="app__rail" aria-label="Components and relationships">
            <section className="app__rail-block">
              <h2 className="app__rail-title">Add component</h2>
              <Palette
                onAdd={handleAddNode}
                selectedKind={selectedNode?.kind ?? null}
                pendingRelationship={pendingRelationship}
                onPickRelationship={setPendingRelationship}
              />
            </section>
            <section className="app__rail-block app__rail-block--grow">
              <h2 className="app__rail-title">System tree</h2>
              <div className="app__rail-scroll ui-scroll">
                <SystemTree
                  nodes={editor.document.nodes}
                  edges={editor.document.edges}
                  selection={editor.selection}
                  onSelect={handleSelect}
                  liveQueues={
                    frame === null
                      ? null
                      : Object.fromEntries(frame.stations.map((station) => [station.id, station.queueDepth]))
                  }
                />
              </div>
            </section>
            <section className="app__rail-block app__rail-block--run">
              <RunPanel document={editor.document} />
            </section>
          </aside>
        ) : null}

        <main className="app__canvas">
          <SplitPane
            primary={canvasRegion}
            secondary={
              <div className="app__inspector">
                <h2 className="app__rail-title">Inspector</h2>
                <div className="app__rail-scroll ui-scroll" data-testid="inspector-scroll">
                  {/*
                   * The run's drill-down sits above the editor rather than replacing it. Replacing it
                   * would take the document's own controls away exactly when a component is selected,
                   * and the two answer different questions: what is inside it now, and what it is.
                   */}
                  {frame === null || simulationState.selectedStationId === null ? null : (
                    <div className="app__inspector-drill">
                      <StationDrilldown />
                    </div>
                  )}
                  <Inspector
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
                </div>
              </div>
            }
            secondaryWidth={secondaryWidth}
            minSecondaryWidth={260}
            maxSecondaryWidth={360}
            onSecondaryWidthChange={setSecondaryWidth}
            secondaryLabel="Inspector width"
          />
        </main>
      </div>

      {simulationState.timelineOpen ? (
        <div className="app__timeline">
          <CausalTimeline />
        </div>
      ) : null}

      <div className="app__status">
        <button
          type="button"
          className="app__rail-toggle"
          aria-expanded={railOpen}
          onClick={() => setRailOpen((open) => !open)}
        >
          {railOpen ? "Hide components" : "Show components"}
        </button>
        <StatusBar document={editor.document} selection={editor.selection} validation={validation} />
      </div>

      <div className="app__transport">
        <TransportBar />
      </div>

      <ToastViewport toasts={toasts} onDismiss={dismiss} />
      <DiagnosticsDrawer open={diagnosticsOpen} onClose={() => setDiagnosticsOpen(false)} document={editor.document} />
    </div>
  );
}

/** The product mark: three connected stations, drawn from the same stroke rules as the icon set. */
function LogoMark() {
  return (
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.5} strokeLinecap="round" aria-hidden="true" focusable="false">
      <path d="M12 3v5" />
      <path d="M6 21v-5" />
      <path d="M18 21v-5" />
      <path d="M6 16 12 8l6 8" />
      <path d="M3 3h6v3H3z" />
      <path d="M15 3h6v3h-6z" />
    </svg>
  );
}

import { useCallback, useEffect, useReducer, useRef, useState } from "react";

import type { Graph, NodeId, NodeKind } from "@azmuth-hld/contracts";
import { Button } from "@azmuth-hld/ui";

import { Canvas } from "./components/Canvas";
import { Inspector } from "./components/Inspector";
import { SystemTree } from "./components/SystemTree";
import { Toolbar } from "./components/Toolbar";
import {
  CONTRACT_LIMITS,
  createEditorState,
  createEmptyEditorState,
  createSeededGraph,
  edgesTouching,
  findNode,
  kindLabel,
  toGraph,
  type EditorState,
  type NodeConfigurationInput,
  type Point,
} from "./graph/model";
import { UNCHECKED_SEMANTIC_RULES, loadStoredGraph, saveGraph } from "./graph/persistence";
import { canRedo, canUndo, deleteRefusal, editorReducer, kindChangeRefusal } from "./graph/reducer";
import { summariseErrors, validateWithDomain } from "./graph/validation";
import { fetchHealth, type HealthState } from "./health";

/**
 * An action the user asked for whose semantic validity could not be established.
 *
 * It is held until the user explicitly accepts it, so an unreachable validator can never be mistaken
 * for an accepted document.
 */
interface UnverifiedAction {
  readonly action: "load" | "save";
  readonly graph: Graph;
  readonly message: string;
}

/**
 * Reads `?benchmark=<n>`.
 *
 * A malformed or non-positive value is ignored; the benchmark journey is opt-in and never a default.
 */
function benchmarkNodeCount(search: string): number | null {
  const raw = new URLSearchParams(search).get("benchmark");
  if (raw === null) {
    return null;
  }
  const count = Number.parseInt(raw, 10);
  // Capped at the contract's node maximum. The seed exists to exercise rendering scale, not to model a
  // system, and an uncapped query parameter would let any URL request an unbounded graph.
  return Number.isFinite(count) && count > 0 ? Math.min(count, CONTRACT_LIMITS.max_nodes) : null;
}

/** Initial editor state: empty, or the deterministic benchmark seed when the query asks for one. */
function seedEditorState(): EditorState {
  const count = benchmarkNodeCount(window.location.search);
  return count === null ? createEmptyEditorState() : createEditorState(createSeededGraph(count));
}

function useHealth() {
  const [state, setState] = useState<HealthState>({ kind: "loading" });
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    setState({ kind: "loading" });
    void fetchHealth(controller.signal).then((next) => {
      if (!controller.signal.aborted) {
        setState(next);
      }
    });
    return () => controller.abort();
  }, [attempt]);

  const recheck = useCallback(() => setAttempt((value) => value + 1), []);
  return { state, recheck };
}

function HealthIndicator({ state }: { state: HealthState }) {
  if (state.kind === "ok") {
    return (
      <p className="health" role="status" aria-label="API health">
        <span aria-hidden="true">[ok]</span> API reached: {state.service} v{state.version}
      </p>
    );
  }
  if (state.kind === "error") {
    return (
      <p className="health" role="status" aria-label="API health">
        <span aria-hidden="true">[error]</span> API unavailable: {state.message}
      </p>
    );
  }
  return (
    <p className="health" role="status" aria-label="API health">
      <span aria-hidden="true">[...]</span> Checking API
    </p>
  );
}

/**
 * UI-001 graph workbench spike.
 *
 * The shell composes a header with the API health indicator, a toolbar, the system tree, the canvas,
 * the inspector, an untouched causal timeline and a text status region. No graph, metric,
 * recommendation or evidence content is invented: an empty region says it is empty, and every
 * mutation reports what it did as text.
 *
 * `?benchmark=<n>` seeds a deterministic graph for the optional 500-node benchmark journey. It is a
 * rendering-scale fixture, not a measurement and not a model of a real system.
 */
export function App() {
  const { state: health, recheck } = useHealth();
  const [editor, dispatch] = useReducer(editorReducer, undefined, seedEditorState);
  const [status, setStatus] = useState("No changes yet.");
  const [unverified, setUnverified] = useState<UnverifiedAction | null>(null);
  const treeRef = useRef<HTMLUListElement | null>(null);

  const selectedNode =
    editor.selectedNodeId === null ? undefined : findNode(editor.document, editor.selectedNodeId);

  const handleAddNode = (kind: NodeKind): void => {
    const atLimit = editor.document.nodes.length >= CONTRACT_LIMITS.max_nodes;
    // Always dispatch: the reducer owns the guard and publishes the reason as a notice.
    dispatch({ type: "node/add", kind });
    setStatus(
      atLimit
        ? "No node was added. The reason is shown in the notice."
        : `Added a ${kindLabel(kind)} node. It is selected and ready to rename.`,
    );
  };

  const handleSelect = (id: NodeId | null): void => {
    dispatch({ type: "node/select", id });
  };

  const handleMove = (id: NodeId, position: Point): void => {
    dispatch({ type: "node/move", id, position });
    setStatus(`Moved ${id} to x=${String(position.x)}, y=${String(position.y)}. Position is view data.`);
  };

  const handleRename = (id: NodeId, label: string): void => {
    dispatch({ type: "node/rename", id, label });
    setStatus(`Renamed ${id} to “${label}”.`);
  };

  const handleChangeKind = (id: NodeId, kind: NodeKind): void => {
    const refusal = kindChangeRefusal(editor.document, id, kind);
    // Always dispatch: the reducer re-checks and its notice is what the alert region renders.
    dispatch({ type: "node/changeKind", id, kind });
    setStatus(
      refusal === null
        ? `Changed ${id} to kind ${kindLabel(kind)}. Its configuration was reset to the permitted defaults for that kind.`
        : "Kind not changed. The reason is shown in the notice.",
    );
  };

  const handleConfigure = (id: NodeId, configuration: NodeConfigurationInput): void => {
    dispatch({ type: "node/configure", id, configuration });
    setStatus(`Updated the permitted configuration of ${id}.`);
  };

  const handleDelete = (id: NodeId): void => {
    const refusal = deleteRefusal(editor.document, id);
    const removedEdgeCount = edgesTouching(editor.document, id).length;
    // Always dispatch: the reducer re-checks and its notice is what the alert region renders.
    dispatch({ type: "node/delete", id });

    if (refusal !== null) {
      // Nothing was deleted, so focus must not move as though it had been.
      setStatus("Not deleted. The reason is shown in the notice.");
      return;
    }
    setStatus(
      `Deleted ${id} and ${String(removedEdgeCount)} edge(s) that touched it. Focus moved to the system tree.`,
    );
    // The tree is the accessible path to the graph, so it is the sensible place to land.
    treeRef.current?.focus();
  };

  const handleUndo = (): void => {
    dispatch({ type: "history/undo" });
    setStatus("Undid the last change.");
  };

  const handleRedo = (): void => {
    dispatch({ type: "history/redo" });
    setStatus("Redid the last change.");
  };

  /**
   * Applies a document only when the authoritative validator accepted it.
   *
   * Three outcomes, deliberately distinct: accepted (load), rejected (refuse and say why), and
   * unknown (the validator is unreachable). Unknown is never treated as accepted.
   */
  const loadAfterValidation = async (graph: Graph): Promise<void> => {
    setStatus("Asking the authoritative validator…");
    const verdict = await validateWithDomain(graph);

    if (verdict.kind === "invalid") {
      setUnverified(null);
      setStatus(
        `Load refused. The validator rejected the stored document: ${summariseErrors(verdict.report)}. The editor is unchanged.`,
      );
      return;
    }
    if (verdict.kind === "unreachable") {
      setUnverified({ action: "load", graph, message: verdict.message });
      setStatus(
        `The stored document is structurally valid, but the validator is unreachable (${verdict.message}), so semantic rules were NOT verified (unchecked: ${UNCHECKED_SEMANTIC_RULES.join(", ")}). Nothing was loaded.`,
      );
      return;
    }

    setUnverified(null);
    dispatch({ type: "document/load", graph });
    setStatus(
      `Loaded ${String(graph.nodes.length)} nodes and ${String(graph.edges.length)} edges. The authoritative validator accepted the document (report ${verdict.report.report_version}).`,
    );
  };

  /** Writes a document only after the authoritative validator accepted it. */
  const persistAfterValidation = async (graph: Graph): Promise<void> => {
    setStatus("Asking the authoritative validator…");
    const verdict = await validateWithDomain(graph);

    if (verdict.kind === "invalid") {
      setUnverified(null);
      setStatus(
        `Save refused. The validator rejected the document: ${summariseErrors(verdict.report)}. Nothing was written.`,
      );
      return;
    }
    if (verdict.kind === "unreachable") {
      setUnverified({ action: "save", graph, message: verdict.message });
      setStatus(
        `The document is structurally valid, but the validator is unreachable (${verdict.message}), so semantic rules were NOT verified (unchecked: ${UNCHECKED_SEMANTIC_RULES.join(", ")}). Nothing was written.`,
      );
      return;
    }

    setUnverified(null);
    writeGraph(graph, verdict.report.report_version);
  };

  const writeGraph = (graph: Graph, reportVersion: string): void => {
    const result = saveGraph(graph);
    if (result.ok) {
      setStatus(
        `Saved ${String(graph.nodes.length)} nodes and ${String(graph.edges.length)} edges. The authoritative validator accepted the document (report ${reportVersion}).`,
      );
    } else {
      setStatus(
        `Save failed. Nothing was written and any stored document is unchanged. ${result.message}`,
      );
    }
  };

  /**
   * Performs the action the user explicitly asked for after an unreachable verdict.
   *
   * The status text states that verification did not happen, so the result is never presented as a
   * validated document.
   */
  const applyWithoutVerification = (): void => {
    if (unverified === null) {
      return;
    }
    const { action, graph, message } = unverified;
    setUnverified(null);

    if (action === "load") {
      dispatch({ type: "document/load", graph });
      setStatus(
        `Loaded ${String(graph.nodes.length)} nodes and ${String(graph.edges.length)} edges WITHOUT semantic verification (validator unreachable: ${message}). The document may be invalid.`,
      );
      return;
    }

    const result = saveGraph(graph);
    setStatus(
      result.ok
        ? `Saved ${String(graph.nodes.length)} nodes and ${String(graph.edges.length)} edges WITHOUT semantic verification (validator unreachable: ${message}). The document may be invalid.`
        : `Save failed. Nothing was written. ${result.message}`,
    );
  };

  const handleSave = (): void => {
    // Persist the contract document only: positions and selection are view data and are dropped here.
    void persistAfterValidation(toGraph(editor));
  };

  const handleLoad = (): void => {
    const result = loadStoredGraph();
    if (!result.ok) {
      // A document the local structural check rejects is never sent anywhere or partially applied.
      setStatus(`Load failed. The editor is unchanged. ${result.message}`);
      return;
    }
    void loadAfterValidation(result.value.graph);
  };

  return (
    <>
      <header className="app-header">
        <h1>Azmuth HLD</h1>
        <p className="app-subtitle">
          System Graph workbench spike. The editor holds {String(editor.document.nodes.length)} nodes
          and {String(editor.document.edges.length)} edges. No simulation has run.
        </p>
        <HealthIndicator state={health} />
      </header>

      <Toolbar
        canUndo={canUndo(editor)}
        canRedo={canRedo(editor)}
        onAddNode={handleAddNode}
        onUndo={handleUndo}
        onRedo={handleRedo}
        onSave={handleSave}
        onLoad={handleLoad}
      />

      <main className="workbench">
        <section aria-labelledby="tree-heading" className="pane pane-tree">
          <h2 id="tree-heading">System tree</h2>
          <SystemTree
            nodes={editor.document.nodes}
            selectedNodeId={editor.selectedNodeId}
            onSelect={handleSelect}
            containerRef={treeRef}
          />
        </section>

        <section aria-labelledby="canvas-heading" className="pane pane-canvas">
          <h2 id="canvas-heading">Canvas</h2>
          <Canvas
            nodes={editor.document.nodes}
            edges={editor.document.edges}
            layout={editor.layout}
            selectedNodeId={editor.selectedNodeId}
            onSelectNode={handleSelect}
            onMoveNode={handleMove}
          />
        </section>

        <aside aria-labelledby="inspector-heading" className="pane pane-inspector">
          <h2 id="inspector-heading">Inspector</h2>
          <Inspector
            node={selectedNode}
            onRename={handleRename}
            onChangeKind={handleChangeKind}
            onConfigure={handleConfigure}
            onDelete={handleDelete}
          />
        </aside>

        <section aria-labelledby="timeline-heading" className="pane pane-timeline">
          <h2 id="timeline-heading">Causal timeline</h2>
          <p className="empty-state">
            Empty. No simulation has run, so there are no events to show. Simulation events arrive
            with the deterministic engine spike.
          </p>
        </section>
      </main>

      <section className="status-region" aria-labelledby="status-heading">
        <h2 id="status-heading">Status</h2>
        {editor.notice === null ? null : (
          <div className="notice-text" role="alert" aria-label="Workbench notice">
            <p>{editor.notice}</p>
            <Button onClick={() => dispatch({ type: "notice/dismiss" })}>Dismiss</Button>
          </div>
        )}
        {unverified === null ? null : (
          <div className="notice-text" role="alert" aria-label="Unverified document warning">
            <p>
              Semantic rules were NOT verified because the validator is unreachable (
              {unverified.message}). The structural JSON Schema check passed, but the six referential
              rules it cannot express were not applied.
            </p>
            <Button onClick={applyWithoutVerification}>
              {unverified.action === "load"
                ? "Load without semantic verification"
                : "Save without semantic verification"}
            </Button>
          </div>
        )}
        <p role="status" aria-label="Workbench status">
          {status}
        </p>
      </section>

      <footer className="app-footer">
        <Button onClick={recheck}>Recheck API</Button>
      </footer>
    </>
  );
}

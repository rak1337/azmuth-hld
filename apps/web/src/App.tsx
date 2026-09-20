import { useCallback, useEffect, useReducer, useRef, useState } from "react";

import type { NodeId, NodeKind } from "@visulog/contracts";
import { Button } from "@visulog/ui";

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
import { fetchHealth, type HealthState } from "./health";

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

  const handleSave = (): void => {
    // Persist the contract document only: positions and selection are view data and are dropped here.
    const graph = toGraph(editor);
    const result = saveGraph(graph);
    if (result.ok) {
      setStatus(
        `Saved ${String(graph.nodes.length)} nodes and ${String(graph.edges.length)} edges to local storage. ` +
          `The structural JSON Schema check passed; Rust semantic rules were NOT verified (unchecked: ${UNCHECKED_SEMANTIC_RULES.join(", ")}).`,
      );
    } else {
      setStatus(
        `Save failed. Nothing was written and any stored document is unchanged. ${result.message}`,
      );
    }
  };

  const handleLoad = (): void => {
    const result = loadStoredGraph();
    if (result.ok) {
      dispatch({ type: "document/load", graph: result.value.graph });
      setStatus(
        `Loaded ${String(result.value.graph.nodes.length)} nodes and ${String(result.value.graph.edges.length)} edges from local storage. ` +
          `Structurally valid only: Rust semantic rules were NOT verified (unchecked: ${result.value.unchecked_rules.join(", ")}).`,
      );
    } else {
      // A rejected document is never partially applied.
      setStatus(`Load failed. The editor is unchanged. ${result.message}`);
    }
  };

  return (
    <>
      <header className="app-header">
        <h1>VisuLog</h1>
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

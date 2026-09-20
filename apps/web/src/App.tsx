import { useCallback, useEffect, useState } from "react";

import { Button } from "@visulog/ui";

import { fetchHealth, type HealthState } from "./health";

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
      <p className="health" role="status">
        <span aria-hidden="true">[ok]</span> API reached: {state.service} v{state.version}
      </p>
    );
  }
  if (state.kind === "error") {
    return (
      <p className="health" role="status">
        <span aria-hidden="true">[error]</span> API unavailable: {state.message}
      </p>
    );
  }
  return (
    <p className="health" role="status">
      <span aria-hidden="true">[...]</span> Checking API
    </p>
  );
}

/**
 * BOOT-001 workbench shell.
 *
 * Every region is an explicit empty state. No graph, metric, recommendation or evidence is invented;
 * those arrive with GRAPH-001, UI-001 and SIM-001.
 */
export function App() {
  const { state, recheck } = useHealth();

  return (
    <>
      <header className="app-header">
        <h1>VisuLog</h1>
        <p className="app-subtitle">
          Foundation shell. No system graph is loaded and no simulation has run.
        </p>
        <HealthIndicator state={state} />
      </header>

      <main className="workbench">
        <section aria-labelledby="tree-heading" className="pane pane-tree">
          <h2 id="tree-heading">System tree</h2>
          <p>Empty. Hierarchical navigation arrives with the graph contract.</p>
        </section>

        <section aria-labelledby="canvas-heading" className="pane pane-canvas">
          <h2 id="canvas-heading">Canvas</h2>
          <p>Empty. Nodes, edges and editing arrive with the canvas spike.</p>
        </section>

        <aside aria-labelledby="inspector-heading" className="pane pane-inspector">
          <h2 id="inspector-heading">Inspector</h2>
          <p>Empty. Selection details appear once a graph can be selected.</p>
        </aside>

        <section aria-labelledby="timeline-heading" className="pane pane-timeline">
          <h2 id="timeline-heading">Causal timeline</h2>
          <p>Empty. Simulation events arrive with the deterministic engine spike.</p>
        </section>
      </main>

      <footer className="app-footer">
        <Button onClick={recheck}>Recheck API</Button>
      </footer>
    </>
  );
}

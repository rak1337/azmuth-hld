/**
 * The run's state, on the canvas.
 *
 * Four outcomes, four different surfaces, and none of them is a paragraph about future work:
 *
 * - **No run yet** is a genuine empty state with a run affordance.
 * - **Running** says so, and keeps the previous trace's stale figures off the surface.
 * - **A refusal** renders the engine's own typed class and its own words, with the cap it named, the
 *   field it named and the validator paths it reported. A cancellation reads as cancelled.
 * - **An unreachable service** says the run did not happen. That is not a refusal by the engine and
 *   emphatically not a successful run.
 *
 * When a run has completed the overlay states what is animating: how many requests the trace reports in
 * flight, how many the drawing cap left out, and whether the trace is a retained suffix.
 */

import type { Graph } from "@azmuth-hld/contracts";

import { Badge, Button, Icon } from "@azmuth-hld/ui";

import { REFUSAL_TITLES, describeCap } from "./client";
import { failureText, useSimulation } from "./SimulationProvider";
import { formatMs } from "./runInputs";

/** The overlay. */
export function SimulationOverlay({ document }: { readonly document?: Graph }) {
  const { state, frame, report, runNow, playable, drawnParticleCap, runCount, bottleneck } = useSimulation();

  if (state.phase === "empty" || (state.phase === "running" && report === null)) {
    return (
      <div className="sim-overlay" data-testid="sim-overlay" data-phase={state.phase}>
        <div className="sim-overlay__card">
          <p className="sim-overlay__title">
            {state.phase === "running" ? "Simulating this document" : "No run yet"}
          </p>
          <p className="sim-overlay__body">
            {state.phase === "running"
              ? "The engine is deriving the model from the document and executing it."
              : "Run the document to see traffic move: the engine returns per-station figures and a typed trace this surface replays."}
          </p>
          <Button
            variant="primary"
            icon="play"
            data-testid="overlay-run"
            onClick={runNow}
            disabled={state.phase === "running"}
          >
            {state.phase === "running" ? "Running…" : "Run simulation"}
          </Button>
        </div>
      </div>
    );
  }

  if (state.failure !== null) {
    const { failure } = state;
    const isRefusal = failure.kind === "refusal";
    return (
      <div className="sim-overlay sim-overlay--failure" data-testid="sim-overlay" data-phase={state.phase}>
        <div className="sim-overlay__card sim-overlay__card--failure">
          <p className="sim-overlay__title">
            <Icon name={isRefusal ? "alert" : "info"} size={14} />
            {isRefusal ? REFUSAL_TITLES[failure.refusal.code] : "The simulation service did not answer"}
          </p>
          <p className="sim-overlay__body" data-testid="failure-message">
            {failureText(failure)}
          </p>
          {isRefusal ? (
            <>
              <p className="sim-overlay__meta ui-tabular" data-testid="failure-code">
                {`outcome ${state.phase === "refused" ? "refused" : state.phase} · code ${failure.refusal.code}`}
                {failure.refusal.field === undefined ? "" : ` · field ${failure.refusal.field}`}
              </p>
              {failure.refusal.cap === undefined ? null : (
                <p className="sim-overlay__meta ui-tabular" data-testid="failure-cap">
                  {`bounded by ${describeCap({
                    cap: failure.refusal.cap,
                    limit: failure.refusal.limit ?? 0,
                    observed: failure.refusal.observed ?? 0,
                  })}`}
                </p>
              )}
              {(failure.refusal.validator_errors ?? []).length === 0 ? null : (
                <ul className="sim-overlay__list" data-testid="failure-validator">
                  {(failure.refusal.validator_errors ?? []).map((error) => (
                    <li key={`${error.code}:${error.path}`} className="ui-tabular">{`${error.code} (${error.path})`}</li>
                  ))}
                </ul>
              )}
            </>
          ) : (
            <p className="sim-overlay__meta" data-testid="failure-unreachable">
              Nothing was simulated, so nothing here is a result. Check that the API is running and reachable
              at the address this page proxies to.
            </p>
          )}
          <div className="sim-overlay__actions">
            <Button icon="undo" onClick={runNow}>
              Run again
            </Button>
          </div>
        </div>
      </div>
    );
  }

  if (!playable || report === null || frame === null) {
    return null;
  }

  const stationId = bottleneck?.station_id;
  const station = document?.nodes.find(node => node.id === stationId)?.label ?? stationId ?? "none";

  if (state.lens === "flow") return (
    <div className="sim-overlay sim-overlay--live" data-testid="sim-overlay" data-phase="completed">
      <div className="sim-overlay__strip" role="status">
        <Badge tone="ok" dot>{`${String(report.network.completed)} completed`}</Badge>
        {report.network.rejected > 0 ? <Badge tone="warn">{`${String(report.network.rejected)} rejected`}</Badge> : null}
        <span>{report.network.end_to_end_latency.status === "available" ? `${String(report.network.end_to_end_latency.median_ms)} ms median latency` : "Latency unavailable"}</span>
        <span>One request replay</span>
        <details className="sim-run-details"><summary>Run details</summary><div>
          <p>Run {runCount} · {report.network.rejected} rejected</p>
          <p>{Math.round(frame.position)} ms of {frame.coveredMs} ms model time · {frame.inSystem} in system</p>
          <p>Bottleneck: {station}</p>
          {report.truncation.truncated ? <p>Trace truncated: {report.truncation.kept} retained events.</p> : null}
        </div></details>
      </div>
    </div>
  );

  return (
    <div className="sim-overlay sim-overlay--live" data-testid="sim-overlay" data-phase="completed">
      <div className="sim-overlay__strip" role="status">
        <span data-testid="overlay-run-badge">
          <Badge tone="ok" dot>{`run ${String(runCount)}`}</Badge>
        </span>
        <span className="ui-tabular">{`${String(report.network.completed)} completed`}</span>
        <span className="ui-tabular">{`${String(report.network.rejected)} rejected`}</span>
        <span className="ui-tabular">{report.network.end_to_end_latency.status === "available" ? `${String(report.network.end_to_end_latency.median_ms)} ms median latency` : "Latency unavailable · no completed requests"}</span>
        <span className="ui-tabular" data-testid="overlay-flying">
          {`${String(frame.particles.filter((particle) => particle.onEdge).length)} in flight`}
        </span>
        <span className="ui-tabular" data-testid="overlay-in-system">
          {`${String(frame.inSystem)} in system`}
        </span>
        <span className="ui-tabular" data-testid="overlay-bottleneck">
          {`Bottleneck: ${station}`}
        </span>
        <span className="ui-tabular" data-testid="overlay-window">
          {`${formatMs(Math.round(frame.position))} of ${formatMs(frame.coveredMs)}`}
        </span>
        {report.truncation.truncated ? (
          <span data-testid="overlay-truncated">
            <Badge tone="warn" dot>{`trace truncated at ${String(report.truncation.kept)} events`}</Badge>
          </span>
        ) : null}
        {frame.particlesNotDrawn > 0 ? (
          <span data-testid="overlay-drawing-cap">
            <Badge tone="warn">{`drawing ${String(drawnParticleCap)} of ${String(frame.particleCount)} requests`}</Badge>
          </span>
        ) : null}
      </div>
    </div>
  );
}

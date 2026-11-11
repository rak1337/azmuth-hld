import { ReadQuorumTrial } from './comparisons/ReadQuorumTrial';
import { physicalReadSummary } from './physicalReadSummary';
import { asyncHandoffSummary } from './asyncHandoffSummary';
import { writeAckSummary } from './writeAckSummary';
import { CircuitEvidence } from './evidence/CircuitEvidence';
import { ReplicationEvidence } from './evidence/ReplicationEvidence';
import { ShardEvidence } from './evidence/ShardEvidence';
import { workloadFailures } from './workloadFailures';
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

import { doubledWireSettings, wireComparison } from "./comparisons/wireComparison";
import type { RunSettings } from "./runInputs";
import { memo } from "react";
import type { SimulationReport } from "./types";
import type { Graph } from "@azmuth-hld/contracts";

import { Badge, Button, Icon } from "@azmuth-hld/ui";

import { REFUSAL_TITLES, describeCap } from "./client";
import { failureText, useSimulation } from "./SimulationProvider";

/** The overlay. */
export function SimulationOverlay({ document }: { readonly document?: Graph }) {
  const { state, frame, report, runNow, playable, runCount, bottleneck, settings, setSettings, previousReport } = useSimulation();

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

  return (
    <div className="sim-overlay sim-overlay--live" data-testid="sim-overlay" data-phase="completed">
      <div className="sim-overlay__strip" role="status">
        {settings.pathTarget ? <span title="Isolated wired path study">{settings.id}</span> : null}
        <span data-testid="overlay-run-badge"><Badge tone={report.network.truncated_journeys>0 ? "warn" : "ok"} dot>{`${String(report.network.completed)} ${report.network.truncated_journeys>0 ? "ended" : "completed"}`}</Badge></span>
        {report.network.truncated_journeys>0 ? <Badge tone="warn">{report.network.truncated_journeys} hop limited</Badge> : null}
        {report.network.rejected > 0 ? <Badge tone="warn">{`${String(report.network.rejected)} rejected`}</Badge> : null}
        <span>{report.network.end_to_end_latency.status === "available" ? `Typical time ${report.network.end_to_end_latency.median_ms < 1 ? "under 1" : String(report.network.end_to_end_latency.median_ms)} ms` : "Time not measured"}</span>
        <details className="sim-run-details"><summary>Run details</summary><div>
          {report.network.truncated_journeys>0 ? <p>{report.network.truncated_journeys} journeys ended at the hop limit. Ending counts and latency include these unfinished workflows; they are excluded from capacity comparisons.</p> : null}
          {report.workloads?.length ? <table aria-label="Workload results"><thead><tr><th>Workload</th><th>Entered</th><th>{report.network.truncated_journeys>0 ? "Ended" : "Done"}</th><th>Rejected</th><th>Active</th><th>p95</th></tr></thead><tbody>{report.workloads.map(workload => <tr key={workload.id}><th scope="row">{workload.id}</th><td>{workload.ingress_arrivals}</td><td>{workload.completed}</td><td>{workload.rejected}</td><td>{workload.in_system}</td><td>{workload.end_to_end_latency.status === "available" ? `${workload.end_to_end_latency.p95_ms} ms` : "Unavailable"}</td></tr>)}</tbody></table> : null}
          {report.workloads?.map(workload => <div key={workload.id} className="sim-workload-evidence"><details className="sim-workload-facts"><summary>{workload.id}</summary><p>{workloadFailures(workload)}. {asyncHandoffSummary(workload,report.network.truncated_journeys>0)} {report.model.run.workloads?.find(input => input.id===workload.id)?.physical_read_quorum ? physicalReadSummary(workload) : null} {report.model.run.workloads?.find(input => input.id===workload.id)?.write_ack_copies != null ? writeAckSummary(workload) : null} {workload.retries_scheduled ?? "Unavailable"} retries scheduled; {workload.failovers ?? "Unavailable"} failovers.</p>{report.model.run.workloads?.find(input => input.id===workload.id)?.physical_read_quorum ? <ReadQuorumTrial report={report} previous={previousReport} id={workload.id} settings={settings} onSettings={setSettings} stale={state.stale} /> : null}</details></div>)}
          <CircuitEvidence report={report} /><ReplicationEvidence report={report} previous={previousReport} settings={settings} onSettings={setSettings} stale={state.stale} /><ShardEvidence report={report} previous={previousReport} settings={settings} onSettings={setSettings} stale={state.stale} /><WireRunFacts report={report} previous={previousReport} settings={settings} onSettings={setSettings} stale={state.stale} />
          <p>Run {runCount} · {report.network.rejected} rejected</p>
          <p>{Math.round(frame.position)} ms of {frame.coveredMs} ms model time · {frame.truncated || frame.inventoryKnown === false ? "frame inventory unavailable from partial routing trace" : `${frame.inSystem} in system`}</p>
          <p>Bottleneck: {station}</p>
          {report.truncation.truncated ? <p data-testid="overlay-truncated">trace truncated: {report.truncation.kept} retained events. End-of-run active requests: {report.network.in_system}.</p> : null}
        </div></details>
      </div>
    </div>
  );

}

const WireRunFacts = memo(function WireRunFacts({ report, previous, settings, onSettings, stale }: { report: SimulationReport; previous: SimulationReport | null; settings: RunSettings; onSettings: (settings: RunSettings) => void; stale: boolean }) {
  return (report.links?.length ? <details><summary>Wire throughput and waiting</summary>
            <p>Full-run serialization evidence; waiting counts are at the observation boundary. Completed payload bytes exclude partial transmissions and are not delivered-application bytes. Read replies inherit the read connection’s bandwidth unless a reverse declaration exists.</p>
            {[...report.links].sort((a,b) => b.waiting - a.waiting || (b.utilisation_permille ?? 0) - (a.utilisation_permille ?? 0)).slice(0,20).map(link => <p key={`${link.from}->${link.to}`}><strong>{link.from} → {link.to}{link.reply ? " (carries read replies)" : ""}</strong>: {link.departures} sent, {link.deliveries} arrivals processed; {link.waiting} waiting, {link.transmitting} serializing, {link.propagating} propagating, {link.arrival_pending} arrival pending. {link.completed_payload_bytes} bytes in completed payloads{report.covered_ms > 0 ? ` (${(link.completed_payload_bytes / report.covered_ms * 1000).toFixed(1)} bytes/s over the observed window)` : ''}. {link.utilisation_permille == null ? link.bandwidth_bytes_per_sec === null ? 'Unlimited serialization capacity.' : 'Serialization occupancy unavailable.' : `${link.utilisation_permille / 10}% serialization-slot occupancy.`}{link.waiting > 0 ? ' A wire queue is observed; additional component workers cannot raise the configured wire bandwidth.' : ''}{wireComparison(report,previous,link.from,link.to) ? <><br />{wireComparison(report,previous,link.from,link.to)}</> : null}{link.waiting > 0 && doubledWireSettings(settings,link) ? <button type="button" disabled={stale} onClick={() => { const next = doubledWireSettings(settings,link); if (next) onSettings(next); }}>Try 2× bandwidth: {link.from} → {link.to}</button> : null}</p>)}
            {report.links.length > 20 ? <small>Showing the 20 wires with the most waiting work and serialization occupancy.</small> : null}
          </details> : null);
});

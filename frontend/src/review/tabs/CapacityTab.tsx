/** The capacity and cost tab: the instances each component needs, solved by engine runs, and what they cost. */

import { useState } from "react";

import { Badge, Button } from "@azmuth-hld/ui";
import { type Graph } from "@azmuth-hld/contracts";

import { useSimulation } from "../../sim/SimulationProvider";
import { DEFAULT_PRICES, estimateCost, FALLBACK_PRICE, formatDollars, HOURS_PER_MONTH, priceFor, type Prices } from "../cost";
import {
  scalableNodes,
  solveCapacity,
  rateIsRounded,
  type SolverLoad,
  SOLVER_MAX_INSTANCES,
  STUDY_DURATION_MS,
  type SolverResult,
} from "../studies";
import { formatLatency, formatPercentile, formatRate } from "../summary";

import { loadTargets } from "../targets";
import { loadPrices, NumberInput, savePrices, useStudy } from "./shared";

export function CapacityTab({ document }: { readonly document: Graph }) {
  const { report, settings } = useSimulation();
  const nodes = scalableNodes(document);
  const [nodeId, setNodeId] = useState(nodes[0]?.id ?? "");
  const [rps, setRps] = useState<number | null>(Math.round(1000 / settings.arrivalIntervalMs));
  const targets = loadTargets(document.graph_id);
  const [p99, setP99] = useState<number | null>(targets.p99Ms ?? 250);
  const solver = useStudy<{ readonly result: SolverResult; readonly label: string; readonly p99: number }>();
  const [prices, setPrices] = useState<Prices>(loadPrices);
  const cost = report ? estimateCost(report, prices) : null;
  const kinds = cost ? [...new Set(cost.rows.map((row) => row.kind))] : [];
  const label = (id: string) => document.nodes.find((node) => node.id === id)?.label ?? id;

  return (
    <div className="review-tab">
      <section className="review-section" aria-labelledby="review-solver">
        <h3 id="review-solver">How many instances?</h3>
        <p className="review-hint">
          Runs the design at a load and finds the fewest copies of one component that turn nothing away and keep p99 under the target. Each trial is a {STUDY_DURATION_MS / 1000}-second engine run with your other settings.
        </p>
        {nodes.length === 0 ? (
          <p className="review-hint">This design has no service or worker to scale. Their copy counts are what the engine reads.</p>
        ) : (
          <>
            <div className="review-grid">
              <label className="review-field">
                <span className="review-field__label">Component</span>
                <select value={nodeId} onChange={(event) => setNodeId(event.target.value)} data-testid="solver-node">
                  {nodes.map((node) => <option key={node.id} value={node.id}>{node.label}</option>)}
                </select>
              </label>
              <NumberInput label="Load" unit="req/s" min={1} value={rps} onChange={setRps} testId="solver-rps" />
              <NumberInput label="p99 target" unit="ms" min={1} value={p99} onChange={setP99} testId="solver-p99" />
            </div>
            <div className="review-actions">
              <Button
                size="sm"
                variant="primary"
                icon="gauge"
                disabled={solver.pending || !nodeId || !rps || !p99}
                data-testid="solver-run"
                onClick={() => solver.start(async (signal) => ({ result: await solveCapacity(document, settings, nodeId, rps!, p99!, signal), label: label(nodeId), p99: p99! }))}
              >
                {solver.pending ? "Solving…" : "Find the instance count"}
              </Button>
            </div>
            {solver.result ? <SolverAnswer {...solver.result} /> : null}
          </>
        )}
      </section>

      <section className="review-section" aria-labelledby="review-cost">
        <h3 id="review-cost">Estimated cost <Badge tone="warn">Estimate</Badge></h3>
        <p className="review-hint">
          The engine does not simulate cost. This multiplies the instances each component ran in the current run (the time-weighted mean where autoscaling moved them) by an hourly price, over {HOURS_PER_MONTH} hours a month. The prices are placeholders: replace them with yours.
        </p>
        {cost === null ? <p className="review-hint">Run the simulation to see the estimate.</p> : (
          <>
            <div className="review-grid review-grid--prices">
              {kinds.map((kind) => (
                <NumberInput
                  key={kind}
                  label={`${kind.replace(/_/g, " ")} $/hour`}
                  step={0.005}
                  value={priceFor(prices, kind)}
                  onChange={(value) => {
                    const next = { ...prices, [kind]: value ?? (DEFAULT_PRICES[kind] ?? FALLBACK_PRICE) };
                    setPrices(next);
                    savePrices(next);
                  }}
                />
              ))}
            </div>
            <table className="review-table" data-testid="cost-table">
              <thead><tr><th>Component</th><th>Instances</th><th>$/hour</th><th>$/month</th></tr></thead>
              <tbody>
                {cost.rows.filter((row) => row.monthly > 0).map((row) => (
                  <tr key={row.stationId}>
                    <th scope="row">{label(row.stationId)}</th>
                    <td className="ui-tabular">{row.scaled ? row.instances.toFixed(2) : row.instances}{row.scaled ? " (mean)" : ""}</td>
                    <td className="ui-tabular">{row.pricePerHour.toFixed(3)}</td>
                    <td className="ui-tabular">{formatDollars(row.monthly)}</td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr><th scope="row">Total</th><td /><td /><td className="ui-tabular" data-testid="cost-total">{formatDollars(cost.monthly)}</td></tr>
              </tfoot>
            </table>
            {cost.perMillion !== null ? <p className="review-hint">That is {formatDollars(cost.perMillion)} per million completed requests at this run's completion rate.</p> : null}
            {Object.keys(prices).length ? <Button size="sm" variant="ghost" onClick={() => { setPrices({}); savePrices({}); }}>Reset prices to placeholders</Button> : null}
          </>
        )}
      </section>
    </div>
  );
}

function SolverAnswer({ result, label, p99 }: { readonly result: SolverResult; readonly label: string; readonly p99: number }) {
  return (
    <div className="review-answer" data-testid="solver-answer" data-status={result.status}>
      {result.status === "solved" ? (
        <p>
          <strong className="ui-tabular">{result.instances}</strong> {result.instances === 1 ? "copy" : "copies"} of {label} meet it: p99 {formatPercentile(result.summary.p99, result.summary)}, nothing turned away, at {formatRate(result.summary.throughputPerS)} completed.
        </p>
      ) : result.status === "unreachable" ? (
        <p>Even {SOLVER_MAX_INSTANCES} copies of {label} do not meet a p99 of {p99} ms with nothing turned away. Something else limits this path: look at the bottleneck after a run at this load.</p>
      ) : (
        <p className="review-error" role="alert">The engine did not run a trial: {result.message}</p>
      )}
      {result.trials.length ? (
        <p className="review-hint ui-tabular">
          Tried: {[...result.trials].sort((a, b) => a.instances - b.instances).map((trial) => `${String(trial.instances)} → ${formatLatency(trial.p99)}${trial.rejected ? `, ${String(trial.rejected)} turned away` : ""}`).join(" · ")}
          {"load" in result ? ` (one arrival every ${String(result.load.intervalMs)} ms)` : ""}
        </p>
      ) : null}
      {"load" in result ? <SolverLoadNote load={result.load} /> : null}
    </div>
  );
}

function SolverLoadNote({ load }: { readonly load: SolverLoad }) {
  const notes: string[] = [];
  if (rateIsRounded(load.requestedPerSecond, load.ratePerSecond)) {
    notes.push(`The engine spaces arrivals in whole milliseconds, so the trials ran ${formatRate(load.ratePerSecond)} rather than ${formatRate(load.requestedPerSecond)}.`);
  }
  if (load.setAsideWorkloads > 0) {
    notes.push(`The trials send one steady load down the main path; the run's ${load.setAsideWorkloads === 1 ? "workload was" : `${String(load.setAsideWorkloads)} workloads were`} set aside.`);
  }
  if (notes.length === 0) return null;
  return <p className="review-hint" data-testid="solver-load-note">{notes.join(" ")}</p>;
}

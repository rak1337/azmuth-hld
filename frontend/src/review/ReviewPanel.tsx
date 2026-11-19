/**
 * The design review: does this design meet its targets, what does it need, what does it cost, how does
 * it fail, and how much do the answers lean on the assumptions.
 *
 * Every figure on these tabs is from an engine run: the current run, or a short study run the tab makes
 * with one stated change. Cost is the one estimate, and it is labelled as one: engine-reported instance
 * counts multiplied by prices the reader can edit.
 */

import { useEffect, useMemo, useRef, useState } from "react";

import { Badge, Button, Icon } from "@azmuth-hld/ui";
import { NOT_MODELLED, type AutoscalePolicy, type Graph } from "@azmuth-hld/contracts";

import { useSimulation } from "../sim/SimulationProvider";
import type { RunSettings } from "../sim/runInputs";
import { pinBaseline, useBaseline } from "./baseline";
import { compareRows, compareWarnings } from "./compare";
import { DEFAULT_PRICES, estimateCost, FALLBACK_PRICE, formatDollars, HOURS_PER_MONTH, priceFor, type Prices } from "./cost";
import {
  endpointMix,
  evenShares,
  failureDrills,
  mixRoutes,
  mixWorkloads,
  sharesFromWorkloads,
  planDrills,
  scalableNodes,
  sensitivity,
  SHAPES,
  shapeWindows,
  shapeWorkload,
  solveCapacity,
  SOLVER_MAX_INSTANCES,
  STUDY_DURATION_MS,
  trafficShapes,
  withWorkload,
  withWorkloads,
  type DrillResult,
  type MixResult,
  type SensitivityRow,
  type ShapeResult,
  type SolverResult,
  type StudyRun,
} from "./studies";
import { formatLatency, formatRate, formatShare, summarize } from "./summary";
import { browserDownload } from "../export/download";
import { ciCheckFile, ciCheckFilename } from "./ciCheck";
import { allPass, checkTargets, loadTargets, saveTargets, type Targets } from "./targets";
import "./review.css";

type TabId = "targets" | "capacity" | "failures" | "traffic" | "assumptions";

const TABS: readonly { readonly id: TabId; readonly label: string }[] = [
  { id: "targets", label: "Targets" },
  { id: "capacity", label: "Capacity & cost" },
  { id: "failures", label: "Failures" },
  { id: "traffic", label: "Traffic" },
  { id: "assumptions", label: "Assumptions" },
];

/** One study at a time per tab, cancelled when the tab unmounts or a new one starts. */
function useStudy<T>() {
  const [state, setState] = useState<{ readonly pending: boolean; readonly result: T | null }>({ pending: false, result: null });
  const abort = useRef<AbortController | null>(null);
  useEffect(() => () => abort.current?.abort(), []);
  const start = (work: (signal: AbortSignal) => Promise<T>) => {
    abort.current?.abort();
    const controller = new AbortController();
    abort.current = controller;
    setState((current) => ({ pending: true, result: current.result }));
    void work(controller.signal).then((result) => {
      if (!controller.signal.aborted) setState({ pending: false, result });
    });
  };
  return { ...state, start };
}

function NumberInput({ label, value, onChange, min = 0, step = 1, unit, testId }: {
  readonly label: string;
  readonly value: number | null;
  readonly onChange: (next: number | null) => void;
  readonly min?: number;
  readonly step?: number;
  readonly unit?: string;
  readonly testId?: string;
}) {
  return (
    <label className="review-field">
      <span className="review-field__label">{label}</span>
      <span className="review-field__control">
        <input
          className="ui-tabular"
          type="number"
          inputMode="decimal"
          min={min}
          step={step}
          value={value ?? ""}
          placeholder="off"
          data-testid={testId}
          onChange={(event) => {
            const raw = event.target.value.trim();
            const next = raw === "" ? null : Number(raw);
            onChange(next === null || (Number.isFinite(next) && next >= min) ? next : value);
          }}
        />
        {unit ? <span className="review-field__unit">{unit}</span> : null}
      </span>
    </label>
  );
}

function Verdict({ pass }: { readonly pass: boolean | null }) {
  if (pass === null) return <Badge tone="neutral">Not judged</Badge>;
  return pass ? <Badge tone="ok">Pass</Badge> : <Badge tone="error">Fail</Badge>;
}

function failed(run: StudyRun) {
  return run.ok ? null : <p className="review-error" role="alert">The engine did not run this: {run.message}</p>;
}

/* ---------------------------------------------------------------------------------------------- */

function TargetsTab({ document }: { readonly document: Graph }) {
  const { report, settings } = useSimulation();
  const graphId = document.graph_id;
  const [targets, setTargets] = useState<Targets>(() => loadTargets(graphId));
  const baseline = useBaseline(graphId);
  const update = (change: Partial<Targets>) => {
    const next = { ...targets, ...change };
    setTargets(next);
    saveTargets(graphId, next);
  };
  const summary = report ? summarize(report) : null;
  const checks = summary ? checkTargets(summary, targets) : [];
  const verdict = allPass(checks);
  const prices = loadPrices();

  return (
    <div className="review-tab">
      <section className="review-section" aria-labelledby="review-targets">
        <h3 id="review-targets">Service-level targets</h3>
        <p className="review-hint">Saved in this browser for this design. Leave a field empty to stop checking it.</p>
        <div className="review-grid">
          <NumberInput label="p99 latency at most" unit="ms" value={targets.p99Ms} onChange={(p99Ms) => update({ p99Ms })} testId="target-p99" />
          <NumberInput
            label="Turned away at most"
            unit="%"
            step={0.1}
            value={targets.maxErrorPermille === null ? null : targets.maxErrorPermille / 10}
            onChange={(share) => update({ maxErrorPermille: share === null ? null : Math.round(share * 10) })}
            testId="target-errors"
          />
          <NumberInput label="Throughput at least" unit="/s" value={targets.minThroughputPerS} onChange={(minThroughputPerS) => update({ minThroughputPerS })} testId="target-throughput" />
        </div>
        <div className="review-actions">
          <Button
            size="sm"
            variant="secondary"
            icon="download"
            data-testid="download-ci-check"
            onClick={() => {
              const file = ciCheckFile(document, settings, targets);
              browserDownload.save(ciCheckFilename(document), new Blob([`${JSON.stringify(file, null, 2)}\n`], { type: "application/json;charset=utf-8" }));
            }}
          >
            Download CI check
          </Button>
        </div>
        <p className="review-hint">The file holds this design, these settings and these targets. Commit it and run <code>azmuth-check</code> in CI to fail a change that misses a target.</p>
        {summary === null ? (
          <p className="review-hint">Run the simulation to check these targets.</p>
        ) : (
          <>
            <p className="review-verdict" data-testid="review-verdict" data-pass={verdict === null ? "none" : String(verdict)}>
              <Verdict pass={verdict} /> {verdict === null ? "No target can be judged from this run." : verdict ? "This run meets every target." : "This run misses at least one target."}
            </p>
            <table className="review-table">
              <thead><tr><th>Target</th><th>Wanted</th><th>This run</th><th /></tr></thead>
              <tbody>
                {checks.map((check) => (
                  <tr key={check.id} data-testid={`target-row-${check.id}`}>
                    <th scope="row">{check.label}</th>
                    <td className="ui-tabular">{check.target}</td>
                    <td className="ui-tabular">{check.actual}</td>
                    <td><Verdict pass={check.pass} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </>
        )}
      </section>

      <section className="review-section" aria-labelledby="review-compare">
        <h3 id="review-compare">Compare with a baseline</h3>
        <p className="review-hint">Pin this run, change the design or the settings, and read both side by side. Keep the seed and the traffic the same for a fair comparison.</p>
        <div className="review-actions">
          <Button
            size="sm"
            variant="secondary"
            icon="tag"
            disabled={report === null}
            data-testid="pin-baseline"
            onClick={() => {
              if (report) pinBaseline({ graphId, label: `Run at ${new Date().toLocaleTimeString()}`, report, settings });
            }}
          >
            {baseline ? "Pin this run instead" : "Pin this run as baseline"}
          </Button>
          {baseline ? <Button size="sm" variant="ghost" onClick={() => pinBaseline(null)}>Unpin</Button> : null}
        </div>
        {baseline && summary && report ? (
          <>
            {compareWarnings(summarize(baseline.report), summary).map((warning) => (
              <p key={warning} className="review-warning" role="note"><Icon name="warn" size={13} /> {warning}</p>
            ))}
            <table className="review-table" data-testid="compare-table">
              <thead><tr><th>Measure</th><th>Baseline</th><th>Now</th></tr></thead>
              <tbody>
                {compareRows(summarize(baseline.report), summary, {
                  baseline: estimateCost(baseline.report, prices).monthly,
                  current: estimateCost(report, prices).monthly,
                }).map((row) => (
                  <tr key={row.label} data-better={row.better === null ? undefined : String(row.better)}>
                    <th scope="row">{row.label}</th>
                    <td className="ui-tabular">{row.baseline}</td>
                    <td className="ui-tabular">{row.current}{row.better === null ? null : row.better ? " ▲" : " ▼"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <p className="review-hint">▲ better, ▼ worse than the baseline. Pinned: {baseline.label}.</p>
          </>
        ) : null}
      </section>
    </div>
  );
}

/* ---------------------------------------------------------------------------------------------- */

const PRICE_KEY = "azmuth.review.prices";

function loadPrices(): Prices {
  try {
    const raw = globalThis.localStorage?.getItem(PRICE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    return Object.fromEntries(Object.entries(parsed).filter((entry): entry is [string, number] => typeof entry[1] === "number" && entry[1] >= 0));
  } catch {
    return {};
  }
}

function savePrices(prices: Prices): void {
  try {
    globalThis.localStorage?.setItem(PRICE_KEY, JSON.stringify(prices));
  } catch {
    // A convenience only; the prices still apply until the page reloads.
  }
}

function CapacityTab({ document }: { readonly document: Graph }) {
  const { report, settings } = useSimulation();
  const nodes = scalableNodes(document);
  const [nodeId, setNodeId] = useState(nodes[0]?.id ?? "");
  const [rps, setRps] = useState<number | null>(Math.round(1000 / settings.arrivalIntervalMs));
  const targets = loadTargets(document.graph_id);
  const [p99, setP99] = useState<number | null>(targets.p99Ms ?? 250);
  const solver = useStudy<SolverResult>();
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
                onClick={() => solver.start((signal) => solveCapacity(document, settings, nodeId, rps!, p99!, signal))}
              >
                {solver.pending ? "Solving…" : "Find the instance count"}
              </Button>
            </div>
            {solver.result ? <SolverAnswer result={solver.result} label={label(nodeId)} p99={p99 ?? 0} /> : null}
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
          <strong className="ui-tabular">{result.instances}</strong> {result.instances === 1 ? "copy" : "copies"} of {label} meet it: p99 {formatLatency(result.summary.p99)}, nothing turned away, at {formatRate(result.summary.throughputPerS)} completed.
        </p>
      ) : result.status === "unreachable" ? (
        <p>Even {SOLVER_MAX_INSTANCES} copies of {label} do not meet a p99 of {p99} ms with nothing turned away. Something else limits this path: look at the bottleneck after a run at this load.</p>
      ) : (
        <p className="review-error" role="alert">The engine did not run a trial: {result.message}</p>
      )}
      {result.trials.length ? (
        <p className="review-hint ui-tabular">
          Tried: {[...result.trials].sort((a, b) => a.instances - b.instances).map((trial) => `${String(trial.instances)} → ${formatLatency(trial.p99)}${trial.rejected ? `, ${String(trial.rejected)} turned away` : ""}`).join(" · ")}
          {"intervalMs" in result ? ` (one arrival every ${String(result.intervalMs)} ms)` : ""}
        </p>
      ) : null}
    </div>
  );
}

/* ---------------------------------------------------------------------------------------------- */

function FailuresTab({ document }: { readonly document: Graph }) {
  const { settings, updateSettings, armReplay } = useSimulation();
  const plan = useMemo(() => planDrills(document, settings), [document, settings]);
  const drills = useStudy<readonly DrillResult[]>();
  const label = (id: string) => document.nodes.find((node) => node.id === id)?.label ?? id;

  if (plan === null) {
    return <div className="review-tab"><p className="review-hint">Wire at least two components to run failure drills.</p></div>;
  }
  return (
    <div className="review-tab">
      <section className="review-section" aria-labelledby="review-drills">
        <h3 id="review-drills">Failure drills</h3>
        <p className="review-hint">
          Sends your traffic along the longest path, {plan.path.map(label).join(" → ")}, and breaks its last component, {label(plan.dependency)}, in different ways. Each drill is a {STUDY_DURATION_MS / 1000}-second engine run.
          {plan.backup === null ? ` Add a second ${document.nodes.find((node) => node.id === plan.dependency)?.kind.replace(/_/g, " ") ?? "copy"} wired from ${label(plan.caller)} to drill failover too.` : ""}
        </p>
        <div className="review-actions">
          <Button size="sm" variant="primary" icon="alert" disabled={drills.pending} data-testid="drills-run" onClick={() => drills.start((signal) => failureDrills(document, settings, plan, signal))}>
            {drills.pending ? "Running drills…" : drills.result ? "Run the drills again" : "Run the drills"}
          </Button>
        </div>
        {drills.result ? (
          <ol className="review-drills" data-testid="drill-results">
            {drills.result.map((drill) => (
              <li key={drill.id} className="review-drill" data-testid={`drill-${drill.id}`}>
                <div className="review-drill__head">
                  <strong>{drill.title}</strong>
                  <Button
                    size="sm"
                    variant="ghost"
                    icon="play"
                    onClick={() => {
                      armReplay();
                      updateSettings({ ...withWorkload(settings, drill.workload), maxTraceEvents: settings.maxTraceEvents, bucketMs: settings.bucketMs });
                    }}
                  >
                    Watch
                  </Button>
                </div>
                <p className="review-hint">{drill.change}</p>
                {drill.run.ok ? (
                  <dl className="review-facts ui-tabular">
                    <div><dt>p99</dt><dd>{formatLatency(drill.run.summary.p99)}</dd></div>
                    <div><dt>Turned away</dt><dd>{drill.run.summary.rejected.toLocaleString()} ({formatShare(drill.run.summary.errorPermille)})</dd></div>
                    {drill.retries ? <div><dt>Retries</dt><dd>{drill.retries.toLocaleString()}</dd></div> : null}
                    {drill.circuitBlocked ? <div><dt>Blocked by breaker</dt><dd>{drill.circuitBlocked.toLocaleString()}</dd></div> : null}
                    {drill.deadlineExpired ? <div><dt>Past deadline</dt><dd>{drill.deadlineExpired.toLocaleString()}</dd></div> : null}
                    {drill.failovers ? <div><dt>Failed over</dt><dd>{drill.failovers.toLocaleString()}</dd></div> : null}
                  </dl>
                ) : failed(drill.run)}
              </li>
            ))}
          </ol>
        ) : null}
        <p className="review-hint">Timeouts and retries declared on individual wires are not simulated yet; these drills set them on the workload instead.</p>
      </section>
    </div>
  );
}

/* ---------------------------------------------------------------------------------------------- */

function ShapePreview({ windows, intervalMs }: { readonly windows: ReturnType<typeof shapeWindows>; readonly intervalMs: number }) {
  const segments = 20;
  const rates = Array.from({ length: segments }, (_, index) => {
    const at = ((index + 0.5) / segments) * STUDY_DURATION_MS;
    const window = (windows ?? []).find((candidate) => candidate.start_ms <= at && at < candidate.end_ms);
    return 1000 / (window?.arrival_interval_ms ?? intervalMs);
  });
  const peak = Math.max(...rates);
  return (
    <svg className="review-shape" viewBox={`0 0 ${String(segments * 6)} 24`} preserveAspectRatio="none" aria-hidden="true">
      {rates.map((rate, index) => {
        const height = Math.max(2, (rate / peak) * 22);
        return <rect key={index} x={index * 6 + 0.5} y={24 - height} width={5} height={height} rx={1} />;
      })}
    </svg>
  );
}

function EndpointMix({ document }: { readonly document: Graph }) {
  const { settings, updateSettings } = useSimulation();
  const routes = useMemo(() => mixRoutes(document, settings.ingress), [document, settings.ingress]);
  const routeKey = routes.map((route) => route.id).join("\u0000");
  const startingShares = () => sharesFromWorkloads(routes, settings.workloads) ?? evenShares(routes);
  const [shares, setShares] = useState(startingShares);
  const [sharesFor, setSharesFor] = useState(routeKey);
  if (sharesFor !== routeKey) {
    setSharesFor(routeKey);
    setShares(startingShares());
  }
  const mix = useStudy<MixResult>();
  const label = (id: string) => document.nodes.find((node) => node.id === id)?.label ?? id;
  const total = routes.reduce((sum, route) => sum + (shares[route.id] ?? 0), 0);
  const rate = 1000 / settings.arrivalIntervalMs;
  const workloads = mixWorkloads(routes, shares, settings);
  const ready = total === 100 && workloads.length > 0;

  return (
    <section className="review-section" aria-labelledby="review-mix" data-testid="endpoint-mix">
      <h3 id="review-mix">Endpoint mix</h3>
      {routes.length < 2 ? <p className="review-hint">A mix needs at least two places a request can end, such as a database and a search index behind the same service.</p> : (
        <>
          <p className="review-hint">Real traffic is not one request repeated. Split the run's {formatRate(rate)} across the routes from {label(routes[0]!.path[0]!)}, run them together so they share every component they have in common, and read each route on its own.</p>
          <table className="review-table review-mix ui-tabular">
            <thead>
              <tr><th scope="col">Route</th><th scope="col">Share</th><th scope="col">Finished</th><th scope="col">p99</th><th scope="col">Turned away</th></tr>
            </thead>
            <tbody>
              {routes.map((route) => {
                const result = mix.result?.routes.find((candidate) => candidate.id === route.id);
                return (
                  <tr key={route.id} data-testid={`mix-${route.id}`}>
                    <th scope="row">
                      <strong>{label(route.id)}</strong>
                      <small className="review-mix__path">{route.path.map(label).join(" → ")}</small>
                    </th>
                    <td>
                      <span className="review-field__control">
                        <input
                          className="ui-tabular"
                          type="number"
                          inputMode="numeric"
                          min={0}
                          max={100}
                          step={1}
                          aria-label={`Share for ${label(route.id)}`}
                          value={shares[route.id] ?? 0}
                          data-testid={`mix-share-${route.id}`}
                          onChange={(event) => {
                            const next = Number(event.target.value);
                            if (Number.isFinite(next) && next >= 0 && next <= 100) setShares({ ...shares, [route.id]: Math.round(next) });
                          }}
                        />
                        <span className="review-field__unit">%</span>
                      </span>
                    </td>
                    {result ? (
                      <>
                        <td>{result.completed.toLocaleString()}<small>/{result.arrivals.toLocaleString()}</small></td>
                        <td>{result.p99Ms === null ? "–" : formatLatency(result.p99Ms)}</td>
                        <td>{result.rejected.toLocaleString()}</td>
                      </>
                    ) : <td colSpan={3} className="review-mix__idle">{mix.result?.run.ok && (shares[route.id] ?? 0) === 0 ? "No share" : "–"}</td>}
                  </tr>
                );
              })}
            </tbody>
          </table>
          <p className={total === 100 ? "review-hint" : "review-error"} role={total === 100 ? undefined : "alert"} data-testid="mix-total">
            Shares add up to {total}%{total === 100 ? "." : "; make them add up to 100% to run the mix."}
          </p>
          <div className="review-actions">
            <Button size="sm" variant="secondary" icon="shuffle" disabled={!ready || mix.pending} data-testid="mix-run" onClick={() => mix.start((signal) => endpointMix(document, settings, workloads, signal))}>
              {mix.pending ? "Running…" : "Run the mix"}
            </Button>
            <Button size="sm" variant="ghost" data-testid="mix-even" onClick={() => setShares(evenShares(routes))}>Split evenly</Button>
            <Button size="sm" variant="ghost" disabled={!ready} data-testid="mix-apply" onClick={() => updateSettings(withWorkloads(settings, workloads))}>Use for the run</Button>
          </div>
          {mix.result ? (mix.result.run.ok ? (
            <dl className="review-facts ui-tabular" data-testid="mix-overall">
              <div><dt>Overall p99</dt><dd>{formatLatency(mix.result.run.summary.p99)}</dd></div>
              <div><dt>Turned away</dt><dd>{mix.result.run.summary.rejected.toLocaleString()}</dd></div>
            </dl>
          ) : failed(mix.result.run)) : null}
        </>
      )}
    </section>
  );
}

function TrafficTab({ document }: { readonly document: Graph }) {
  const { settings, updateSettings } = useSimulation();
  const plan = useMemo(() => planDrills(document, settings), [document, settings]);
  const shapes = useStudy<readonly ShapeResult[]>();
  const nodes = scalableNodes(document);
  const policy = settings.autoscaling?.[0];
  const [scaleNode, setScaleNode] = useState(policy?.node_id ?? nodes[0]?.id ?? "");
  const setPolicy = (change: Partial<AutoscalePolicy> | null) => {
    if (change === null) {
      updateSettings({ autoscaling: undefined });
      return;
    }
    const base: AutoscalePolicy = policy ?? { node_id: scaleNode, min_servers: 1, max_servers: 8, target_utilisation_permille: 700, interval_ms: 1_000, warmup_ms: 500 };
    updateSettings({ autoscaling: [{ ...base, ...change }] });
  };

  return (
    <div className="review-tab">
      <section className="review-section" aria-labelledby="review-arrivals">
        <h3 id="review-arrivals">Arrivals and the slow tail</h3>
        <p className="review-hint">These change the current run. Real traffic bunches up, and a few requests are always much slower than the rest; both move p99 far more than the average.</p>
        <div className="review-grid">
          <label className="review-field">
            <span className="review-field__label">Arrivals</span>
            <select value={settings.arrivalProcess ?? "even"} data-testid="arrival-process" onChange={(event) => updateSettings({ arrivalProcess: event.target.value === "random" ? "random" : undefined })}>
              <option value="even">Evenly spaced</option>
              <option value="random">Random (Poisson), same mean rate</option>
            </select>
          </label>
          <label className="review-field review-field--check">
            <input type="checkbox" checked={settings.slowTail !== undefined} data-testid="slow-tail" onChange={(event) => updateSettings({ slowTail: event.target.checked ? { permille: 10, factor: 10 } : undefined })} />
            <span className="review-field__label">Slow tail</span>
          </label>
          {settings.slowTail ? (
            <>
              <NumberInput label="Slow share" unit="%" step={0.1} min={0.1} value={settings.slowTail.permille / 10} onChange={(share) => share !== null && updateSettings({ slowTail: { ...settings.slowTail!, permille: Math.min(1000, Math.max(1, Math.round(share * 10))) } })} />
              <NumberInput label="Slowdown" unit="×" min={2} value={settings.slowTail.factor} onChange={(factor) => factor !== null && updateSettings({ slowTail: { ...settings.slowTail!, factor: Math.round(factor) } })} />
            </>
          ) : null}
        </div>
      </section>

      <section className="review-section" aria-labelledby="review-autoscale">
        <h3 id="review-autoscale">Autoscaling</h3>
        <p className="review-hint">Adds or removes copies to hold a target busy share, checked on an interval. New copies take the warm-up before they serve, so a sudden burst still queues.</p>
        {nodes.length === 0 ? <p className="review-hint">Only services and workers scale here.</p> : (
          <>
            <div className="review-grid">
              <label className="review-field">
                <span className="review-field__label">Component</span>
                <select value={policy?.node_id ?? scaleNode} data-testid="autoscale-node" onChange={(event) => { setScaleNode(event.target.value); if (policy) setPolicy({ node_id: event.target.value }); }}>
                  {nodes.map((node) => <option key={node.id} value={node.id}>{node.label}</option>)}
                </select>
              </label>
              <label className="review-field review-field--check">
                <input type="checkbox" checked={policy !== undefined} data-testid="autoscale-on" onChange={(event) => setPolicy(event.target.checked ? {} : null)} />
                <span className="review-field__label">Autoscale it</span>
              </label>
            </div>
            {policy ? (
              <div className="review-grid">
                <NumberInput label="Fewest copies" min={1} value={policy.min_servers} onChange={(value) => value !== null && setPolicy({ min_servers: Math.round(value) })} />
                <NumberInput label="Most copies" min={1} value={policy.max_servers} onChange={(value) => value !== null && setPolicy({ max_servers: Math.round(value) })} />
                <NumberInput label="Target busy" unit="%" min={1} value={policy.target_utilisation_permille / 10} onChange={(value) => value !== null && setPolicy({ target_utilisation_permille: Math.min(1000, Math.round(value * 10)) })} />
                <NumberInput label="Check every" unit="ms" min={1} value={policy.interval_ms} onChange={(value) => value !== null && setPolicy({ interval_ms: Math.round(value) })} />
                <NumberInput label="Warm-up" unit="ms" value={policy.warmup_ms} onChange={(value) => value !== null && setPolicy({ warmup_ms: Math.round(value) })} />
              </div>
            ) : null}
          </>
        )}
      </section>

      <section className="review-section" aria-labelledby="review-shapes">
        <h3 id="review-shapes">Traffic shapes</h3>
        {plan === null ? <p className="review-hint">Wire at least two components to compare traffic shapes.</p> : (
          <>
            <p className="review-hint">The same mean traffic, shaped three ways, along {plan.path.map((id) => document.nodes.find((node) => node.id === id)?.label ?? id).join(" → ")}.</p>
            <div className="review-actions">
              <Button size="sm" variant="secondary" icon="shuffle" disabled={shapes.pending} data-testid="shapes-run" onClick={() => shapes.start((signal) => trafficShapes(document, settings, plan.path, signal))}>
                {shapes.pending ? "Running…" : "Compare shapes"}
              </Button>
            </div>
            <ul className="review-shapes">
              {SHAPES.map((shape) => {
                const result = shapes.result?.find((candidate) => candidate.id === shape.id);
                return (
                  <li key={shape.id} data-testid={`shape-${shape.id}`}>
                    <div className="review-drill__head">
                      <strong>{shape.title}</strong>
                      <Button size="sm" variant="ghost" onClick={() => updateSettings(withWorkload(settings, shapeWorkload(plan.path, settings, shape.id)))}>Use for the run</Button>
                    </div>
                    <ShapePreview windows={shapeWindows(shape.id, settings.arrivalIntervalMs, STUDY_DURATION_MS)} intervalMs={settings.arrivalIntervalMs} />
                    <p className="review-hint">{shape.change}</p>
                    {result ? (result.run.ok ? (
                      <dl className="review-facts ui-tabular">
                        <div><dt>p99</dt><dd>{formatLatency(result.run.summary.p99)}</dd></div>
                        <div><dt>Turned away</dt><dd>{result.run.summary.rejected.toLocaleString()}</dd></div>
                        <div><dt>Deepest queue</dt><dd>{result.peakQueue.toLocaleString()}</dd></div>
                      </dl>
                    ) : failed(result.run)) : null}
                  </li>
                );
              })}
            </ul>
          </>
        )}
      </section>

      <EndpointMix document={document} />
    </div>
  );
}

/* ---------------------------------------------------------------------------------------------- */

function AssumptionsTab({ document }: { readonly document: Graph }) {
  const { report, settings } = useSimulation();
  const study = useStudy<readonly SensitivityRow[]>();
  const services = Object.entries(settings.serviceMs).filter((entry): entry is [string, number] => typeof entry[1] === "number");

  return (
    <div className="review-tab">
      <section className="review-section" aria-labelledby="review-stated">
        <h3 id="review-stated">What this run assumes</h3>
        <ul className="review-list">
          <li>Service time per kind: {services.map(([kind, ms]) => `${kind.replace(/_/g, " ")} ${String(ms)} ms`).join(", ")}. The design itself carries none; edit them under Settings.</li>
          <li>One arrival every {settings.arrivalIntervalMs} ms ({formatRate(1000 / settings.arrivalIntervalMs)}), {settings.arrivalProcess === "random" ? "randomly spaced" : "evenly spaced"}.</li>
          <li>{settings.queueCapacity === null ? "Queues never fill." : `Each component queues at most ${String(settings.queueCapacity)} requests.`}</li>
          {(report?.model.assumptions ?? []).map((assumption) => <li key={assumption}>{assumption}</li>)}
        </ul>
      </section>

      <section className="review-section" aria-labelledby="review-sensitivity">
        <h3 id="review-sensitivity">How much the answer leans on them</h3>
        <p className="review-hint">Reruns the design with service times and traffic moved by half in each direction. If p99 or the turned-away count swings a lot, measure that number before trusting the design.</p>
        <div className="review-actions">
          <Button size="sm" variant="secondary" icon="sliders" disabled={study.pending} data-testid="sensitivity-run" onClick={() => study.start((signal) => sensitivity(document, settings, signal))}>
            {study.pending ? "Running…" : "Test sensitivity"}
          </Button>
        </div>
        {study.result ? (
          <table className="review-table" data-testid="sensitivity-table">
            <thead><tr><th>Change</th><th>p99</th><th>Turned away</th></tr></thead>
            <tbody>
              {study.result.map((row) => (
                <tr key={row.label}>
                  <th scope="row">{row.label}</th>
                  {row.run.ok ? (
                    <>
                      <td className="ui-tabular">{formatLatency(row.run.summary.p99)}</td>
                      <td className="ui-tabular">{row.run.summary.rejected.toLocaleString()} ({formatShare(row.run.summary.errorPermille)})</td>
                    </>
                  ) : <td colSpan={2}>{row.run.message}</td>}
                </tr>
              ))}
            </tbody>
          </table>
        ) : null}
      </section>

      <section className="review-section" aria-labelledby="review-not-modelled">
        <h3 id="review-not-modelled">What the engine does not model</h3>
        <ul className="review-list" data-testid="not-modelled">
          {NOT_MODELLED.map((item) => <li key={item}>{item}</li>)}
        </ul>
      </section>
    </div>
  );
}

/* ---------------------------------------------------------------------------------------------- */

export function ReviewPanel({ document }: { readonly document: Graph }) {
  const [tab, setTab] = useState<TabId>("targets");
  return (
    <div className="review">
      <div className="review-tabs" role="tablist" aria-label="Review">
        {TABS.map((candidate) => (
          <button
            key={candidate.id}
            type="button"
            role="tab"
            id={`review-tab-${candidate.id}`}
            aria-selected={tab === candidate.id}
            aria-controls="review-tabpanel"
            data-testid={`review-tab-${candidate.id}`}
            className="review-tabs__tab"
            onClick={() => setTab(candidate.id)}
          >
            {candidate.label}
          </button>
        ))}
      </div>
      <div id="review-tabpanel" role="tabpanel" aria-labelledby={`review-tab-${tab}`}>
        {tab === "targets" ? <TargetsTab document={document} /> : null}
        {tab === "capacity" ? <CapacityTab document={document} /> : null}
        {tab === "failures" ? <FailuresTab document={document} /> : null}
        {tab === "traffic" ? <TrafficTab document={document} /> : null}
        {tab === "assumptions" ? <AssumptionsTab document={document} /> : null}
      </div>
    </div>
  );
}

export type { RunSettings };

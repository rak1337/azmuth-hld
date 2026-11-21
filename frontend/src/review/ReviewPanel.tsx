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
import { DEFAULT_DURATION_MS, type RunSettings } from "../sim/runInputs";
import { logReplay, parseRequestLog } from "./requestLog";
import { defaultSessionPlan, MAX_SESSION_STEPS, sessionLoad, type SessionPlan } from "./sessions";
import { pinBaseline, useBaseline } from "./baseline";
import { FIXTURE_DURATION_MS, runBenchmarks, TOLERANCE, type Comparison, type FixtureOutcome } from "./benchmarks";
import { compareRows, compareWarnings } from "./compare";
import { DEFAULT_PRICES, estimateCost, FALLBACK_PRICE, formatDollars, HOURS_PER_MONTH, priceFor, type Prices } from "./cost";
import {
  endpointMix,
  evenShares,
  failureDrills,
  mainFlow,
  mixRoutes,
  mixWorkloads,
  offeredRates,
  scheduledArrivals,
  sharesFromWorkloads,
  planDrills,
  scalableNodes,
  sensitivity,
  trafficFactor,
  SHAPES,
  shapeWindows,
  shapeWorkload,
  solveCapacity,
  rateIsRounded,
  type SolverLoad,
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
import { formatLatency, formatPercentile, formatRate, formatShare, summarize } from "./summary";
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
            step={0.01}
            value={targets.maxErrorPermille === null ? null : Number((targets.maxErrorPermille / 10).toFixed(4))}
            onChange={(share) => update({ maxErrorPermille: share === null ? null : share * 10 })}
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
              <Verdict pass={verdict} /> {verdict === null ? (checks.length ? "Not every target can be judged from this run." : "No target can be judged from this run.") : verdict ? "This run meets every target." : "This run misses at least one target."}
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
                    <div><dt>p99</dt><dd>{formatPercentile(drill.run.summary.p99, drill.run.summary)}</dd></div>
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
    const interval = window?.arrival_interval_ms ?? intervalMs;
    return interval > 0 ? 1000 / interval : 0;
  });
  return <RateBars rates={rates} peak={Math.max(...rates)} />;
}

/** Offered load over time as bars; `peak` is shared when several are compared. */
function RateBars({ rates, peak }: { readonly rates: readonly number[]; readonly peak: number }) {
  return (
    <svg className="review-shape" viewBox={`0 0 ${String(rates.length * 6)} 24`} preserveAspectRatio="none" aria-hidden="true">
      {rates.map((rate, index) => {
        const height = rate === 0 ? 0 : Math.max(2, (rate / Math.max(peak, Number.EPSILON)) * 22);
        return <rect key={index} x={index * 6 + 0.5} y={24 - height} width={5} height={height} rx={1} />;
      })}
    </svg>
  );
}

const PREVIEW_SLICES = 32;

/**
 * The workloads the run will send instead of its steady load (an imported trace's replay, a mix, a shape),
 * with the load each one offers over the run, as the engine schedules it. Without this the only sign of a
 * replay is the run's odd duration.
 */
function RunTraffic({ document }: { readonly document: Graph }) {
  const { settings, updateSettings } = useSimulation();
  const workloads = settings.workloads ?? [];
  if (workloads.length === 0) return null;
  const label = (id: string) => document.nodes.find((node) => node.id === id)?.label ?? id;
  const series = workloads.map((workload) => ({ workload, rates: offeredRates(workload, PREVIEW_SLICES), arrivals: scheduledArrivals(workload) }));
  const peak = Math.max(...series.flatMap((entry) => entry.rates));
  const total = series.reduce((sum, entry) => sum + entry.arrivals, 0);
  const longest = Math.max(...workloads.map((workload) => workload.duration_ms));
  return (
    <section className="review-section" aria-labelledby="review-run-traffic" data-testid="run-traffic">
      <h3 id="review-run-traffic">Traffic in this run</h3>
      <p className="review-hint">
        The run sends {workloads.length === 1 ? "this workload" : `these ${String(workloads.length)} workloads`} instead of its steady load: {total.toLocaleString()} arrivals over {formatSeconds(longest)}. Bars share one scale, peak {formatRate(peak)}.
      </p>
      <ul className="review-shapes">
        {series.map(({ workload, rates, arrivals }) => (
          <li key={workload.id} data-testid={`run-workload-${workload.id}`}>
            <div className="review-drill__head">
              <strong>{label(workload.path[workload.path.length - 1] ?? workload.id)}</strong>
              <span className="review-hint ui-tabular">{arrivals.toLocaleString()} arrivals{workload.traffic_windows?.length ? ` · ${String(workload.traffic_windows.length)} windows` : ""}</span>
            </div>
            <RateBars rates={rates} peak={peak} />
            <p className="review-hint review-mix__path">{workload.path.map(label).join(" → ")}</p>
          </li>
        ))}
      </ul>
      <div className="review-actions">
        <Button size="sm" variant="ghost" data-testid="run-traffic-clear" onClick={() => updateSettings({ workloads: undefined, durationMs: DEFAULT_DURATION_MS })}>Back to steady load</Button>
      </div>
    </section>
  );
}

/** Endpoint rows past this many are summed into one line, so a log with hundreds of ids stays readable. */
const LOG_ROWS = 8;

function LogReplay({ document }: { readonly document: Graph }) {
  const { settings, updateSettings } = useSimulation();
  const input = useRef<HTMLInputElement>(null);
  const [result, setResult] = useState<{ readonly name: string; readonly outcome: ReturnType<typeof logReplay> } | null>(null);
  const label = (id: string) => document.nodes.find((node) => node.id === id)?.label ?? id;
  const main = mainFlow(document, settings.ingress);
  const read = async (file: File) => {
    const outcome = logReplay(document, parseRequestLog(await file.text()), settings.ingress);
    setResult({ name: file.name, outcome });
    if (outcome.replay) updateSettings({ workloads: outcome.replay.workloads, durationMs: outcome.replay.durationMs, pathSource: undefined, pathTarget: undefined });
  };
  const endpoints = result?.outcome.endpoints ?? [];
  const shown = endpoints.slice(0, LOG_ROWS);
  const rest = endpoints.slice(LOG_ROWS);
  const restRequests = rest.reduce((sum, entry) => sum + entry.requests, 0);

  return (
    <section className="review-section" aria-labelledby="review-log" data-testid="log-replay">
      <h3 id="review-log">Replay a request log</h3>
      <p className="review-hint">
        Send this design the traffic a web server logged, at the times it logged it. Each endpoint goes down the route its path names (<code>/orders/42</code> to <em>orders db</em>); the rest follow the main flow{main ? ` to ${label(main[main.length - 1]!)}` : ""}. Reads Nginx and Apache access logs, load-balancer logs and JSON lines; the file stays in this browser.
      </p>
      <input
        ref={input}
        type="file"
        accept=".log,.txt,.json,.jsonl,.ndjson,text/plain,application/json"
        hidden
        data-testid="log-file"
        onChange={(event) => {
          const file = event.target.files?.[0];
          event.target.value = "";
          if (file) void read(file);
        }}
      />
      <div className="review-actions">
        <Button size="sm" variant="secondary" data-testid="log-choose" disabled={main === null} onClick={() => input.current?.click()}>Choose a log…</Button>
      </div>
      {result ? (
        <div className="review-log" role="status" data-testid="log-result">
          {shown.length > 0 ? (
            <table className="review-table ui-tabular">
              <caption className="review-hint">{result.name}: where each endpoint went</caption>
              <thead>
                <tr><th scope="col">Endpoint</th><th scope="col">Requests</th><th scope="col">Route ends at</th></tr>
              </thead>
              <tbody>
                {shown.map((entry) => (
                  <tr key={entry.endpoint} data-testid="log-endpoint">
                    <th scope="row">{entry.endpoint}</th>
                    <td>{entry.requests.toLocaleString()}</td>
                    <td>{entry.routeEnd ? label(entry.routeEnd) : <span className="review-hint">main flow</span>}</td>
                  </tr>
                ))}
                {rest.length > 0 ? (
                  <tr>
                    <th scope="row">{rest.length.toLocaleString()} more endpoints</th>
                    <td>{restRequests.toLocaleString()}</td>
                    <td />
                  </tr>
                ) : null}
              </tbody>
            </table>
          ) : null}
          {result.outcome.notes.map((note) => <p key={note} className="review-hint">{note}</p>)}
        </div>
      ) : null}
    </section>
  );
}

const formatSeconds = (ms: number) => (ms < 10_000 ? `${(ms / 1000).toFixed(2)} s` : `${(ms / 1000).toFixed(1)} s`);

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
          <p className="review-hint">Real traffic is not one request repeated. Split the run's {formatRate(rate)} across the routes from {label(routes[0]!.path[0]!)}, run them together so they share every component they have in common, and read each route on its own. This study sets the run's own workloads aside and sends only this mix.</p>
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
              <div><dt>Overall p99</dt><dd>{formatPercentile(mix.result.run.summary.p99, mix.result.run.summary)}</dd></div>
              <div><dt>Turned away</dt><dd>{mix.result.run.summary.rejected.toLocaleString()}</dd></div>
            </dl>
          ) : failed(mix.result.run)) : null}
        </>
      )}
    </section>
  );
}

function UserSessions({ document }: { readonly document: Graph }) {
  const { settings, updateSettings } = useSimulation();
  const routes = useMemo(() => mixRoutes(document, settings.ingress), [document, settings.ingress]);
  const routeKey = routes.map((route) => route.id).join("\u0000");
  const [plan, setPlan] = useState<SessionPlan>(() => defaultSessionPlan(routes));
  const [planFor, setPlanFor] = useState(routeKey);
  if (planFor !== routeKey) {
    setPlanFor(routeKey);
    setPlan(defaultSessionPlan(routes));
  }
  const study = useStudy<MixResult>();
  const label = (id: string) => document.nodes.find((node) => node.id === id)?.label ?? id;
  const load = useMemo(() => sessionLoad(routes, plan), [routes, plan]);
  const totalRates = useMemo(() => {
    const series = load.workloads.map((workload) => offeredRates(workload, PREVIEW_SLICES));
    return Array.from({ length: PREVIEW_SLICES }, (_, slice) => series.reduce((sum, rates) => sum + rates[slice]!, 0));
  }, [load]);
  const ready = load.workloads.length > 0 && plan.sessionsPerSecond > 0;
  const setStep = (index: number, change: Partial<SessionPlan["steps"][number]>) =>
    setPlan({ ...plan, steps: plan.steps.map((step, at) => (at === index ? { ...step, ...change } : step)) });

  return (
    <section className="review-section" aria-labelledby="review-sessions" data-testid="user-sessions">
      <h3 id="review-sessions">User sessions</h3>
      {routes.length === 0 ? <p className="review-hint">Sessions need a flow from an entry to a place a request ends.</p> : (
        <>
          <p className="review-hint">People do not send one request and leave. Each session takes these steps in order, pausing between them, and only some go on to the next. Warm sessions are already under way when the run starts; cold ones all begin with it, as after a launch or an outage, so the later steps start late and the load builds. A session does not stop when one of its steps is turned away: the share that goes on is the same either way. This study sets the run's own workloads aside and sends only these sessions.</p>
          <div className="review-grid">
            <NumberInput label="Sessions starting" unit="/s" min={0.1} step={1} testId="sessions-rate" value={plan.sessionsPerSecond} onChange={(rate) => rate !== null && rate > 0 && setPlan({ ...plan, sessionsPerSecond: rate })} />
            <label className="review-field review-field--check">
              <input type="checkbox" checked={plan.cold} data-testid="sessions-cold" onChange={(event) => setPlan({ ...plan, cold: event.target.checked })} />
              <span className="review-field__label">Cold start</span>
            </label>
          </div>
          <table className="review-table review-mix ui-tabular">
            <thead>
              <tr><th scope="col">Step</th><th scope="col">Go on</th><th scope="col">Pause</th><th scope="col">Finished</th><th scope="col">p99</th><th scope="col"><span className="ui-visually-hidden">Remove</span></th></tr>
            </thead>
            <tbody>
              {plan.steps.map((step, index) => {
                const shaped = load.steps[index]!;
                const result = shaped.workload ? study.result?.routes.find((candidate) => candidate.id === shaped.workload!.id) : undefined;
                return (
                  <tr key={index} data-testid="session-step">
                    <th scope="row">
                      <span className="review-sessions__step">{String(index + 1)}</span>
                      <select aria-label={`Route for step ${String(index + 1)}`} value={step.routeId} data-testid={`session-route-${String(index + 1)}`} onChange={(event) => setStep(index, { routeId: event.target.value })}>
                        {routes.map((route) => <option key={route.id} value={route.id}>{label(route.id)}</option>)}
                      </select>
                      <small className="review-mix__path">{Math.round(shaped.reach * 1000) / 10}% of sessions{plan.cold && index > 0 ? ` · from ${(shaped.startsAtMs / 1000).toFixed(1)} s` : ""}</small>
                    </th>
                    <td>
                      {index === 0 ? <span className="review-hint">all</span> : (
                        <span className="review-field__control">
                          <input className="ui-tabular" type="number" inputMode="numeric" min={0} max={100} step={1} aria-label={`Share going on to step ${String(index + 1)}`} value={step.continuePercent} data-testid={`session-continue-${String(index + 1)}`}
                            onChange={(event) => { const next = Number(event.target.value); if (Number.isFinite(next) && next >= 0 && next <= 100) setStep(index, { continuePercent: Math.round(next) }); }} />
                          <span className="review-field__unit">%</span>
                        </span>
                      )}
                    </td>
                    <td>
                      {index === 0 ? <span className="review-hint">–</span> : (
                        <span className="review-field__control">
                          <input className="ui-tabular" type="number" inputMode="decimal" min={0} step={0.5} aria-label={`Pause before step ${String(index + 1)}`} value={step.thinkMs / 1000} data-testid={`session-pause-${String(index + 1)}`}
                            onChange={(event) => { const next = Number(event.target.value); if (Number.isFinite(next) && next >= 0) setStep(index, { thinkMs: Math.round(next * 1000) }); }} />
                          <span className="review-field__unit">s</span>
                        </span>
                      )}
                    </td>
                    {result ? (
                      <>
                        <td>{result.completed.toLocaleString()}<small>/{result.arrivals.toLocaleString()}</small></td>
                        <td>{result.p99Ms === null ? "–" : formatLatency(result.p99Ms)}</td>
                      </>
                    ) : <td colSpan={2} className="review-mix__idle">{shaped.workload === null && study.result ? "Nothing sent" : "–"}</td>}
                    <td>
                      {index > 0 ? <Button size="sm" variant="ghost" aria-label={`Remove step ${String(index + 1)}`} data-testid={`session-remove-${String(index + 1)}`} onClick={() => setPlan({ ...plan, steps: plan.steps.filter((_, at) => at !== index) })}>×</Button> : null}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          <div className="review-sessions__load" data-testid="sessions-load">
            <RateBars rates={totalRates} peak={Math.max(...totalRates)} />
            <p className="review-hint ui-tabular">
              {load.requestsPerSession.toFixed(2)} requests a session · {formatRate(plan.sessionsPerSecond * load.requestsPerSession)} once every step is under way · about {Math.round(load.concurrent).toLocaleString()} sessions in progress at once
            </p>
          </div>
          {load.notes.map((note) => <p key={note} className="review-hint">{note}</p>)}
          <div className="review-actions">
            <Button size="sm" variant="secondary" icon="play" disabled={!ready || study.pending} data-testid="sessions-run" onClick={() => study.start((signal) => endpointMix(document, settings, load.workloads, signal))}>
              {study.pending ? "Running…" : "Run the sessions"}
            </Button>
            <Button size="sm" variant="ghost" disabled={plan.steps.length >= MAX_SESSION_STEPS} data-testid="sessions-add" onClick={() => setPlan({ ...plan, steps: [...plan.steps, { routeId: routes[Math.min(plan.steps.length, routes.length - 1)]!.id, continuePercent: 50, thinkMs: 5_000 }] })}>Add a step</Button>
            <Button size="sm" variant="ghost" disabled={!ready} data-testid="sessions-apply" onClick={() => updateSettings(withWorkloads(settings, load.workloads))}>Use for the run</Button>
          </div>
          {study.result ? (study.result.run.ok ? (
            <dl className="review-facts ui-tabular" data-testid="sessions-overall">
              <div><dt>Overall p99</dt><dd>{formatPercentile(study.result.run.summary.p99, study.result.run.summary)}</dd></div>
              <div><dt>Turned away</dt><dd>{study.result.run.summary.rejected.toLocaleString()}</dd></div>
            </dl>
          ) : failed(study.result.run)) : null}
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
      <RunTraffic document={document} />
      <LogReplay document={document} />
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
            <p className="review-hint">The same mean traffic, shaped three ways, along {plan.path.map((id) => document.nodes.find((node) => node.id === id)?.label ?? id).join(" → ")}. Each shape sets the run's own workloads aside and sends only this path.</p>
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
                        <div><dt>p99</dt><dd>{formatPercentile(result.run.summary.p99, result.run.summary)}</dd></div>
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
      <UserSessions document={document} />
    </div>
  );
}

/* ---------------------------------------------------------------------------------------------- */

function formatComparison(comparison: Comparison, value: number): string {
  if (comparison.unit === "%") return `${value.toFixed(1)}%`;
  return `${value.toFixed(value < 100 ? 1 : 0)} ms`;
}

/** Fixtures with a known answer, so a reader can see how closely the engine keeps to queueing theory. */
function Benchmarks() {
  const study = useStudy<readonly FixtureOutcome[]>();
  const outcomes = study.result;
  const verdict = outcomes === null ? null : outcomes.every((outcome) => !("error" in outcome) && outcome.comparisons.every((comparison) => comparison.agrees));
  return (
    <section className="review-section" aria-labelledby="review-benchmarks" data-testid="benchmarks">
      <h3 id="review-benchmarks">Check the engine against theory</h3>
      <p className="review-hint">
        Runs one server with a fixed service time for {String(FIXTURE_DURATION_MS / 60_000)} simulated minutes, where queueing theory knows the answer: even arrivals never wait, and random ones follow the M/D/1 queue. Even arrivals must match exactly; random ones within {String(TOLERANCE.share * 100)}% or {String(TOLERANCE.floorMs)} ms, and the busy share within {String(TOLERANCE.utilisationPoints)} points. Your design is not involved.
      </p>
      <div className="review-actions">
        <Button size="sm" variant="secondary" icon="check" disabled={study.pending} data-testid="benchmarks-run" onClick={() => study.start((signal) => runBenchmarks(signal))}>
          {study.pending ? "Running…" : "Run the benchmarks"}
        </Button>
      </div>
      {outcomes ? (
        <>
          <p className="review-verdict" data-testid="benchmarks-verdict" data-pass={String(verdict)}>
            <Verdict pass={verdict} /> {verdict ? "The engine agrees with theory on every fixture." : "The engine strays from theory on at least one fixture."}
          </p>
          <table className="review-table" data-testid="benchmarks-table">
            <thead><tr><th>Fixture</th><th>Measure</th><th>Theory</th><th>Engine</th><th><span className="ui-visually-hidden">Result</span></th></tr></thead>
            <tbody>
              {outcomes.map((outcome) => "error" in outcome ? (
                <tr key={outcome.fixture.id} data-testid="benchmark-row">
                  <th scope="row">{outcome.fixture.title}</th>
                  <td colSpan={4}>The engine did not run this: {outcome.error}</td>
                </tr>
              ) : outcome.comparisons.map((comparison, index) => (
                <tr key={`${outcome.fixture.id}-${comparison.quantity}`} data-testid="benchmark-row" data-agrees={String(comparison.agrees)}>
                  {index === 0 ? (
                    <th scope="rowgroup" rowSpan={outcome.comparisons.length}>
                      {outcome.fixture.title}
                      <span className="review-benchmarks__samples">{outcome.samples.toLocaleString()} requests</span>
                    </th>
                  ) : null}
                  <td>{comparison.quantity}</td>
                  <td className="ui-tabular">{formatComparison(comparison, comparison.theory)}</td>
                  <td className="ui-tabular">{formatComparison(comparison, comparison.engine)}</td>
                  <td><Verdict pass={comparison.agrees} /></td>
                </tr>
              )))}
            </tbody>
          </table>
        </>
      ) : null}
    </section>
  );
}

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
          {(settings.workloads?.length ?? 0) > 0 ? (
            <li data-testid="assumed-arrivals">
              {String(settings.workloads!.length)} {settings.workloads!.length === 1 ? "workload sets" : "workloads set"} the arrivals, {settings.arrivalProcess === "random" ? "randomly spaced" : "evenly spaced"}; the run’s own interval is not used.
              {settings.arrivalProcess === "random" && settings.workloads!.some((workload) => (workload.traffic_windows?.length ?? 0) > 0)
                ? " With random spacing each traffic window sends a random number of requests at random times inside it, so a replay keeps its recorded timing only with even arrivals."
                : ""}
            </li>
          ) : (
            <li data-testid="assumed-arrivals">One arrival every {settings.arrivalIntervalMs} ms ({formatRate(1000 / settings.arrivalIntervalMs)}), {settings.arrivalProcess === "random" ? "randomly spaced" : "evenly spaced"}.</li>
          )}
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
            <thead><tr><th>Change</th><th>Arrivals</th><th>p99</th><th>Turned away</th></tr></thead>
            <tbody>
              {study.result.map((row) => {
                const factor = trafficFactor(study.result![0]!.run, row.run);
                return (
                <tr key={row.label}>
                  <th scope="row">{row.label}</th>
                  {row.run.ok ? (
                    <>
                      <td className="ui-tabular" data-testid="sensitivity-arrivals">{row.run.summary.arrivals.toLocaleString()}{factor !== null && Math.abs(factor - 1) > 0.005 ? ` (×${factor.toFixed(2)})` : ""}</td>
                      <td className="ui-tabular">{formatPercentile(row.run.summary.p99, row.run.summary)}</td>
                      <td className="ui-tabular">{row.run.summary.rejected.toLocaleString()} ({formatShare(row.run.summary.errorPermille)})</td>
                    </>
                  ) : <td colSpan={3}>{row.run.message}</td>}
                </tr>
                );
              })}
            </tbody>
          </table>
        ) : null}
      </section>

      <Benchmarks />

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

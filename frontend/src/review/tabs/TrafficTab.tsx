/** The traffic tab: load shapes, request-log replay, the endpoint mix and user sessions. */

import { useMemo, useRef, useState } from "react";

import { Button } from "@azmuth-hld/ui";
import { type AutoscalePolicy, type Graph } from "@azmuth-hld/contracts";

import { useSimulation } from "../../sim/SimulationProvider";
import { DEFAULT_DURATION_MS } from "../../sim/runInputs";
import { logReplay, parseRequestLog } from "../requestLog";
import { defaultSessionPlan, MAX_SESSION_STEPS, sessionLoad, type SessionPlan } from "../sessions";
import {
  endpointMix,
  evenShares,
  mainFlow,
  mixRoutes,
  mixWorkloads,
  offeredRates,
  scheduledArrivals,
  sharesFromWorkloads,
  planDrills,
  scalableNodes,
  SHAPES,
  shapeWindows,
  shapeWorkload,
  STUDY_DURATION_MS,
  trafficShapes,
  withWorkload,
  withWorkloads,
  type MixResult,
  type ShapeResult,
} from "../studies";
import { formatLatency, formatPercentile, formatRate } from "../summary";

import { failed, NumberInput, useStudy } from "./shared";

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

export function TrafficTab({ document }: { readonly document: Graph }) {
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

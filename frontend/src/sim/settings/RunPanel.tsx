import { MixedCapacityPanel } from '../capacity/MixedCapacityPanel';
/**
 * The run controls.
 *
 * Every field here is a run input, and beside the ones whose provenance could be mistaken the panel
 * states where the value came from: a document, an engine default, or an assumption of this run. The
 * engine's own `DEFAULT_SERVICE_MS` values seed the service times, and the panel says outright that the
 * document carries no service time at all, because that is the single most load-bearing assumption in
 * the whole surface.
 *
 * The panel also carries the bottleneck callout: the station the engine's own aggregate reports as most
 * utilised, the metric that decision rests on, and — once the user has changed something — the delta
 * from the previous run. No recommendation appears that cannot be traced to a reported metric.
 */

import { WorkloadProfiles } from "./SavedWorkloads";
import { flowPath as declaredPath } from "../flowWiring";
import { useMemo, useState } from "react";

import { Badge, Button, Icon } from "@azmuth-hld/ui";

import type { Graph } from "@azmuth-hld/contracts";

import { CapacityPanel, DEFAULT_CAPACITY_SETTINGS, type CapacitySettings } from "../capacity/CapacityPanel";
import { engineBottleneck } from "../frame";
import { bottleneckMetric, useSimulation } from "../SimulationProvider";
import { formatPermille, inputProvenance, parseWholeNumber, SERVICE_KINDS, sweepLeavesOut, workloadGraph, toCapacityRunInputs } from "../runInputs";
import type { SimulationReport } from "../types";
import { earlyStop } from "../../review/summary";

/** One editable numeric run input. */
function NumberField({
  id,
  label,
  value,
  minimum,
  hint,
  onChange,
  testId,
}: {
  readonly id: string;
  readonly label: string;
  readonly value: number;
  readonly minimum: number;
  readonly hint: string;
  readonly onChange: (next: number) => void;
  readonly testId: string;
}) {
  const invalid = value < minimum;
  return (
    <label className="sim-field" htmlFor={id}>
      <span className="sim-field__label">{label}</span>
      <input
        id={id}
        className="sim-field__input ui-tabular"
        type="number"
        inputMode="numeric"
        min={minimum}
        step={1}
        value={value}
        data-testid={testId}
        aria-invalid={invalid}
        aria-describedby={`${id}-hint`}
        onChange={(event) => {
          const parsed = parseWholeNumber(event.target.value, minimum);
          // A field that holds no whole number is left as the engine's own refusal to give: the value is
          // only sent when it parses, so the panel never invents a substituted figure.
          if (parsed !== null) {
            onChange(parsed);
          }
        }}
      />
      <span className="sim-field__hint" id={`${id}-hint`}>
        {invalid ? `must be at least ${String(minimum)}; the engine will refuse this` : hint}
      </span>
    </label>
  );
}

/** The bottleneck the engine reported, with the metric and the change from the previous run. */
function BottleneckCallout({ report }: { readonly report: SimulationReport }) {
  const { previousReport, bottleneckDelta } = useSimulation();
  const bottleneck = engineBottleneck(report);
  if (bottleneck === null) {
    return (
      <p className="sim-callout__none" data-testid="bottleneck-none">
        No station reports capacity in this run, so the engine reports no bottleneck. A pass-through
        station has no servers and therefore no utilisation.
      </p>
    );
  }
  const previous = previousReport === null ? null : engineBottleneck(previousReport);
  return (
    <div className="sim-callout" data-testid="bottleneck-callout">
      <div className="sim-callout__head">
        <Icon name="warn" size={14} />
        <span className="sim-callout__title">Bottleneck</span>
        <Badge tone="warn" dot>
          {formatPermille(bottleneck.utilisation_permille)}
        </Badge>
      </div>
      <p className="sim-callout__station" data-testid="bottleneck-station">
        {bottleneck.station_id}
      </p>
      <p className="sim-callout__metric ui-tabular" data-testid="bottleneck-metric">
        {`derived from ${bottleneckMetric(bottleneck)}`}
      </p>
      {bottleneckDelta === null || previous === null ? (
        <p className="sim-callout__delta" data-testid="bottleneck-delta">
          No previous run to compare against.
        </p>
      ) : (
        <p className="sim-callout__delta ui-tabular" data-testid="bottleneck-delta">
          {`previous run ${previous.station_id} ${formatPermille(bottleneckDelta.previous)} → ${formatPermille(bottleneckDelta.current)} (${bottleneckDelta.difference >= 0 ? "+" : ""}${String(bottleneckDelta.difference)} ‰)`}
        </p>
      )}
    </div>
  );
}

const TRAFFIC_PRESETS = [
  { label: "Quiet", perSecond: 10 },
  { label: "Steady", perSecond: 50 },
  { label: "Busy", perSecond: 200 },
  { label: "Rush", perSecond: 500 },
] as const;

/** Props for the run panel. */
export interface RunPanelProps {
  readonly document: Graph;
}

/** The run controls, the provenance of every value and the bottleneck callout. */
export function RunPanel({ document }: RunPanelProps) {
  const {
    settings,
    updateSettings,
    runNow,
    state,
    report,
    previousReport,
    endToEndDelta,
    runCount,
    frameIndex,
    kindCounts,
  } = useSimulation();
  const [capacitySettings, setCapacitySettings] = useState<CapacitySettings>(DEFAULT_CAPACITY_SETTINGS);
  /**
   * The inputs a sweep takes.
   *
   * They are the run panel's own settings with the arrival interval removed: a sweep supplies each
   * point's interval from the load it converts, and the route refuses a body that declares one. The
   * service times, seed, window and budgets that produced the run above are therefore the ones the
   * sweep is judged against, unless the user changes them and re-runs.
   */
  const capacityRunInputs = useMemo(() => toCapacityRunInputs(settings), [settings]);
  const leftOut = sweepLeavesOut(settings);
  const studyGraph = useMemo(() => workloadGraph(document, settings), [document, settings]);
  const provenance = inputProvenance(document, settings);
  const derivedIngress = provenance["ingress"];
  const derivedIngressIds = report?.model.ingress.map((index) => report.model.stations[index]?.id ?? "") ?? [];
  const passThrough = report?.stations.filter((station) => station.pass_through) ?? [];
  const boundedQueue = report?.model.queue_unbounded === false;

  return (
    <section className="sim-panel" aria-label="Simulation run controls" data-testid="run-panel">
      <header className="sim-panel__head">
        <div className="sim-panel__headline">
          <h2 className="app__rail-title">Traffic &amp; assumptions</h2>
          <Badge tone={state.phase === "completed" ? "ok" : state.phase === "running" ? "accent" : "neutral"} dot>
            {state.phase === "running" ? "running" : state.phase === "empty" ? "no run" : state.phase}
          </Badge>
        </div>
        <Button
          variant="primary"
          size="sm"
          icon="play"
          data-testid="run-now"
          onClick={runNow}
          disabled={document.nodes.length === 0}
        >
          Run &amp; replay
        </Button>
      </header>

      <p className="sim-panel__hint">Set incoming traffic and the observation window. Changes recalculate the results automatically; Run &amp; replay starts a fresh playback from the beginning.</p>

      {state.stale ? (
        <p className="sim-panel__stale" data-testid="run-stale">
          Inputs or drawing changed; these figures are from the previous run until the new one answers.
        </p>
      ) : null}

      {report === null ? null : <BottleneckCallout report={report} />}

      {settings.workloads?.length ? null : (
        <div className="traffic-presets" role="group" aria-label="Traffic level" data-testid="traffic-presets">
          {TRAFFIC_PRESETS.map((preset) => {
            const interval = Math.round(1000 / preset.perSecond);
            return (
              <button key={preset.label} type="button" aria-pressed={settings.arrivalIntervalMs === interval} onClick={() => { updateSettings({ arrivalIntervalMs: interval }); }}>
                <strong>{preset.label}</strong>
                <span className="ui-tabular">{preset.perSecond}/s</span>
              </button>
            );
          })}
        </div>
      )}

      <fieldset className="workload-controls">
        <legend>Workload path</legend>
        <WorkloadProfiles graph={document} />
        <label>Workload name<input aria-label="Workload name" value={settings.id} maxLength={80} onChange={event => updateSettings({ id: event.target.value })} /></label>
        <label>Study<select aria-label="Workload study" value={settings.workloads?.length ? "mix" : settings.pathTarget ? "path" : "system"} onChange={event => {
          if (event.target.value === "system") updateSettings({ workloads: undefined, pathSource: undefined, pathTarget: undefined });
          else { const source = document.nodes[0]?.id; updateSettings({ workloads: undefined, pathSource: source, pathTarget: source }); }
        }}>{settings.workloads?.length ? <option value="mix">Concurrent traffic mix</option> : null}<option value="system">Entire system</option><option value="path">One wired path</option></select></label>
        {settings.pathTarget ? <>
          <label>Entry<select aria-label="Workload entry" value={settings.pathSource ?? ""} onChange={event => updateSettings({ pathSource: event.target.value, pathTarget: event.target.value })}>{document.nodes.map(node => <option key={node.id} value={node.id}>{node.label}</option>)}</select></label>
          <label>Destination<select aria-label="Workload destination" value={settings.pathTarget} onChange={event => updateSettings({ pathTarget: event.target.value })}>{document.nodes.filter(node => declaredPath(document.nodes, document.edges, settings.pathSource ?? "", node.id) !== null).map(node => <option key={node.id} value={node.id}>{node.label}</option>)}</select></label>
          {declaredPath(document.nodes, document.edges, settings.pathSource ?? "", settings.pathTarget) === null ? <p role="alert">This path no longer exists. Choose a valid entry and destination before running.</p> : null}
          <p>Isolated path study: traffic follows the shortest existing wired path. Other branches are excluded from this run; your drawing stays unchanged. Arrival interval applies to this workload.</p>
        </> : null}
      </fieldset>

      <div className="sim-panel__grid" data-testid="run-inputs">
        {settings.workloads?.length ? null : <NumberField
          id="run-arrival"
          label="Time between requests (ms)"
          value={settings.arrivalIntervalMs}
          minimum={1}
          hint="per ingress; demand is an assumption of the run"
          testId="run-arrival-interval"
          onChange={(arrivalIntervalMs) => {
            updateSettings({ arrivalIntervalMs });
          }}
        />}
        <NumberField
          id="run-duration"
          label="Duration (ms)"
          value={settings.durationMs}
          minimum={1}
          hint="the simulated window observed"
          testId="run-duration"
          onChange={(durationMs) => {
            updateSettings({ durationMs });
          }}
        />
        <NumberField
          id="run-seed"
          label="Seed"
          value={settings.seed}
          minimum={0}
          hint="the engine's only randomness"
          testId="run-seed"
          onChange={(seed) => {
            updateSettings({ seed });
          }}
        />
        <NumberField
          id="run-bucket"
          label="Bucket width (ms)"
          value={settings.bucketMs}
          minimum={1}
          hint="each reported bucket spans this"
          testId="run-bucket"
          onChange={(bucketMs) => {
            updateSettings({ bucketMs });
          }}
        />
        <NumberField
          id="run-jitter"
          label="Jitter (ms)"
          value={settings.jitterMs}
          minimum={0}
          hint="uniform per service, drawn from the seed"
          testId="run-jitter"
          onChange={(jitterMs) => {
            updateSettings({ jitterMs });
          }}
        />
        <NumberField
          id="run-hops"
          label="Maximum hops"
          value={settings.maxHops}
          minimum={1}
          hint="a request past this is a truncated journey"
          testId="run-hops"
          onChange={(maxHops) => {
            updateSettings({ maxHops });
          }}
        />
      </div>

      <details className="sim-panel__budgets">
        <summary>Queue limits</summary>
        <label className="workload-profiles__mix">
          <input type="checkbox" aria-label="Limit waiting queues" checked={settings.queueCapacity !== null} onChange={event => updateSettings({ queueCapacity:event.target.checked ? 10 : null })} />
          Limit waiting queues
        </label>
        {settings.queueCapacity !== null ? <div className="sim-panel__grid"><NumberField
          id="run-queue-capacity"
          label="Waiting places per component"
          value={settings.queueCapacity}
          minimum={1}
          hint="waiting requests only; busy workers do not use these places"
          testId="run-queue-capacity"
          onChange={queueCapacity => { if (queueCapacity <= 4294967295) updateSettings({ queueCapacity }); }}
        /></div> : null}
        <p>This run-wide limit applies to each component’s waiting line, not the broker’s retained messages. Unchecked means unbounded. A full line rejects incoming work unless that path waits for admission; blocked transfers retain their sending worker outside the destination’s line. Deadlines and queue timeouts still apply.</p>
      </details>

      <details className="sim-panel__budgets">
        <summary>Engine budgets</summary>
        <div className="sim-panel__grid">
          <NumberField
            id="run-events"
            label="Event budget"
            value={settings.maxEvents}
            minimum={1}
            hint="a hard stop, reported as a stop reason"
            testId="run-max-events"
            onChange={(maxEvents) => {
              updateSettings({ maxEvents });
            }}
          />
          <NumberField
            id="run-sim-time"
            label="Simulated-time budget (ms)"
            value={settings.maxSimTimeMs}
            minimum={1}
            hint="a hard stop, reported as a stop reason"
            testId="run-max-sim-time"
            onChange={(maxSimTimeMs) => {
              updateSettings({ maxSimTimeMs });
            }}
          />
          <NumberField
            id="run-trace"
            label="Retained trace events"
            value={settings.maxTraceEvents}
            minimum={0}
            hint="past this the trace is a retained suffix"
            testId="run-max-trace"
            onChange={(maxTraceEvents) => {
              updateSettings({ maxTraceEvents });
            }}
          />
        </div>
        <p className="sim-panel__bounds ui-tabular" data-testid="run-bounds">
          {report === null
            ? `${String(settings.maxTraceEvents)} retained trace events requested`
            : `retained ${String(report.truncation.kept)} of ${String(report.truncation.total)} trace events; ${String(report.events_processed)} engine events processed`}
        </p>
      </details>

      <div className="sim-panel__provenance">
        <h3 className="sim-panel__subtitle">Where these values come from</h3>
        <ul className="sim-panel__list" data-testid="run-provenance">
          <li>
            <Badge tone="accent">document</Badge>
            <span>
              {derivedIngress === undefined
                ? "ingress"
                : `ingress: ${(derivedIngress.value as readonly string[]).join(", ") || "none derived"}`}{" "}
              — {derivedIngress?.source.detail}
            </span>
          </li>
          <li>
            <Badge tone="accent">document</Badge>
            <span>
              {report === null
                ? "the document's declared server counts and relationships drive the model"
                : `${String(passThrough.length)} pass-through component${passThrough.length === 1 ? "" : "s"}, ${String(report.model.deduplicated_edges)} deduplicated edge pair${report.model.deduplicated_edges === 1 ? "" : "s"}, queue ${boundedQueue ? "bounded by the run" : "unbounded as the engine defaults"}`}
            </span>
          </li>
          <li>
            <Badge tone="warn">assumption</Badge>
            <span>
              service times: the document carries none, so each kind's value is this run&apos;s assumption
              (the engine&apos;s documented defaults seed them)
            </span>
          </li>
          <li>
            <Badge tone="warn">assumption</Badge>
            <span>
              demand: {settings.workloads?.length ? settings.workloads.map(workload => workload.traffic_windows?.length ? `${workload.id}: ${workload.traffic_windows.length} traffic ${workload.traffic_windows.length === 1 ? 'window' : 'windows'} over ${workload.duration_ms} ms` : `${workload.id}: every ${workload.arrival_interval_ms} ms for ${workload.duration_ms} ms`).join("; ") : `${settings.arrivalIntervalMs} ms between arrivals at each ingress`},
              {` ${String(settings.jitterMs)} ms jitter`}, seed {String(settings.seed)}
            </span>
          </li>
        </ul>
      </div>

      <div className="sim-panel__service">
        <h3 className="sim-panel__subtitle">Service time per component kind</h3>
        <div className="sim-panel__kinds">
          {SERVICE_KINDS.map((kind) => (
            <label className="sim-field sim-field--compact" key={kind} htmlFor={`run-service-${kind}`}>
              <span className="sim-field__label">{kind.replace(/_/g, " ")}</span>
              <input
                id={`run-service-${kind}`}
                className="sim-field__input ui-tabular"
                type="number"
                min={0}
                step={1}
                value={settings.serviceMs[kind] ?? ""}
                data-testid={`run-service-${kind}`}
                onChange={(event) => {
                  const parsed = parseWholeNumber(event.target.value, 0);
                  if (parsed !== null) {
                    updateSettings({ serviceMs: { ...settings.serviceMs, [kind]: parsed } });
                  }
                }}
              />
            </label>
          ))}
        </div>
      </div>

      <div className="sim-panel__summary">
        <h3 className="sim-panel__subtitle">This run</h3>
        {report === null ? (
          <p className="sim-panel__hint" data-testid="run-summary-empty">
            {state.phase === "running"
              ? "Waiting for the engine."
              : state.phase === "empty"
                ? "Press Run to simulate this document."
                : "The last run produced no report."}
          </p>
        ) : (
          <dl className="sim-panel__facts">
            <div>
              <dt>Ingress</dt>
              <dd className="ui-tabular" data-testid="run-ingress">
                {derivedIngressIds.length === 0 ? "none" : derivedIngressIds.join(", ")}
              </dd>
            </div>
            <div>
              <dt>Ingress arrivals</dt>
              <dd className="ui-tabular">{report.network.ingress_arrivals}</dd>
            </div>
            {report.network.truncated_journeys>0 ? <div><dt>Hop-limited endings</dt><dd>{report.network.truncated_journeys} workflows were closed before their remaining processing. Ending counts and latency include them; capacity comparisons are unavailable.</dd></div> : null}
            <div>
              <dt>Station arrivals</dt>
              <dd className="ui-tabular">{report.network.arrivals}</dd>
            </div>
            <div>
              <dt>{report.network.truncated_journeys>0 ? "Ended / rejected / in system" : "Completed / rejected / in system"}</dt>
              <dd className="ui-tabular">
                {`${String(report.network.completed)} / ${String(report.network.rejected)} / ${String(report.network.in_system)}`}
              </dd>
            </div>
            <div>
              <dt>{report.network.truncated_journeys>0 ? "Median to bounded ending" : "End-to-end median"}</dt>
              <dd className="ui-tabular" data-testid="run-e2e-median">
                {report.network.end_to_end_latency.status === "available"
                  ? `${String(report.network.end_to_end_latency.median_ms)} ms over ${String(report.network.end_to_end_latency.count)} journeys`
                  : "unavailable: no journey completed inside the window"}
                {endToEndDelta === null
                  ? ""
                  : ` (${endToEndDelta.difference >= 0 ? "+" : ""}${String(endToEndDelta.difference)} ms vs previous)`}
              </dd>
            </div>
            <div>
              <dt>Network utilisation</dt>
              <dd className="ui-tabular">
                {formatPermille(report.network.utilisation_permille)}
                {` from ${String(report.network.busy_ms)} ms busy of ${String(report.network.capacity_ms)} ms capacity`}
              </dd>
            </div>
            <div>
              <dt>Stop</dt>
              <dd data-testid="run-stop">
                {report.stop === null ? "still running" : earlyStop(report) === null ? report.stop : `${report.stop}: ${earlyStop(report) ?? ""}`}
              </dd>
            </div>
            {report.stop !== null && earlyStop(report) !== null ? (
              <p className="sim-panel__stale" data-testid={report.stop === "cancelled" ? "run-cancelled" : "run-stopped-early"}>
                This run {report.stop === "cancelled" ? "was cancelled" : "stopped before its end"}. Every figure above covers only
                the simulated time up to the stop, not the declared window, so no target is judged on it.
              </p>
            ) : null}
            <div>
              <dt>Runs completed</dt>
              <dd className="ui-tabular" data-testid="run-count">
                {runCount}
                {previousReport === null ? "" : " (a previous report is retained for the delta)"}
              </dd>
            </div>
            <div>
              <dt>Trace</dt>
              <dd className="ui-tabular" data-testid="run-trace-kinds">
                {kindCounts === null
                  ? "none"
                  : Object.entries(kindCounts)
                      .map(([kind, count]) => `${kind} ${String(count)}`)
                      .join(" · ")}
              </dd>
            </div>
            <div>
              <dt>Frame index</dt>
              <dd className="ui-tabular">
                {frameIndex === null ? "none" : `${String(frameIndex.hops.length)} reported hops`}
              </dd>
            </div>
          </dl>
        )}
      </div>

      {settings.workloads?.length ? <MixedCapacityPanel graph={document} settings={settings} /> : <details className="capacity-shell" data-testid="capacity-shell">
        <summary className="sim-panel__subtitle">Load sweep and capacity</summary>
        {leftOut === null ? null : <p className="capacity__note">{leftOut}</p>}
        <CapacityPanel
          document={studyGraph}
          runInputs={capacityRunInputs}
          settings={capacitySettings}
          onSettings={setCapacitySettings}
        />
      </details>}

      <div className="sim-panel__assumptions">
        <h3 className="sim-panel__subtitle">What the engine states it does not model</h3>
        {report === null ? (
          <p className="sim-panel__hint">The engine states its exclusions in every response; none is hidden.</p>
        ) : (
          <ul className="sim-panel__list" data-testid="run-not-modelled">
            {(state.report?.not_modelled ?? []).map((statement) => (
              <li key={statement}>
                <Icon name="info" size={13} />
                <span>{statement}</span>
              </li>
            ))}
            {report.model.assumptions.map((statement) => (
              <li key={statement}>
                <Icon name="link" size={13} />
                <span>{statement}</span>
              </li>
            ))}
          </ul>
        )}
      </div>
    </section>
  );
}


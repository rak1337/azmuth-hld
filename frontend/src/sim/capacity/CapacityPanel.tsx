/**
 * The load-sweep panel.
 *
 * It answers the question the run panel cannot: **at what offered load does this system saturate, what
 * binds first, and what single change removes the constraint**. Every figure on it is a field of the
 * capacity response — the sweep points, the saturation, the throughput knee, the headroom and the
 * re-simulated projections — and nothing is computed here that the engine did not report.
 *
 * A sweep is only sent when the user asks for one, because a sweep is up to sixty-four runs. Its result
 * is marked stale the moment the document changes underneath it, exactly as the run panel marks a held
 * report stale.
 */

import { useCallback, useEffect, useMemo, useRef, useState } from "react";

import type { Graph } from "@azmuth-hld/contracts";
import { Badge, Button, Icon } from "@azmuth-hld/ui";

import { REFUSAL_TITLES } from "../client";
import { capacity } from "../capacityClient";
import {
  type AnalysisInputs,
  type CapacityReport,
  type CapacityResponse,
  type Candidate,
  type LoadRate,
  type LoadUnit,
  type LoadSweep,
} from "../capacityTypes";
import { formatPermille, parseWholeNumber, toCapacityRunInputs } from "../runInputs";
import type { Refusal } from "../types";

/** The units the route accepts, in the order they are offered. */
export const LOAD_UNITS: readonly { readonly value: LoadUnit; readonly label: string }[] = [
  { value: "per_second", label: "requests / second" },
  { value: "per_minute", label: "requests / minute" },
  { value: "per_hour", label: "requests / hour" },
];

/** The sweep settings the panel edits. Every one is a field of the request body. */
export interface CapacitySettings {
  readonly startValue: number;
  readonly stepValue: number;
  readonly count: number;
  readonly unit: LoadUnit;
  readonly thresholdPermille: number;
  readonly latencyBudgetMs: number;
  readonly rejectionBudget: number;
  readonly tolerancePermille: number;
}

/** Defaults: ten points from ten requests a second, judged at 800 per-mille. */
export const DEFAULT_CAPACITY_SETTINGS: CapacitySettings = {
  startValue: 10,
  stepValue: 10,
  count: 10,
  unit: "per_second",
  thresholdPermille: 800,
  latencyBudgetMs: 500,
  rejectionBudget: 0,
  tolerancePermille: 50,
};

/** The sweep as the request body declares it. */
export function sweepOf(settings: CapacitySettings): LoadSweep {
  return {
    kind: "range",
    start: { value: settings.startValue, unit: settings.unit },
    step: { value: settings.stepValue, unit: settings.unit },
    count: settings.count,
  };
}

/** The analysis inputs as the request body declares them. */
export function analysisOf(settings: CapacitySettings): AnalysisInputs {
  return {
    utilisation_threshold_permille: settings.thresholdPermille,
    latency_budget_ms: settings.latencyBudgetMs,
    rejection_budget: settings.rejectionBudget,
    tolerance_permille: settings.tolerancePermille,
  };
}

/** One thing a load sweep can be doing. */
type CapacityState =
  | { readonly phase: "idle" }
  | { readonly phase: "running" }
  | { readonly phase: "completed"; readonly report: CapacityReport; readonly response: CapacityResponse }
  | { readonly phase: "refused"; readonly refusal: Refusal; readonly response: CapacityResponse }
  | { readonly phase: "unreachable"; readonly message: string };

/** The load a point reported, in the unit the caller declared. */
function formatRate(rate: LoadRate): string {
  const unit = LOAD_UNITS.find((candidate) => candidate.value === rate.unit)?.label ?? rate.unit;
  return `${String(rate.value)} ${unit}`;
}

/** A number the engine may report as unavailable, with its unit. */
function figure(value: number | null | undefined, unit: string): string {
  return value === null || value === undefined ? "unavailable" : `${String(value)} ${unit}`;
}

/** One numeric sweep control. */
function SweepField({
  id,
  label,
  value,
  minimum,
  hint,
  onChange,
}: {
  readonly id: string;
  readonly label: string;
  readonly value: number;
  readonly minimum: number;
  readonly hint: string;
  readonly onChange: (next: number) => void;
}) {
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
        data-testid={id}
        onChange={(event) => {
          const parsed = parseWholeNumber(event.target.value, minimum);
          if (parsed !== null) {
            onChange(parsed);
          }
        }}
      />
      <span className="sim-field__hint">{hint}</span>
    </label>
  );
}

/** The candidates the guidance derived, with the re-simulated result of each. */
function CandidateList({ candidates, recommended }: { readonly candidates: readonly Candidate[]; readonly recommended: number | null }) {
  return (
    <ul className="capacity__candidates" data-testid="capacity-candidates">
      {candidates.map((candidate, index) => (
        <li
          key={`${candidate.change}-${String(index)}`}
          className="capacity__candidate"
          data-testid={`capacity-candidate-${String(index)}`}
          data-recommended={recommended === index ? "true" : undefined}
        >
          <div className="capacity__candidate-head">
            <span className="capacity__candidate-change">{candidate.change.replace(/_/g, " ")}</span>
            {recommended === index ? <Badge tone="ok">recommended</Badge> : null}
            <Badge tone={candidate.expressible_in_contract ? "neutral" : "warn"}>
              {candidate.expressible_in_contract ? "contract field" : "not in contract"}
            </Badge>
          </div>
          <p className="capacity__candidate-derivation ui-tabular">{candidate.derivation}</p>
          <p className="capacity__candidate-prediction ui-tabular">
            {`predicted ${formatPermille(candidate.predicted_utilisation_permille)} · ${candidate.expressed_as}`}
          </p>
          {candidate.note === null ? null : <p className="capacity__candidate-note">{candidate.note}</p>}
          {candidate.projection === null ? null : (
            <p className="capacity__candidate-projection ui-tabular" data-testid={`capacity-projection-${String(index)}`}>
              {`re-simulated: ${formatPermille(candidate.projection.observed_utilisation_permille)} at ${figure(candidate.projection.observed_p95_ms, "ms p95")}, ${String(candidate.projection.observed_completed)} completed, ${String(candidate.projection.observed_rejected)} rejected — ${candidate.projection.verdict}. ${candidate.projection.explanation}`}
            </p>
          )}
        </li>
      ))}
    </ul>
  );
}

/** Props for the panel. */
export interface CapacityPanelProps {
  readonly document: Graph;
  /** The run inputs a sweep takes, which are the run panel's settings without an arrival interval. */
  readonly runInputs: ReturnType<typeof toCapacityRunInputs>;
  readonly settings: CapacitySettings;
  readonly onSettings: (next: CapacitySettings) => void;
}

/** The load sweep: ask for one, then read where the system saturates and what to change. */
export function CapacityPanel({ document, runInputs, settings, onSettings }: CapacityPanelProps) {
  const [state, setState] = useState<CapacityState>({ phase: "idle" });
  const [asked, setAsked] = useState<string | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const inputsKey = useMemo(() => JSON.stringify({ document,runInputs,settings }),[document,runInputs,settings]);
  useEffect(() => () => abortRef.current?.abort(),[inputsKey]);

  const runSweep = useCallback(() => {
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;
    setAsked(inputsKey);
    setState({ phase: "running" });
    void capacity(
      { graph: document, run: runInputs, sweep: sweepOf(settings), analysis: analysisOf(settings) },
      controller.signal,
    ).then((attempt) => {
      if (controller.signal.aborted || abortRef.current !== controller) return;
      if (attempt.outcome === "unreachable") {
        setState({ phase: "unreachable", message: attempt.message });
        return;
      }
      if (attempt.outcome === "completed") {
        setState({ phase: "completed", report: attempt.report, response: attempt.response });
        return;
      }
      setState({ phase: "refused", refusal: attempt.refusal, response: attempt.response });
    });
  }, [document, runInputs, settings, inputsKey]);

  // A sweep describes a document. A held result belongs to the document that produced it until the
  // user asks again, exactly as the run panel states.
  const stale = asked !== null && asked !== inputsKey;
  const busy = !stale && state.phase === "running" && abortRef.current?.signal.aborted !== true;
  const report = !stale && state.phase === "completed" ? state.report : null;
  // An aborted sweep never answered, so it reads as not run rather than as still sweeping.
  const status = busy ? "sweeping" : state.phase === "idle" || state.phase === "running" ? "not run" : stale ? "out of date" : state.phase;

  const peakByPoint = useMemo(
    () =>
      report === null
        ? []
        : report.points.map((point) => {
            let peak: { readonly station_id: string; readonly utilisation_permille: number | null } | null = null;
            for (const station of point.stations) {
              if (station.utilisation_permille === null) {
                continue;
              }
              if (peak === null || (peak.utilisation_permille ?? 0) < station.utilisation_permille) {
                peak = { station_id: station.station_id, utilisation_permille: station.utilisation_permille };
              }
            }
            return peak;
          }),
    [report],
  );

  return (
    <section className="capacity" aria-label="Load sweep" data-testid="capacity-panel">
      <header className="capacity__head">
        <h3 className="sim-panel__subtitle">Load sweep</h3>
        <Badge tone={status === "completed" ? "ok" : busy ? "accent" : "neutral"} dot>
          {status}
        </Badge>
      </header>
      <p className="capacity__note">
        Ask the engine to run this document at a range of offered loads. Every figure below is the
        engine&apos;s own; the sweep is a model, not a measurement, and each result says so.
      </p>

      <div className="sim-panel__grid" data-testid="capacity-inputs">
        <SweepField
          id="capacity-value"
          label="First load"
          value={settings.startValue}
          minimum={1}
          hint="per ingress, in the unit below"
          onChange={(startValue) => {
            onSettings({ ...settings, startValue });
          }}
        />
        <label className="sim-field" htmlFor="capacity-unit">
          <span className="sim-field__label">Unit</span>
          <select
            id="capacity-unit"
            className="sim-field__input"
            value={settings.unit}
            data-testid="capacity-unit"
            onChange={(event) => {
              onSettings({ ...settings, unit: event.target.value as LoadUnit });
            }}
          >
            {LOAD_UNITS.map((unit) => (
              <option key={unit.value} value={unit.value}>
                {unit.label}
              </option>
            ))}
          </select>
          <span className="sim-field__hint">requests per second, minute or hour</span>
        </label>
        <SweepField
          id="capacity-step"
          label="Step"
          value={settings.stepValue}
          minimum={1}
          hint="added in the selected unit, per ingress"
          onChange={(stepValue) => {
            onSettings({ ...settings, stepValue });
          }}
        />
        <SweepField
          id="capacity-count"
          label="Points"
          value={settings.count}
          minimum={1}
          hint="the engine caps one sweep at 64"
          onChange={(count) => {
            onSettings({ ...settings, count: Math.min(count, 64) });
          }}
        />
        <SweepField
          id="capacity-threshold"
          label="Saturation threshold (‰)"
          value={settings.thresholdPermille}
          minimum={1}
          hint="a station above this is reported saturated"
          onChange={(thresholdPermille) => {
            onSettings({ ...settings, thresholdPermille });
          }}
        />
        <SweepField
          id="capacity-latency"
          label="Latency budget (ms)"
          value={settings.latencyBudgetMs}
          minimum={1}
          hint="end-to-end p95 headroom is measured against this"
          onChange={(latencyBudgetMs) => {
            onSettings({ ...settings, latencyBudgetMs });
          }}
        />
        <SweepField
          id="capacity-rejection"
          label="Rejection budget"
          value={settings.rejectionBudget}
          minimum={0}
          hint="most rejections one point may report"
          onChange={(rejectionBudget) => {
            onSettings({ ...settings, rejectionBudget });
          }}
        />
        <SweepField
          id="capacity-tolerance"
          label="Projection tolerance (‰)"
          value={settings.tolerancePermille}
          minimum={0}
          hint="how far a projection may miss and still match"
          onChange={(tolerancePermille) => {
            onSettings({ ...settings, tolerancePermille });
          }}
        />
      </div>

      <div className="capacity__actions">
        <Button
          variant="primary"
          size="sm"
          icon="play"
          data-testid="capacity-run"
          disabled={document.nodes.length === 0 || busy}
          onClick={runSweep}
        >
          {busy ? "Sweeping…" : "Run sweep"}
        </Button>
        <span className="capacity__endpoint ui-tabular">Computed by the Rust engine</span>
      </div>

      {stale ? (
        <p className="sim-panel__stale" data-testid="capacity-stale">
          Inputs changed. Run a new sweep to see results for the current system and workload.
        </p>
      ) : null}

      {!stale && state.phase === "unreachable" ? (
        <p className="inspector__refusal" role="alert" data-testid="capacity-unreachable">
          <Icon name="alert" size={12} />
          {state.message}
        </p>
      ) : null}

      {!stale && state.phase === "refused" ? (
        <div className="capacity__refusal" role="alert" data-testid="capacity-refusal">
          <p className="capacity__refusal-title">{REFUSAL_TITLES[state.refusal.code]}</p>
          <p className="capacity__refusal-message">{state.refusal.message}</p>
          {state.refusal.cap === undefined ? null : (
            <p className="capacity__refusal-cap ui-tabular">
              {`${state.refusal.cap}: limit ${String(state.refusal.limit ?? 0)}, observed ${String(state.refusal.observed ?? 0)}`}
            </p>
          )}
        </div>
      ) : null}

      {report === null ? null : (
        <div className="capacity__result" data-testid="capacity-result">
          <dl className="sim-panel__facts">
            <div>
              <dt>Points</dt>
              <dd className="ui-tabular" data-testid="capacity-summary">
                {`${String(report.summary.points)} declared, ${String(report.summary.complete_points)} complete`}
              </dd>
            </div>
            <div>
              <dt>Incomplete points</dt>
              <dd className="ui-tabular">
                {report.summary.incomplete_points.length === 0
                  ? "none: every point reached the observation boundary without hop-limited endings"
                  : report.summary.incomplete_points.join(", ")}
                {report.summary.incomplete_points.length>0 ? ' — incomplete or hop-limited observations cannot support capacity advice.' : ''}
              </dd>
            </div>
            <div>
              <dt>Scheduled arrivals</dt>
              <dd className="ui-tabular">{report.summary.total_scheduled_arrivals}</dd>
            </div>
            <div>
              <dt>Ingress</dt>
              <dd className="ui-tabular">
                {`${String(report.model.ingress_ids.length)} stream${report.model.ingress_ids.length === 1 ? "" : "s"}: ${report.model.ingress_ids.join(", ")}`}
              </dd>
            </div>
          </dl>

          <div className="capacity__callout" data-testid="capacity-saturation">
            <div className="capacity__callout-head">
              <Icon name="warn" size={13} />
              <span className="capacity__callout-title">Saturation</span>
            </div>
            {report.saturation.status === "reached" ? (
              <p className="capacity__callout-body ui-tabular" data-testid="capacity-saturation-body">
                {`${report.saturation.binding_station} first exceeds ${String(report.saturation.threshold_permille)} ‰ at ${formatRate(report.saturation.load)} (point ${String(report.saturation.point_index)}), reporting ${formatPermille(report.saturation.observed_permille)} on ${report.saturation.binding_metric}.`}
              </p>
            ) : (
              <p className="capacity__callout-body ui-tabular" data-testid="capacity-saturation-body">
                {`No complete point exceeded ${String(report.saturation.threshold_permille)} ‰; the highest observed was ${formatPermille(report.saturation.highest_observed_permille)}.`}
              </p>
            )}
            <p className="capacity__definition">{report.saturation.definition}</p>
          </div>

          <div className="capacity__callout" data-testid="capacity-throughput">
            <div className="capacity__callout-head">
              <Icon name="info" size={13} />
              <span className="capacity__callout-title">Throughput ceiling</span>
            </div>
            <p className="capacity__callout-body ui-tabular" data-testid="capacity-throughput-body">
              {report.throughput_saturation.status === "reached"
                ? `Adding load stops adding completed work at ${formatRate(report.throughput_saturation.load)} (point ${String(report.throughput_saturation.point_index)}): ${String(report.throughput_saturation.observed_completed)} completed against ${String(report.throughput_saturation.previous_completed)} at the load below${report.throughput_saturation.binding_station === null ? "" : `, peak station ${report.throughput_saturation.binding_station}`}.`
                : `Every complete point completed more work than the point below it; the highest was ${String(report.throughput_saturation.highest_observed_completed)}.`}
            </p>
            <p className="capacity__definition">{report.throughput_saturation.definition}</p>
          </div>

          <div className="capacity__callout" data-testid="capacity-headroom">
            <div className="capacity__callout-head">
              <Icon name="check" size={13} />
              <span className="capacity__callout-title">Headroom</span>
            </div>
            <p className="capacity__callout-body ui-tabular">
              {report.headroom.status === "none_qualified"
                ? `No complete point was inside both declared budgets (${String(report.headroom.qualifying_points)} complete points were considered).`
                : `${report.headroom.status === "found" ? "Highest load inside the budgets" : "Every complete point was inside the budgets, so this is the highest tested load, not a proven ceiling"}: ${formatRate(report.headroom.load)} at ${figure(report.headroom.p95_ms, "ms p95")}, ${String(report.headroom.rejected)} rejected.`}
            </p>
            <p className="capacity__definition">{report.headroom.definition}</p>
          </div>

          <div className="capacity__points">
            <h4 className="sim-panel__subtitle">Every swept load</h4>
            {/*
              * A list, not a ten-column table: this panel lives in a 224px rail, and a table that
              * narrow would ellipsise away the figures it exists to show.
              */}
            <ol className="capacity__point-list" data-testid="capacity-points">
              {report.points.map((point, index) => {
                const peak = peakByPoint[index] ?? null;
                return (
                  <li
                    key={point.index}
                    className="capacity__point"
                    data-testid={`capacity-point-${String(point.index)}`}
                    data-complete={point.complete ? "true" : "false"}
                  >
                    <div className="capacity__point-head">
                      <span className="capacity__point-index ui-tabular">{`#${String(index)}`}</span>
                      <span className="ui-tabular">{`${String(point.aggregate_effective_per_hour)} /h`}</span>
                      <span className="ui-tabular">{`every ${String(point.conversion.interval_ms)} ms`}</span>
                    </div>
                    <div className="capacity__point-body ui-tabular">
                      {`peak ${peak?.station_id ?? "none"} ${formatPermille(peak?.utilisation_permille ?? null)}`}
                      {` · ${String(point.network.arrivals)} arr · ${String(point.network.completed)} done`}
                      {` · ${String(point.network.rejected)} rejected · ${String(point.network.in_system)} in system`}
                      {` · p95 ${point.end_to_end_latency.status === "available" ? `${String(point.end_to_end_latency.p95_ms)} ms` : "unavailable"}`}
                      {point.complete ? "" : " · stopped at a budget, so excluded from the analysis"}
                    </div>
                  </li>
                );
              })}
            </ol>
            <p className="capacity__definition">{report.points[0]?.conversion.rounding ?? ""}</p>
          </div>

          <div className="capacity__guidance" data-testid="capacity-guidance">
            <h4 className="sim-panel__subtitle">What to change</h4>
            {report.guidance.status === "not_applicable" ? (
              <p className="capacity__callout-body">{report.guidance.reason}</p>
            ) : (
              <>
                <p className="capacity__callout-body ui-tabular" data-testid="capacity-guidance-binding">
                  {`${report.guidance.binding_station} (${report.guidance.binding_kind}) binds at ${formatRate(report.guidance.load)} with ${formatPermille(report.guidance.before_permille)} against a threshold of ${String(report.guidance.threshold_permille)} ‰.`}
                </p>
                <dl className="sim-panel__facts">
                  <div>
                    <dt>Station arrivals</dt>
                    <dd className="ui-tabular">{`${String(report.guidance.inputs.station_arrivals)} over ${String(report.guidance.inputs.covered_ms)} ms`}</dd>
                  </div>
                  <div>
                    <dt>Declared service</dt>
                    <dd className="ui-tabular">{`${String(report.guidance.inputs.service_ms)} ms on ${String(report.guidance.inputs.servers)} server(s)`}</dd>
                  </div>
                  <div>
                    <dt>Offered work</dt>
                    <dd className="ui-tabular" data-testid="capacity-offered-work">
                      {formatPermille(report.guidance.inputs.offered_work_permille)}
                    </dd>
                  </div>
                  <div>
                    <dt>Kind parameters</dt>
                    <dd className="ui-tabular">
                      {`${report.guidance.inputs.parameters.role}, ${report.guidance.inputs.parameters.scalable ? `scales by ${report.guidance.inputs.parameters.scale_field ?? "?"}` : "no capacity field"}; ${report.guidance.inputs.parameters.expressed_as}`}
                    </dd>
                  </div>
                </dl>
                <CandidateList
                  candidates={report.guidance.candidates}
                  recommended={report.guidance.recommended}
                />
                <p className="capacity__definition" data-testid="capacity-guidance-reason">
                  {report.guidance.recommended_reason}
                </p>
                <p className="capacity__definition">{report.guidance.definition}</p>
              </>
            )}
          </div>

          <div className="capacity__assumptions">
            <h4 className="sim-panel__subtitle">Sweep assumptions and exclusions</h4>
            <ul className="sim-panel__list">
              {report.assumptions.map((statement) => (
                <li key={statement}>
                  <Icon name="link" size={12} />
                  <span>{statement}</span>
                </li>
              ))}
              {report.not_modelled.map((statement) => (
                <li key={statement}>
                  <Icon name="info" size={12} />
                  <span>{statement}</span>
                </li>
              ))}
            </ul>
          </div>
        </div>
      )}
    </section>
  );
}

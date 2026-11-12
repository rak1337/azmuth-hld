/**
 * The front door's stress test: pick a system, push traffic at it, watch what gives first.
 *
 * Every number and every warm part on the map is what the engine reported for the chosen system at the chosen
 * rate, run in the browser like any other run. The map only decides how hot to
 * draw each part; it never invents traffic, and a refused or failed run says so instead of drawing a guess.
 */

import { memo, useEffect, useId, useState, type CSSProperties } from "react";

import { Icon } from "@azmuth-hld/ui";

import { NODE_HEIGHT, NODE_WIDTH } from "../graph/layout";
import { simulate } from "../sim/client";
import { engineBottleneck } from "../sim/frame";
import { SATURATED_PERMILLE } from "../sim/RunStory";
import { buildRunRequest, defaultRunSettings, type RunSettings } from "../sim/runInputs";
import type { SimulationReport } from "../sim/types";
import { ATLAS_SYSTEMS, type AtlasSystem, type Journey } from "./journeys";
import { useSketch } from "./useSketch";

/** Rates that divide a second exactly, so the number on the fader is the arrival interval the engine runs. */
const RATES = [5, 10, 20, 25, 40, 50, 100, 125, 200, 250, 500, 1000] as const;
const TICKS = new Set<number>([5, 25, 100, 250, 1000]);
const DEFAULT_STOP = 5;
/** A system this small can name every part on the map; a larger one names only its busiest parts. */
const NAMED_LIMIT = 10;
/** Long enough to skip the stops a drag passes through, short enough to feel live. */
const SETTLE_MS = 140;

type Outcome = { readonly kind: "ran"; readonly report: SimulationReport } | { readonly kind: "failed"; readonly message: string };

function runSettings(rate: number): RunSettings {
  return { ...defaultRunSettings(), id: "front-door", arrivalIntervalMs: 1000 / rate };
}

/** One engine run per settled choice; the previous answer stays on screen until the next one lands. */
function useStressRun(system: AtlasSystem, rate: number): { readonly outcome: Outcome | null; readonly pending: boolean } {
  const key = `${system.id}@${String(rate)}`;
  const [answer, setAnswer] = useState<{ readonly key: string; readonly outcome: Outcome } | null>(null);
  useEffect(() => {
    const controller = new AbortController();
    const timer = window.setTimeout(() => {
      // Only the totals and per-part figures are read here, so the run keeps a one-event trace.
      const request = buildRunRequest(system.graph, { ...runSettings(rate), maxTraceEvents: 1 });
      void simulate(request, controller.signal).then((attempt) => {
        if (controller.signal.aborted) return;
        setAnswer({
          key,
          outcome: attempt.outcome === "completed"
            ? { kind: "ran", report: attempt.report }
            : { kind: "failed", message: attempt.outcome === "unreachable" ? attempt.message : attempt.refusal.message },
        });
      });
    }, SETTLE_MS);
    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [key, rate, system]);
  return { outcome: answer?.outcome ?? null, pending: answer?.key !== key };
}

const count = (value: number) => value.toLocaleString("en-US");

function band(permille: number | null): "idle" | "warm" | "hot" {
  if (permille === null || permille < 500) return "idle";
  return permille < SATURATED_PERMILLE ? "warm" : "hot";
}

/** The verdict, chosen from what the run reported. */
function verdict(report: SimulationReport, rate: number, name: string | null, permille: number | null) {
  const at = `At ${count(rate)} a second`;
  const { rejected, in_system: unfinished, ingress_arrivals: total } = report.network;
  const busy = permille === null ? null : Math.round(permille / 10);
  if (name !== null && rejected > 0) return <>{at}, <em>{name}</em> runs out of room: {count(rejected)} of {count(total)} requests are turned away.</>;
  if (name !== null && permille !== null && permille >= SATURATED_PERMILLE) {
    return unfinished > 0
      ? <>{at}, <em>{name}</em> is the limit. {count(unfinished)} of {count(total)} requests never finish.</>
      : <>{at}, <em>{name}</em> is the limit, busy {busy}% of the time.</>;
  }
  if (name !== null && busy !== null) return <>{at}, everything keeps up. The busiest part, {name}, is busy {busy}% of the time.</>;
  return <>{at}, everything keeps up.</>;
}

export interface StressTestProps {
  readonly onOpenRun: (journey: Journey) => void;
  readonly onEditSystem: (system: AtlasSystem) => void;
}

export const StressTest = memo(function StressTest({ onOpenRun, onEditSystem }: StressTestProps) {
  const [system, setSystem] = useState<AtlasSystem>(ATLAS_SYSTEMS[0] as AtlasSystem);
  const [stop, setStop] = useState(DEFAULT_STOP);
  const rate = RATES[stop] ?? RATES[DEFAULT_STOP];
  const sketch = useSketch(system.graph);
  const { outcome, pending } = useStressRun(system, rate);
  const faderId = useId();

  const report = outcome?.kind === "ran" ? outcome.report : null;
  const stations = new Map(report?.stations.map((station) => [station.station_id, station.utilisation_permille]) ?? []);
  const labels = new Map(system.graph.nodes.map((node) => [node.id, node.label]));
  const limit = report === null ? null : engineBottleneck(report);
  const limitName = limit === null ? null : (labels.get(limit.station_id) ?? limit.station_id);
  const named = system.graph.nodes.length <= NAMED_LIMIT;
  const busiest = [...stations]
    .filter((entry): entry is [string, number] => entry[1] !== null && entry[1] > 0)
    .sort((left, right) => right[1] - left[1])
    .slice(0, 1)
    .map(([id]) => id);

  const frame = sketch?.frame;
  const at = (x: number, y: number): CSSProperties => frame === undefined ? {} : {
    left: `${String(((x - frame.x) / frame.width) * 100)}%`,
    top: `${String(((y - frame.y) / frame.height) * 100)}%`,
  };

  return (
    <div className="stress" data-testid="stress-test">
      <div className="stress__controls">
        <div className="stress__fader">
          <label htmlFor={faderId} className="stress__fader-label">Traffic</label>
          <output htmlFor={faderId} className="stress__rate ui-tabular" aria-live="off">
            {count(rate)}<span> requests a second</span>
          </output>
          <input
            id={faderId}
            type="range"
            min={0}
            max={RATES.length - 1}
            step={1}
            value={stop}
            aria-valuetext={`${count(rate)} requests a second`}
            style={{ "--fill": String(stop / (RATES.length - 1)) } as CSSProperties}
            onChange={(event) => { setStop(Number(event.currentTarget.value)); }}
            data-testid="stress-rate"
          />
          <ol className="stress__ticks ui-tabular" aria-hidden="true">
            {RATES.map((value, index) => (
              <li key={value} style={{ "--at": String(index / (RATES.length - 1)) } as CSSProperties}>{TICKS.has(value) ? count(value) : ""}</li>
            ))}
          </ol>
        </div>
        <div className="stress__systems" role="group" aria-label="System">
          {ATLAS_SYSTEMS.map((candidate) => (
            <button
              key={candidate.id}
              type="button"
              aria-pressed={candidate.id === system.id}
              data-testid={`atlas-${candidate.id}`}
              onClick={() => { setSystem(candidate); }}
            >
              {candidate.label.replace(/ example$/, "")}
            </button>
          ))}
        </div>
      </div>

      <figure className="stress__stage" data-pending={pending || undefined}>
        <div className="stress__plot">
        <div className="stress__map" style={frame === undefined ? undefined : { "--ratio": String(frame.width / frame.height) } as CSSProperties}>
          {sketch === undefined || frame === undefined ? null : (
            <svg viewBox={`${String(frame.x)} ${String(frame.y)} ${String(frame.width)} ${String(frame.height)}`} aria-hidden="true">
              <g className="stress__wires">
                {sketch.lines.map((line) => {
                  const bend = Math.max(24, (line.x2 - line.x1) / 2);
                  return <path key={line.id} d={`M${String(line.x1)} ${String(line.y1)}C${String(line.x1 + bend)} ${String(line.y1)} ${String(line.x2 - bend)} ${String(line.y2)} ${String(line.x2)} ${String(line.y2)}`} vectorEffect="non-scaling-stroke" />;
                })}
              </g>
              {sketch.points.map((point) => {
                const permille = stations.get(point.id) ?? null;
                return (
                  <g key={point.id} className="stress-node" data-band={band(permille)} data-limit={limit?.station_id === point.id && (permille ?? 0) >= SATURATED_PERMILLE ? "" : undefined}>
                    <rect className="stress-node__body" x={point.x} y={point.y} width={NODE_WIDTH} height={NODE_HEIGHT} rx={18} vectorEffect="non-scaling-stroke" />
                    {permille === null ? null : (
                      <>
                        <rect className="stress-node__track" x={point.x + 16} y={point.y + NODE_HEIGHT - 24} width={NODE_WIDTH - 32} height={8} rx={4} />
                        <rect className="stress-node__heat" x={point.x + 16} y={point.y + NODE_HEIGHT - 24} width={NODE_WIDTH - 32} height={8} rx={4} style={{ "--heat": String(Math.min(permille, 1000) / 1000) } as CSSProperties} />
                      </>
                    )}
                  </g>
                );
              })}
            </svg>
          )}
          {sketch === undefined || !named ? null : sketch.points.map((point) => (
            <span key={point.id} className="stress-name" style={{ ...at(point.x + NODE_WIDTH / 2, point.y + NODE_HEIGHT / 2 - 10), width: `${String((NODE_WIDTH / (frame?.width ?? 1)) * 100)}%` }}>
              {labels.get(point.id)}
            </span>
          ))}
          {sketch === undefined ? null : busiest.map((id) => {
            const point = sketch.points.find((candidate) => candidate.id === id);
            const permille = stations.get(id) ?? null;
            if (point === undefined || permille === null || frame === undefined) return null;
            // Near an edge of the map the callout hangs inward from the part instead of centring over it.
            const across = (point.x + NODE_WIDTH / 2 - frame.x) / frame.width;
            const side = across < 0.3 ? "start" : across > 0.7 ? "end" : "middle";
            const anchor = side === "start" ? point.x : side === "end" ? point.x + NODE_WIDTH : point.x + NODE_WIDTH / 2;
            return (
              <span key={id} className="stress-callout ui-tabular" data-band={band(permille)} data-side={side} style={at(anchor, point.y)}>
                {named ? null : <b>{labels.get(id)}</b>}
                {`${String(Math.round(permille / 10))}% busy`}
              </span>
            );
          })}
        </div>
        </div>

        <figcaption className="stress__readout">
          {outcome?.kind === "failed" ? (
            <p className="stress__verdict" role="status">The engine could not run this: {outcome.message}</p>
          ) : report === null ? (
            <p className="stress__verdict stress__verdict--waiting" role="status">Running the simulation…</p>
          ) : (
            <>
              <p className="stress__verdict" role="status" data-testid="stress-verdict">{verdict(report, rate, limitName, limit?.utilisation_permille ?? null)}</p>
              <dl className="stress__facts ui-tabular">
                <div><dt>Finished</dt><dd>{count(report.network.completed)}</dd></div>
                <div><dt>Unfinished</dt><dd>{count(report.network.in_system)}</dd></div>
                <div><dt>Turned away</dt><dd>{count(report.network.rejected)}</dd></div>
                <div><dt>Slowest 5%</dt><dd>{report.network.end_to_end_latency.status === "available" ? `${count(report.network.end_to_end_latency.p95_ms)} ms` : "—"}</dd></div>
              </dl>
            </>
          )}
          <div className="stress__actions">
            <button
              type="button"
              className="stress__open"
              data-testid="stress-open"
              onClick={() => {
                onOpenRun({
                  id: "front-door",
                  question: `${system.label} at ${count(rate)} requests a second`,
                  detail: "",
                  system,
                  lens: "trace",
                  settings: runSettings(rate),
                });
              }}
            >
              Replay this run<Icon name="chevronRight" size={14} />
            </button>
            <button type="button" className="stress__edit" onClick={() => { onEditSystem(system); }}>Open it to edit</button>
          </div>
        </figcaption>
      </figure>
    </div>
  );
});

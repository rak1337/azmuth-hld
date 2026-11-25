/**
 * What the last run means, in a sentence.
 *
 * Every figure here is one the engine reported for the run on screen. The card only chooses which of them to
 * lead with and offers the next experiment. While a run is outstanding it says so rather than leaving the last
 * run's numbers beside a design they no longer describe.
 */

import type { Graph } from "@azmuth-hld/contracts";
import { useEffect, useRef, useState } from "react";

import { Icon } from "@azmuth-hld/ui";

import type { RunSettings } from "./runInputs";
import { useSimulation } from "./SimulationProvider";
import type { LatencyStats, SimulationReport } from "./types";

/** At or above this share of busy time a part is the limit, not just the busiest. */
import { SATURATED_PERMILLE } from "./frame";

export { SATURATED_PERMILLE };
const TRAIL_LENGTH = 6;

interface Experiment {
  readonly run: number;
  readonly settings: RunSettings;
  readonly perSecond: number | null;
  readonly arrived: number;
  readonly finished: number;
}

function formatMs(ms: number): string {
  return ms < 1 ? "under 1 ms" : `${ms.toLocaleString("en-US")} ms`;
}

function typical(latency: LatencyStats): string {
  return latency.status === "available" ? formatMs(latency.median_ms) : "not measured";
}

function slowest(latency: LatencyStats): string {
  return latency.status === "available" ? formatMs(latency.p95_ms) : "not measured";
}

/** A high percentile, when the report carries it (reports before sim-0.4.0 do not). */
function tail(latency: LatencyStats, key: "p99_ms" | "p999_ms"): string | null {
  if (latency.status !== "available") return null;
  const value = latency[key];
  return value === undefined ? null : formatMs(value);
}

function perSecondOf(settings: RunSettings): number | null {
  return settings.workloads?.length ? null : Math.round(1000 / settings.arrivalIntervalMs);
}

/** The lead sentence, chosen from what the run reported. */
function headline(report: SimulationReport, name: string | null, busyPercent: number | null, saturated: boolean): string {
  const { rejected, ingress_arrivals: total } = report.network;
  if (rejected > 0) {
    const where = name === null ? "This system" : name;
    return `${where} ran out of room. ${rejected.toLocaleString("en-US")} of ${total.toLocaleString("en-US")} requests were turned away.`;
  }
  const unfinished = report.network.in_system;
  if (name !== null && saturated && unfinished > 0) return `${name} is the limit. ${unfinished.toLocaleString("en-US")} of ${total.toLocaleString("en-US")} requests were still unfinished when the run ended.`;
  if (name !== null && busyPercent !== null && saturated) return `${name} is the limit: busy ${String(busyPercent)}% of the time.`;
  if (name !== null && busyPercent !== null) return `This system kept up. ${name} is the busiest part, busy ${String(busyPercent)}% of the time.`;
  return "This system kept up with the traffic.";
}

/** The change since the previous run of the same design, or nothing when there is no fair comparison. */
function comparison(report: SimulationReport, previous: SimulationReport | null): string | null {
  if (previous === null) return null;
  const same = report.stations.length === previous.stations.length && report.stations.every((station, index) => station.station_id === previous.stations[index]?.station_id);
  if (!same) return null;
  const parts: string[] = [];
  if (report.network.rejected !== previous.network.rejected) parts.push(`turned away ${previous.network.rejected.toLocaleString("en-US")} → ${report.network.rejected.toLocaleString("en-US")}`);
  if (report.network.completed !== previous.network.completed) parts.push(`finished ${previous.network.completed.toLocaleString("en-US")} → ${report.network.completed.toLocaleString("en-US")}`);
  if (report.network.in_system !== previous.network.in_system) parts.push(`unfinished ${previous.network.in_system.toLocaleString("en-US")} → ${report.network.in_system.toLocaleString("en-US")}`);
  const now = report.network.end_to_end_latency;
  const then = previous.network.end_to_end_latency;
  if (now.status === "available" && then.status === "available" && now.median_ms !== then.median_ms) parts.push(`typical time ${formatMs(then.median_ms)} → ${formatMs(now.median_ms)}`);
  return parts.length === 0 ? "Same result as the last run." : `Since the last run: ${parts.join(", ")}.`;
}

export interface RunStoryProps {
  readonly document: Graph;
  readonly onInspect: (id: string) => void;
}

/** The narrowest window where the story opens beside the drawing rather than over it. */
export const STORY_BESIDE_MIN_WIDTH = 1101;

export function RunStory({ document, onInspect }: RunStoryProps) {
  const { report, previousReport, bottleneck, settings, setSettings, updateSettings, armReplay, setLens, followSlowest, seek, play, runCount, state } = useSimulation();
  // Open where the drawing has room beside it (the canvas fit keeps that column clear); folded elsewhere so
  // it never starts on top of the parts it talks about.
  const [open, setOpen] = useState(() => typeof window.matchMedia !== "function" || !window.matchMedia(`(max-width: ${String(STORY_BESIDE_MIN_WIDTH - 1)}px)`).matches);
  const [trail, setTrail] = useState<readonly Experiment[]>([]);

  // A trail only means something for one design: comparing runs of two different systems would mislead.
  const shape = document.nodes.map((node) => node.id).join("|");
  const shapeRef = useRef(shape);
  useEffect(() => {
    if (shapeRef.current === shape) return;
    shapeRef.current = shape;
    setTrail([]);
  }, [shape]);

  useEffect(() => {
    if (report === null) return;
    setTrail((past) => past.at(-1)?.run === runCount ? past : [...past, {
      run: runCount,
      settings,
      perSecond: perSecondOf(settings),
      arrived: report.network.ingress_arrivals,
      finished: report.network.completed,
    }].slice(-TRAIL_LENGTH));
    // A new run is the only event that adds to the trail; `report` and `settings` are read as of that run.
  }, [runCount, report === null]);

  if (state.failure !== null) return null;

  if (report === null) {
    return (
      <aside className="run-story" data-testid="run-story" data-state="working" aria-label="What happened">
        <p className="run-story__working" role="status"><span className="run-story__pulse" aria-hidden="true" />Working out what happens…</p>
      </aside>
    );
  }

  const name = bottleneck === null ? null : (document.nodes.find((node) => node.id === bottleneck.station_id)?.label ?? bottleneck.station_id);
  const permille = bottleneck?.utilisation_permille ?? null;
  const busyPercent = permille === null ? null : Math.round(permille / 10);
  const saturated = permille !== null && permille >= SATURATED_PERMILLE;
  const lead = headline(report, name, busyPercent, saturated);
  const change = comparison(report, previousReport);
  const canDouble = !settings.workloads?.length && settings.arrivalIntervalMs > 1;
  const latency = report.network.end_to_end_latency;

  if (!open) {
    return (
      <aside className="run-story" data-testid="run-story" data-state="closed" aria-label="What happened">
        <button type="button" className="run-story__reopen" aria-expanded={false} onClick={() => { setOpen(true); }}>
          <Icon name="info" size={14} />What happened
        </button>
      </aside>
    );
  }

  return (
    <aside className="run-story" data-testid="run-story" data-state="open" aria-label="What happened">
      <header className="run-story__head">
        <span className="run-story__eyebrow">What happened</span>
        <button type="button" className="run-story__close" aria-label="Hide what happened" aria-expanded onClick={() => { setOpen(false); }}>
          <Icon name="close" size={14} />
        </button>
      </header>
      <p className="run-story__headline" data-testid="run-story-headline">{lead}</p>
      <dl className="run-story__facts ui-tabular">
        <div><dt>Finished</dt><dd>{report.network.completed.toLocaleString("en-US")}</dd></div>
        <div><dt>Unfinished</dt><dd>{report.network.in_system.toLocaleString("en-US")}</dd></div>
        <div><dt>Turned away</dt><dd>{report.network.rejected.toLocaleString("en-US")}</dd></div>
        <div><dt>Typical time</dt><dd>{typical(latency)}</dd></div>
        <div><dt title="Of the requests that finished, 95% took this long or less">95% within</dt><dd>{slowest(latency)}</dd></div>
        {tail(latency, "p99_ms") === null ? null : <div><dt title="p99: one finished request in a hundred took longer than this">99% within</dt><dd data-testid="run-story-p99">{tail(latency, "p99_ms")}</dd></div>}
        {tail(latency, "p999_ms") === null ? null : <div><dt title="p99.9: one finished request in a thousand took longer than this">99.9% within</dt><dd data-testid="run-story-p999">{tail(latency, "p999_ms")}</dd></div>}
      </dl>
      {latency.status === "available" && latency.median_ms < 1 && latency.p95_ms >= 10 ? <p className="run-story__note">At least half the requests finished in under 1 ms, so the 95% line tells you more.</p> : null}
      <p className="run-story__note" data-testid="run-story-sparks">Each spark on a wire is one handoff the engine reported. A hop takes 0 ms unless you give the link a delay, so the sparks are paced for the eye.</p>
      {change === null ? null : <p className="run-story__change ui-tabular" data-testid="run-story-change">{change}</p>}
      <div className="run-story__next">
        <span className="run-story__eyebrow">Try next</span>
        <button
          type="button"
          data-testid="story-double"
          disabled={!canDouble}
          onClick={() => {
            armReplay();
            setLens("trace");
            updateSettings({ arrivalIntervalMs: Math.max(1, Math.floor(settings.arrivalIntervalMs / 2)) });
          }}
        >
          <span>Send twice the traffic</span><Icon name="chevronRight" size={12} />
        </button>
        {bottleneck === null || name === null ? null : (
          <button type="button" data-testid="story-capacity" onClick={() => { setLens("levers"); onInspect(bottleneck.station_id); }}>
            <span>Give {name} more capacity</span><Icon name="chevronRight" size={12} />
          </button>
        )}
        <button type="button" data-testid="story-slowest" onClick={() => { setLens("trace"); followSlowest(); }}>
          <span>Follow the slowest request</span><Icon name="chevronRight" size={12} />
        </button>
        <button type="button" data-testid="story-replay" onClick={() => { setLens("trace"); seek(0); play(); }}>
          <span>Replay all the traffic</span><Icon name="chevronRight" size={12} />
        </button>
      </div>
      {trail.length < 2 ? null : (
        <ol className="run-story__trail ui-tabular" aria-label="Your experiments" data-testid="run-story-trail">
          {trail.map((entry) => (
            <li key={entry.run}>
              <button type="button" aria-current={entry.run === runCount ? "true" : undefined} disabled={entry.run === runCount} onClick={() => { setSettings(entry.settings); }}>
                <span>{entry.perSecond === null ? "Mixed traffic" : `${entry.perSecond.toLocaleString("en-US")}/s`}</span>
                <span>{`${entry.finished.toLocaleString("en-US")} of ${entry.arrived.toLocaleString("en-US")} finished`}</span>
              </button>
            </li>
          ))}
        </ol>
      )}
    </aside>
  );
}

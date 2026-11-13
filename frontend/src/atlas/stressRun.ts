/**
 * The front door's run: one engine run per settled system and rate, and the plain words said about it.
 *
 * Everything the home page shows about traffic comes from here: the totals and per-part figures for the
 * words, and the run's own trace for the requests drawn in flight. Nothing is estimated on the page.
 */

import { useEffect, useState } from "react";

import { simulate } from "../sim/client";
import { buildRunRequest, defaultRunSettings, type RunSettings } from "../sim/runInputs";
import type { SimulationReport } from "../sim/types";
import type { Diagnosis, PartReading } from "./diagnosis";
import type { AtlasSystem } from "./journeys";

/** Rates that divide a second exactly, so the number on the throttle is the arrival interval the engine runs. */
export const RATES = [5, 10, 20, 25, 40, 50, 100, 125, 200, 250, 500, 1000] as const;
export const DEFAULT_STOP = 5;
/** Long enough to skip the stops a drag passes through, short enough to feel live. */
const SETTLE_MS = 140;
/**
 * The trace kept for the drawing. Enough for every request of a one-second run at the top rate through a
 * dozen parts; past that the engine keeps the latest events and the page says the replay is partial.
 */
const FRONT_DOOR_TRACE_EVENTS = 60_000;

export type Outcome = { readonly kind: "ran"; readonly report: SimulationReport } | { readonly kind: "failed"; readonly message: string };

export function runSettings(rate: number): RunSettings {
  return { ...defaultRunSettings(), id: "front-door", arrivalIntervalMs: 1000 / rate };
}

/** One engine run per settled choice; the previous answer stays on screen until the next one lands. */
export function useStressRun(system: AtlasSystem, rate: number): { readonly outcome: Outcome | null; readonly pending: boolean } {
  const key = `${system.id}@${String(rate)}`;
  const [answer, setAnswer] = useState<{ readonly key: string; readonly outcome: Outcome } | null>(null);
  const empty = system.graph.nodes.length === 0;
  useEffect(() => {
    if (empty) return;
    const controller = new AbortController();
    const timer = window.setTimeout(() => {
      const request = buildRunRequest(system.graph, { ...runSettings(rate), maxTraceEvents: FRONT_DOOR_TRACE_EVENTS });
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
  }, [empty, key, rate, system]);
  return { outcome: empty ? null : answer?.outcome ?? null, pending: !empty && answer?.key !== key };
}

export const count = (value: number) => value.toLocaleString("en-US");
/** Rounded down, so a part short of flat out never reads 100%. */
export const percent = (permille: number) => Math.floor(permille / 10);

/** "Primary database" reads as "primary database" mid-sentence; "API gateway" keeps its capitals. */
export function inSentence(name: string): string {
  return /^[A-Z][a-z]/.test(name) ? name.charAt(0).toLowerCase() + name.slice(1) : name;
}

/** What a part says about itself: nothing when the engine measured nothing there. */
export function busyLabel(permille: number | null): string {
  if (permille === null) return "";
  return permille >= 1000 ? "flat out" : `${String(percent(permille))}% busy`;
}

export const seconds = (ms: number) => (ms % 1000 === 0 ? `${count(ms / 1000)}-second` : `${count(ms)} ms`);
const plural = (n: number, one: string, many: string) => `${count(n)} ${n === 1 ? one : many}`;

/** "the application tier", "the read replica and the job queue", "A, B and 3 more". */
export function partList(parts: readonly PartReading[]): string {
  const named = parts.slice(0, 2).map((part) => `the ${inSentence(part.name)}`);
  const rest = parts.length - named.length;
  if (rest > 0) return `${named.join(", ")} and ${plural(rest, "other part", "other parts")}`;
  return named.join(" and ");
}

/** Why the limit is the limit, in plain words, from its own counts. */
export function limitWhy(limit: PartReading, durationMs: number): string {
  const busy = `It was busy ${String(percent(limit.permille))}% of the ${seconds(durationMs)} run.`;
  const reached = `${plural(limit.arrivals, "request", "requests")} reached it and it finished ${count(limit.completed)}`;
  if (limit.rejected > 0) {
    return `${busy} ${reached}. Its queue was full, so the rest were turned away${limit.stuck > 0 ? `, and ${count(limit.stuck)} more were still waiting when the run ended` : ""}.`;
  }
  if (limit.stuck > 0) {
    return `${busy} ${reached}: work arrived faster than it could clear it, so a queue built up behind it.`;
  }
  return `${busy} It finished all ${count(limit.arrivals)} requests that reached it, but with no spare time left, so any more would have to wait.`;
}

/** The whole system's totals, said once, with the latency qualified by whose it is. */
export function totals(diagnosis: Diagnosis): string {
  const { arrivals, completed, rejected, inFlight, p95Ms } = diagnosis;
  const parts = [`${count(completed)} of ${count(arrivals)} requests finished`];
  if (rejected > 0) parts.push(`${count(rejected)} turned away`);
  if (inFlight > 0) parts.push(`${count(inFlight)} still in the system`);
  const latency = p95Ms === null ? "" : ` Of the ones that finished, 95% took ${count(p95Ms)} ms or less.`;
  return `Whole system: ${parts.join(", ")}.${latency}`;
}

/**
 * Playback and run state.
 *
 * Two things live here and they stay separate on purpose:
 *
 * - **Run state** is the engine's: the request that was sent, the answer that came back, the report, and
 *   the report before it (kept only so a bottleneck or end-to-end figure can be shown as a delta).
 * - **Playback state** is the surface's: where the playhead is, whether it is moving, how fast, and
 *   which component is open. DESIGN_STANDARD rule 4: the playback clock never drives, and is never
 *   driven by, simulation semantics. Nothing in the transport path dispatches a run.
 *
 * The reducer is pure and exhaustively unit-tested, so "scrubbing never issues a request" and "an edit
 * re-runs" are properties of the code rather than of a screenshot.
 */

import type { Graph } from "@azmuth-hld/contracts";

import type { Refusal, SimulationResponse, SimulationReport, TraceEvent, RunInputs } from "./types";

/**
 * Playback speeds the transport offers, in the order the control lists them.
 *
 * UI-005 widens the range to the packet's 0.05x–8x. The three slowest are not merely slower: at or below
 * `FOLLOW_MAX_SPEED` playback follows the selected request hop by hop, so a slower speed buys more time on
 * the part of the run the reader is looking at rather than the same blur stretched out.
 */
export const PLAYBACK_SPEEDS = [0.05, 0.1, 0.25, 0.5, 1, 2, 4, 8] as const;

/** One offered playback speed. */
export type PlaybackSpeed = (typeof PLAYBACK_SPEEDS)[number];

/** The state of the run the surface is showing. */
export type RunPhase = "empty" | "running" | "completed" | "refused" | "unreachable";

/**
 * Which lens the surface is showing.
 *
 * The object is a request; the lenses are three ways of looking at the same run. `trace` follows one
 * request, `pressure` shows instantaneous queue/worker state beside capacity evidence, and `levers` puts a
 * drag handle on the selected station's capacity. The lens is view state: it never reaches the engine.
 */
export type Lens = "flow" | "trace" | "pressure" | "levers";

/** The lenses, in the order the bar offers them. */
export const LENSES: readonly { readonly id: Lens; readonly label: string; readonly hint: string }[] = [
  { id: "flow", label: "Data flow", hint: "Replay a reported request with readable processing and handoffs" },
  { id: "trace", label: "Full run", hint: "Replay all traffic in measured simulation time; scrub to inspect queues and busy servers" },
  { id: "levers", label: "Levers", hint: "Change capacity assumptions and compare the engine’s results" },
];

/** A refusal the surface can render, from the engine or from the transport. */
export type RunFailure =
  | { readonly kind: "refusal"; readonly refusal: Refusal; readonly response: SimulationResponse }
  | { readonly kind: "unreachable"; readonly message: string };

/** The whole surface state. */
export interface SimulationState {
  /** The request of the last run, or `null` before one. */
  readonly request: { readonly graph: Graph; readonly run: RunInputs } | null;
  /** The revision of the document that request was built from. */
  readonly requestRevision: string;
  /** The report of the last completed run. */
  readonly report: SimulationResponse | null;
  /** The report before it, retained only for a delta readout. */
  readonly previousReport: SimulationResponse | null;
  readonly phase: RunPhase;
  readonly failure: RunFailure | null;
  /** Which request is in flight, so a superseded answer can be discarded. */
  readonly inFlight: number;
  /** Playback position in milliseconds of simulated time. */
  readonly position: number;
  readonly playing: boolean;
  readonly speed: PlaybackSpeed;
  readonly loop: boolean;
  /** The component whose inside the surface is showing, or `null`. */
  readonly selectedStationId: string | null;
  /** The trace event the surface is focused on, or `null`. */
  readonly selectedSequence: number | null;
  /** Whether the causal timeline is open. */
  readonly timelineOpen: boolean;
  /** Whether the document has been edited since the report was produced. */
  readonly stale: boolean;
  /**
   * The station the engine's own aggregate reports as the most utilised, or `null`.
   *
   * It lives in the state rather than travelling as a node prop because the canvas node list must keep
   * its identity across a playback frame: React Flow re-measures a node it is handed anew.
   */
  readonly bottleneckStationId: string | null;
  /** Which of the three lenses the canvas is showing. */
  readonly lens: Lens;
  /**
   * The request the surface is following, by the trace's own identity, or `null`.
   *
   * This is the surface's organising object: the canvas fades everything except its path, the ribbon is
   * drawn from its journey, and at or below `FOLLOW_MAX_SPEED` the playhead walks its hops.
   */
  readonly selectedRequest: number | null;
  /** Whether the command palette is open. */
  readonly paletteOpen: boolean;
  /** Whether the keyboard shortcut sheet is open. */
  readonly shortcutsOpen: boolean;
}

/** The actions the surface dispatches. A run is only ever dispatched by `run/start` or `document/changed`. */
export type SimulationAction =
  | {
      readonly type: "run/start";
      readonly request: { readonly graph: Graph; readonly run: RunInputs };
      readonly inFlight: number;
      /**
       * Whether the playhead stays where it is. A live re-run keeps its position so a parameter change
       * is watched from the same moment; the first run of a new document starts at zero.
       */
      readonly keepPosition: boolean;
    }
  | {
      readonly type: "run/settled";
      readonly inFlight: number;
      readonly answer:
        | { readonly kind: "completed"; readonly response: SimulationResponse }
        | { readonly kind: "failed"; readonly failure: RunFailure };
    }
  | { readonly type: "document/changed"; readonly inFlight?: number; readonly empty?: boolean }
  | { readonly type: "transport/toggle" }
  | { readonly type: "transport/play" }
  | { readonly type: "transport/pause" }
  | { readonly type: "transport/speed"; readonly speed: PlaybackSpeed }
  | { readonly type: "transport/seek"; readonly position: number }
  | { readonly type: "transport/advance"; readonly position: number }
  | { readonly type: "transport/step"; readonly direction: 1 | -1 }
  | { readonly type: "transport/next-rejection" }
  | { readonly type: "transport/next-saturation" }
  | { readonly type: "transport/loop"; readonly loop: boolean }
  | { readonly type: "station/select"; readonly stationId: string | null }
  | { readonly type: "timeline/select"; readonly sequence: number }
  | { readonly type: "timeline/toggle" }
  | { readonly type: "lens/set"; readonly lens: Lens }
  | { readonly type: "request/select"; readonly request: number | null }
  | { readonly type: "palette/set"; readonly open: boolean }
  | { readonly type: "shortcuts/set"; readonly open: boolean };

/** The initial state: no request, no report, nothing playing. */
export const INITIAL_SIMULATION_STATE: SimulationState = {
  request: null,
  requestRevision: "",
  report: null,
  previousReport: null,
  phase: "empty",
  failure: null,
  inFlight: 0,
  position: 0,
  playing: false,
  speed: 1,
  loop: false,
  selectedStationId: null,
  selectedSequence: null,
  timelineOpen: false,
  stale: false,
  bottleneckStationId: null,
  lens: "flow",
  selectedRequest: null,
  paletteOpen: false,
  shortcutsOpen: false,
};

/** Milliseconds one playback second advances the playhead at a speed. */
export function advanceFor(speed: PlaybackSpeed, elapsedMs: number): number {
  return Math.max(0, elapsedMs) * speed;
}

/**
 * Whether the transport can move at all.
 *
 * A refusal and an unreachable service both leave nothing to play, and the transport says so rather than
 * offering a dead control.
 */
export function transportAvailable(state: SimulationState): boolean {
  return !state.stale && state.phase === "completed" && state.report?.result !== undefined;
}

/** The covered window of the current report, or zero when there is none. */
export function coveredMsOf(state: SimulationState): number {
  return state.report?.result?.covered_ms ?? 0;
}

/** Clamps a position into the current report's covered window. */
function clampToReport(position: number, report: SimulationResponse | null): number {
  const covered = report?.result?.covered_ms ?? 0;
  if (!Number.isFinite(position)) {
    return 0;
  }
  return Math.min(Math.max(0, position), Math.max(0, covered));
}

/** Every trace timestamp in the current report, ascending, as the transport's step positions. */
function eventTimes(report: SimulationResponse | null): readonly number[] {
  return report?.result?.trace.map((event) => event.time_ms) ?? [];
}

/** Baselines belong to the same system and wiring, even when capacities change. */
function sameTopology(first: Graph | undefined, second: Graph): boolean {
  if (!first || first.graph_id !== second.graph_id) return false;
  const structure = (graph: Graph) => JSON.stringify({ nodes: graph.nodes.map(node => [node.id,node.kind]).sort(), edges: graph.edges.map(edge => [edge.id,edge.source,edge.target,edge.relationship]).sort() });
  return structure(first) === structure(second);
}

/**
 * Reduces the surface state.
 *
 * A `run/start` clears the report: while the engine is answering, the surface must not show a trace from
 * the previous run beside a document that no longer produced it. The position is carried through the
 * re-run so the surface stays where the user left it when that position still exists in the new report,
 * and is clamped otherwise.
 */
export function simulationReducer(
  state: SimulationState,
  action: SimulationAction,
): SimulationState {
  switch (action.type) {
    case "run/start": {
      const comparable = sameTopology(state.request?.graph, action.request.graph);
      return {
        ...state,
        request: action.request,
        requestRevision: action.request.graph.revision,
        report: null,
        previousReport: comparable ? state.report ?? state.previousReport : null,
        phase: "running",
        failure: null,
        inFlight: action.inFlight,
        playing: false,
        selectedSequence: null,
        stale: false,
        position: action.keepPosition && comparable ? state.position : 0,
        selectedRequest: null,
        selectedStationId: comparable ? state.selectedStationId : null,
        bottleneckStationId: null,
      };
    }

    case "run/settled": {
      // A superseded answer is discarded, so a slow first run cannot overwrite a fast second one.
      if (state.stale || action.inFlight !== state.inFlight) {
        return state;
      }
      if (action.answer.kind === "completed") {
        const position = clampToReport(state.position, action.answer.response);
        // A followed request whose identity the new trace does not hold is cleared here rather than
        // left pointing at nothing: the surface would otherwise fade the graph to a path that is gone.
        const stillThere =
          state.selectedRequest !== null &&
          (action.answer.response.result?.trace.some(
            (event) => event.request === state.selectedRequest,
          ) ??
            false);
        return {
          ...state,
          report: action.answer.response,
          phase: "completed",
          failure: null,
          position,
          playing: false,
          bottleneckStationId: bottleneckOf(action.answer.response),
          selectedRequest: stillThere ? state.selectedRequest : null,
        };
      }
      return {
        ...state,
        report: null,
        phase: action.answer.failure.kind === "unreachable" ? "unreachable" : "refused",
        failure: action.answer.failure,
        playing: false,
        selectedStationId: null,
        selectedSequence: null,
        stale: false,
        position: 0,
      };
    }

    case "document/changed": {
      const inFlight = action.inFlight ?? state.inFlight + 1;
      if (action.empty) return { ...INITIAL_SIMULATION_STATE, lens:state.lens, speed:state.speed, inFlight };
      // Invalidate pending answers before the next debounced run begins.
      return { ...state, inFlight, stale:true, playing:false, selectedRequest:null, selectedSequence:null, bottleneckStationId:null };
    }

    case "transport/toggle":
      if (!transportAvailable(state)) {
        return state;
      }
      return { ...state, playing: !state.playing, position: !state.playing && state.position >= coveredMsOf(state) ? 0 : state.position, selectedSequence: !state.playing && state.position >= coveredMsOf(state) ? null : state.selectedSequence };

    case "transport/play":
      return transportAvailable(state) ? { ...state, playing: true, position: state.position >= coveredMsOf(state) ? 0 : state.position, selectedSequence: state.position >= coveredMsOf(state) ? null : state.selectedSequence } : state;

    case "transport/pause":
      return { ...state, playing: false };

    case "transport/speed":
      return { ...state, speed: action.speed };

    case "transport/seek":
      return { ...state, position: clampToReport(action.position, state.report), selectedSequence: null };

    case "transport/advance": {
      if (!transportAvailable(state)) {
        return { ...state, playing: false, position: 0 };
      }
      const covered = coveredMsOf(state);
      const next = state.position + action.position;
      if (next < covered) {
        return { ...state, position: Math.max(0, next) };
      }
      if (state.loop) {
        return { ...state, position: 0 };
      }
      // At the end of the covered window playback stops and stays on the boundary: the last frame is
      // shown rather than reset, so the final state is readable.
      return { ...state, position: covered, playing: false };
    }

    case "transport/step": {
      if (!transportAvailable(state)) {
        return state;
      }
      const times = eventTimes(state.report);
      if (action.direction === 1) {
        const next = times.find((time) => time > state.position);
        return next === undefined ? { ...state, playing: false, position: coveredMsOf(state) } : { ...state, position: next, selectedSequence: null };
      }
      // Backwards steps land on the previous distinct timestamp, which is the previous frame.
      let previous: number | null = null;
      for (const time of times) {
        if (time >= state.position) {
          break;
        }
        previous = time;
      }
      return { ...state, position: previous === null ? 0 : previous, selectedSequence: null };
    }

    case "transport/next-rejection": {
      const target = nextEventWhere(state.report, state.position, (event) => event.kind === "rejection");
      return target === null ? state : { ...state, position: target, playing: false, selectedSequence: null };
    }

    case "transport/next-saturation": {
      const target = nextSaturationMs(state.report, state.position);
      return target === null ? state : { ...state, position: target, playing: false, selectedSequence: null };
    }

    case "transport/loop":
      return { ...state, loop: action.loop };

    case "station/select":
      return { ...state, selectedStationId: action.stationId };

    case "timeline/select": {
      // Selecting an event moves playback to it, which makes the timeline a scrubbable surface rather
      // than a picture. It never runs anything.
      const event = state.report?.result?.trace.find((candidate) => candidate.sequence === action.sequence);
      return {
        ...state,
        selectedSequence: action.sequence,
        position: event === undefined ? state.position : event.time_ms,
        playing: false,
      };
    }

    case "timeline/toggle":
      return { ...state, timelineOpen: !state.timelineOpen };

    case "lens/set":
      return { ...state, lens: action.lens };

    case "request/select":
      // Request IDs belong to one run. A new run clears selection even if it reuses the same number.
      return { ...state, selectedRequest: action.request, selectedSequence: null };

    case "palette/set":
      return { ...state, paletteOpen: action.open, shortcutsOpen: action.open ? false : state.shortcutsOpen };

    case "shortcuts/set":
      return { ...state, shortcutsOpen: action.open, paletteOpen: action.open ? false : state.paletteOpen };
  }
}

/**
 * The station the response's own aggregates report as the most utilised, by the engine's rule: the
 * highest per-mille value, with the lower station index winning a tie, and no station that has no
 * capacity. This mirrors `NetworkMetrics::bottleneck` and is asserted against it in `contract.test.ts`.
 */
export function bottleneckOf(response: SimulationResponse): string | null {
  const stations = response.result?.stations;
  if (stations === undefined) {
    return null;
  }
  let best: { station: number; station_id: string; utilisation_permille: number | null } | null = null;
  for (const station of stations) {
    if (station.utilisation_permille === null) {
      continue;
    }
    if (
      best === null ||
      best.utilisation_permille === null ||
      station.utilisation_permille > best.utilisation_permille ||
      (station.utilisation_permille === best.utilisation_permille && station.station < best.station)
    ) {
      best = station;
    }
  }
  return best?.station_id ?? null;
}

/** Millisecond of the first trace event after a position that satisfies a predicate. */
export function nextEventWhere(
  report: SimulationResponse | null,
  position: number,
  predicate: (event: { readonly kind: string; readonly station: number; readonly busy_servers: number }) => boolean,
): number | null {
  const result = report?.result;
  if (result === undefined) {
    return null;
  }
  for (const event of result.trace) {
    if (event.time_ms <= position) {
      continue;
    }
    if (predicate(event)) {
      return event.time_ms;
    }
  }
  return null;
}

const queuedPressureTimes = new WeakMap<SimulationReport, readonly number[]>();

/** Next timestamp whose final station snapshot has both full workers and waiting work. */
export function nextSaturationMs(report: SimulationResponse | null, position: number): number | null {
  const result = report?.result;
  if (result === undefined) return null;
  let times = queuedPressureTimes.get(result);
  if (times === undefined) {
    const found: number[] = [];
    const lastByStation = new Map<number, TraceEvent>();
    let timestamp: number | null = null;
    const flush = () => {
      if (timestamp !== null && [...lastByStation.values()].some(event => {
        const station=result.model.stations[event.station];
        return station !== undefined && station.role !== "pass_through" && station.servers > 0 && event.busy_servers >= station.servers && event.queue_depth > 0;
      })) found.push(timestamp);
      lastByStation.clear();
    };
    for (const event of result.trace) {
      if (timestamp !== event.time_ms) { flush(); timestamp=event.time_ms; }
      lastByStation.set(event.station,event);
    }
    flush();
    times=found;
    queuedPressureTimes.set(result,times);
  }
  let low=0, high=times.length;
  while (low < high) { const mid=(low+high)>>>1; if (times[mid]! <= position) low=mid+1; else high=mid; }
  return times[low] ?? null;
}

/** A delta of one figure between two reports, or `null` when either side does not report it. */
export interface FigureDelta {
  readonly previous: number;
  readonly current: number;
  readonly difference: number;
}

/**
 * The difference between the same figure in the previous and current report.
 *
 * Both sides read the same field of the same response shape, so the readout is a subtraction of two
 * engine figures rather than a client-side estimate.
 */
export function deltaOf(previous: number | null, current: number | null): FigureDelta | null {
  if (previous === null || current === null) {
    return null;
  }
  return { previous, current, difference: current - previous };
}

/** The report before the current one, if the surface is holding one. */
export function previousResult(state: SimulationState) {
  return state.previousReport?.result ?? null;
}

/** The current report's result, if the surface is holding one. */
export function currentResult(state: SimulationState) {
  return state.report?.result ?? null;
}

/** The engine's or the transport's own words for why a run did not produce a report. */
export function failureMessage(failure: RunFailure): string {
  return failure.kind === "unreachable" ? failure.message : failure.refusal.message;
}

import { keepLabRun, keptLabRun } from "../app/labMemory";
import { SimulationContext, SimulationFrameContext } from "./simulationContext";
import { supportsOutcomeComparison } from './comparisons/outcomeComparison';
/**
 * The simulation provider.
 *
 * It owns three things and keeps them apart:
 *
 * - **The run**: a debounced request to `POST /graphs/simulate` whenever the document or a run input
 *   changes, with the previous report retained as the delta baseline.
 * - **The frame index**: built once per report, never per position.
 * - **The playback clock**: a `requestAnimationFrame` loop that advances UI state. It dispatches
 *   `transport/advance` and nothing else, so DESIGN_STANDARD rule 4 holds structurally rather than by
 *   convention: no code path from the clock can reach the engine.
 *
 * It publishes two contexts. `useSimulation()` carries everything that holds still while a run plays:
 * the run, the report, the selection and the transport. `useSimulationFrame()` carries the playhead and
 * what is derived from it, which changes on every animation frame. Only the parts that draw the frame
 * read the second one, so playback re-renders them and leaves the workbench and the canvas shell alone.
 *
 * The context also carries the motion preference. Reduced motion replaces movement with state — the
 * canvas draws the same particles at their reported positions and the scrubber still works — so no
 * information is ever available only while something moves.
 */

import {
  useCallback,
  useContext,
  useEffect,
  useLayoutEffect,
  useMemo,
  useReducer,
  useRef,
  useState,
  type ReactNode,
} from "react";

import type { Graph } from "@azmuth-hld/contracts";

import { capacity } from "./capacityClient";
import { DEFAULT_CAPACITY_SETTINGS, analysisOf, sweepOf } from "./capacity/CapacityPanel";
import type { CapacityReport } from "./capacityTypes";
import { simulate } from "./client";
import { attachFrameProbe, createFrameProbe, type FrameProbeWindow } from "./frameProbe";
import { followDwellMs, followStep, followStops, isFollowSpeed, stopAt, type FollowStop } from "./follow";
import { journeyOf, type RequestJourney } from "./frame";
import { ribbonOf, longestWaitingJourney, slowestJourney, type Ribbon } from "./ribbon";
import {
  buildFrame,
  buildFrameIndex,
  engineBottleneck,
  MAX_DRAWN_PARTICLES,
  stationMetrics,
  stationSeries,
  traceKindCounts,
  type FrameIndex,
  type FrameStation,
  type SimulationFrame,
} from "./frame";
import {
  deltaOf,
  nextSaturationMs as queuedPressureAfter,
  INITIAL_SIMULATION_STATE,
  simulationReducer,
  transportAvailable,
  type FigureDelta,
  type Lens,
  type PlaybackSpeed,
  type RunFailure,
  type SimulationState,
} from "./playback";
import {
  buildRunRequest,
  workloadGraph,
  defaultRunSettings,
  settingsEqual,
  toCapacityRunInputs,
  type RunSettings,
} from "./runInputs";
import type { SimulationReport, StationMetrics, StationSeries } from "./types";

/** How long after the last edit a re-run is sent. One interaction, one run. */
export const RERUN_DEBOUNCE_MS = 400;

/**
 * The simulation state without the playhead.
 *
 * The position changes on every animation frame, so it is published by the frame context instead. A
 * consumer that needs it reads `useSimulationFrame().position`.
 */
export type StableSimulationState = Omit<SimulationState, "position">;

/** What the surface reads from the provider. Nothing here changes while the playhead moves. */
export interface SimulationContextValue {
  readonly state: StableSimulationState;
  readonly settings: RunSettings;
  readonly frameIndex: FrameIndex | null;
  readonly report: SimulationReport | null;
  readonly previousReport: SimulationReport | null;
  readonly bottleneck: StationMetrics | null;
  readonly previousBottleneck: StationMetrics | null;
  readonly bottleneckDelta: FigureDelta | null;
  readonly endToEndDelta: FigureDelta | null;
  readonly selectedMetrics: StationMetrics | null;
  readonly selectedSeries: StationSeries | null;
  readonly runCount: number;
  readonly kindCounts: Readonly<Record<string, number>> | null;
  readonly reducedMotion: boolean;
  readonly playable: boolean;
  readonly drawnParticleCap: number;
  /**
   * The frame at the playhead, read when it is asked for rather than subscribed to. An event handler that
   * hit-tests the drawn requests calls it, so the component that owns the handler does not re-render per
   * frame to keep its copy current.
   */
  readonly readFrame: () => SimulationFrame | null;
  readonly setSettings: (settings: RunSettings) => void;
  readonly updateSettings: (change: Partial<RunSettings>) => void;
  readonly runNow: () => void;
  /** Makes the next run start from the beginning and play as soon as it settles. */
  readonly armReplay: () => void;
  readonly toggle: () => void;
  readonly play: () => void;
  readonly pause: () => void;
  readonly seek: (position: number) => void;
  readonly setSpeed: (speed: PlaybackSpeed) => void;
  readonly step: (direction: 1 | -1) => void;
  readonly nextRejection: () => void;
  readonly nextSaturation: () => void;
  readonly setLoop: (loop: boolean) => void;
  readonly selectStation: (stationId: string | null) => void;
  readonly selectEvent: (sequence: number) => void;
  readonly toggleTimeline: () => void;
  /** Which lens the canvas is showing. */
  readonly lens: Lens;
  readonly setLens: (lens: Lens) => void;
  /** The request being followed, its journey, its ribbon and the follow plan. */
  readonly selectedRequest: number | null;
  readonly selectedJourney: RequestJourney | null;
  readonly ribbon: Ribbon | null;
  readonly followPlan: readonly FollowStop[];
  /** The station of the stop the playhead is sitting on, or `null` between stops. It changes per hop. */
  readonly followStationId: string | null;
  /** Stations on the followed request's path, so the canvas can fade everything else. */
  readonly pathStationIds: ReadonlySet<string>;
  /** Whether playback is currently following the selected request rather than running the whole graph. */
  readonly following: boolean;
  /** Wall-clock milliseconds the current hop is held at the current speed. */
  readonly followDwell: number;
  readonly selectRequest: (request: number | null, options?: { readonly seek: boolean }) => void;
  /** Follows the request the trace reports as slowest, and puts the playhead at its arrival. */
  readonly followSlowest: () => void;
  /** Follows the request that waited longest, and puts the playhead at its arrival. */
  readonly followLongestWaiting: () => void;
  readonly setPaletteOpen: (open: boolean) => void;
  readonly setShortcutsOpen: (open: boolean) => void;
  /** The last capacity response for this document, or `null`. */
  readonly capacity: CapacityReport | null;
  readonly capacityPhase: "idle" | "running" | "completed" | "refused" | "unreachable";
  readonly runSweep: () => void;
}

/** What the surface reads from the provider that changes with the playhead, on every animation frame. */
export interface SimulationFrameValue {
  /** Playback position in milliseconds of simulated time. */
  readonly position: number;
  readonly frame: SimulationFrame | null;
  /** The previous run's frame at the current position, drawn as the ghost the change is read against. */
  readonly ghostFrame: SimulationFrame | null;
  /** The selected component as the frame shows it, or `null`. */
  readonly selectedStation: FrameStation | null;
  /** The stop the playhead is sitting on, or `null` between stops. */
  readonly followStop: FollowStop | null;
  /** Milliseconds of the first rejection after the playhead, or `null` when there is none. */
  readonly nextRejectionMs: number | null;
  /** Milliseconds of the first saturation after the playhead, or `null` when there is none. */
  readonly nextSaturationMs: number | null;
}

/** Reads the reduced-motion preference, and keeps reading it while it changes. */
function useReducedMotion(): boolean {
  const [reduced, setReduced] = useState(false);

  useEffect(() => {
    if (typeof window.matchMedia !== "function") {
      return;
    }
    const query = window.matchMedia("(prefers-reduced-motion: reduce)");
    setReduced(query.matches);
    const listener = (event: MediaQueryListEvent) => {
      setReduced(event.matches);
    };
    query.addEventListener("change", listener);
    return () => {
      query.removeEventListener("change", listener);
    };
  }, []);

  return reduced;
}

/** Props for the provider. */
export interface SimulationProviderProps {
  readonly document: Graph;
  readonly children: ReactNode;
}

/**
 * Provides the run, the frame and the transport to the whole surface.
 *
 * The document is the single source of the run: a document edit and a run-input edit both arrive here as
 * "the inputs the engine would receive have changed", and both take the same path — one debounced
 * request, one replaced trace, the playhead kept where it still exists.
 */
export function SimulationProvider({ document, children }: SimulationProviderProps) {
  // A Lab that was left for Learn comes back set up as it was: same traffic, lens and speed.
  const [state, dispatch] = useReducer(simulationReducer, INITIAL_SIMULATION_STATE, (initial) => {
    const kept = keptLabRun();
    return kept === null ? initial : { ...initial, lens: kept.lens, speed: kept.speed };
  });
  const [settings, setSettingsState] = useState<RunSettings>(() => keptLabRun()?.settings ?? defaultRunSettings());
  useEffect(() => {
    keepLabRun({ settings, lens: state.lens, speed: state.speed });
  }, [settings, state.lens, state.speed]);
  const [runCount, setRunCount] = useState(0);
  /**
   * The capacity response the Pressure sentence reads, and its own phase.
   *
   * It is asked for once per document revision while a lens that needs it is showing, because the
   * binding constraint and the "what would not help" line are fields of the capacity response and the
   * run report does not carry them. Nothing else here is derived from it.
   */
  const [sweep, setSweep] = useState<{
    readonly phase: "idle" | "running" | "completed" | "refused" | "unreachable";
    readonly report: CapacityReport | null;
    readonly revision: string;
  }>({ phase: "idle", report: null, revision: "" });
  const sweepAbortRef = useRef<AbortController | null>(null);
  const sweepSequenceRef = useRef(0);
  const reducedMotion = useReducedMotion();
  const inFlightRef = useRef(0);
  const rerunTimerRef = useRef<number | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  /** The graph and settings of the last request, so the debounce only fires on a real change. */
  const lastSentRef = useRef<{ graph: Graph; settings: RunSettings } | null>(null);
  /** Set when the next run should open at the start and play: a journey or a "try next" action. */
  const replayArmedRef = useRef(false);
  /**
   * The frame-rate probe. The packet requires a recorded reading per playback speed, and the only honest
   * source is this clock: a second `requestAnimationFrame` loop in a test is throttled to the same display
   * cadence whether or not the surface kept up.
   */
  const probeRef = useRef(createFrameProbe());
  /** The current speed and position, read by the clock without restarting it. */
  const speedRef = useRef<PlaybackSpeed>(state.speed);
  const positionRef = useRef(0);
  speedRef.current = state.speed;
  positionRef.current = state.position;
  /**
   * The follow plan and whether it is active, read by the clock without restarting it.
   *
   * The clock's effect depends on `playing` alone, for the reason UI-003 recorded: an effect that
   * depended on the whole state tore down and rebuilt the animation frame loop on every advance, and
   * silently reset the frame-rate probe with it.
   */
  const followRef = useRef<{ readonly active: boolean; readonly stops: readonly FollowStop[] }>({
    active: false,
    stops: [],
  });

  useEffect(() => {
    attachFrameProbe(probeRef.current, window as unknown as FrameProbeWindow);
  }, []);

  const run = useCallback((next: RunSettings, keepPosition: boolean, graph: Graph, playOnComplete = false) => {
    if (rerunTimerRef.current !== null) window.clearTimeout(rerunTimerRef.current);
    rerunTimerRef.current = null;
    const request = buildRunRequest(graph, next);
    const inFlight = inFlightRef.current + 1;
    inFlightRef.current = inFlight;
    lastSentRef.current = { graph, settings: next };
    const replay = playOnComplete || replayArmedRef.current;
    const fromStart = replayArmedRef.current;
    replayArmedRef.current = false;
    dispatch({ type: "run/start", request, inFlight, keepPosition: keepPosition && !fromStart });
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;
    void simulate(request, controller.signal).then((attempt) => {
      if (controller.signal.aborted || inFlight !== inFlightRef.current) return;
      if (attempt.outcome === "unreachable") {
        dispatch({
          type: "run/settled",
          inFlight,
          answer: { kind: "failed", failure: { kind: "unreachable", message: attempt.message } },
        });
        return;
      }
      if (attempt.outcome === "completed") {
        dispatch({ type: "run/settled", inFlight, answer: { kind: "completed", response: attempt.response } });
        if (replay && inFlight === inFlightRef.current) dispatch({ type: "transport/play" });
        setRunCount((count) => count + 1);
        return;
      }
      dispatch({
        type: "run/settled",
        inFlight,
        answer: {
          kind: "failed",
          failure: { kind: "refusal", refusal: attempt.refusal, response: attempt.response },
        },
      });
    });
  }, []);

  // One re-run path for both edit kinds. `keepPosition` is true once a run exists, because a re-run
  // replaces the trace under a playhead the user is already holding; the reducer clamps it into the new
  // covered window. The first run is immediate: a workbench holding a document should not sit empty for
  // the length of a debounce.
  useEffect(() => {
    const sent = lastSentRef.current;
    if (sent !== null && settingsEqual(sent.settings, settings) && sent.graph === document && !abortRef.current?.signal.aborted) {
      return;
    }
    if (sent === null && document.nodes.length === 0) return;
    abortRef.current?.abort();
    sweepAbortRef.current?.abort();
    sweepSequenceRef.current += 1;
    setSweep({ phase:"idle",report:null,revision:"" });
    if (document.nodes.length === 0) {
      inFlightRef.current += 1;
      lastSentRef.current = null;
      dispatch({ type:"document/changed",inFlight:inFlightRef.current,empty:true });
      return;
    }
    if (sent !== null) {
      // A held report belongs to a document or inputs that no longer exist. Mark it stale now rather
      // than when the answer arrives, so no figure is read as current in the meantime.
      inFlightRef.current += 1;
      dispatch({ type: "document/changed", inFlight:inFlightRef.current });
    }
    const delay = sent === null ? 0 : RERUN_DEBOUNCE_MS;
    const handle = window.setTimeout(() => {
      rerunTimerRef.current = null;
      run(settings, sent !== null, document);
    }, delay);
    rerunTimerRef.current = handle;
    return () => {
      window.clearTimeout(handle);
    };
  }, [document, run, settings]);

  useEffect(() => () => {
    abortRef.current?.abort();
    sweepAbortRef.current?.abort();
  }, []);

  // The playback clock. It reads the wall clock to decide how far to advance and dispatches UI state
  // only; the frame it produces is a pure function of the trace and the position it lands on.
  //
  // The speed is read from a ref rather than from the effect's dependencies, because the effect must run
  // exactly once per play/pause. Depending on the whole state would tear the loop down and rebuild it on
  // every advance — which is also what silently reset the frame-rate probe on every frame.
  //
  // At or below `FOLLOW_MAX_SPEED` with a request selected, the clock stops being a clock: it asks the
  // pure follow plan where the next reported hop boundary is, lands there and holds for the dwell. The
  // position it asks for is tracked locally (`asked`) so a frame that runs before React has committed the
  // previous one cannot advance twice.
  useEffect(() => {
    if (!state.playing || state.lens === "flow") {
      return;
    }
    probeRef.current.reset(positionRef.current);
    let frameHandle = 0;
    let previous = performance.now();
    let holdUntil = 0;
    let asked: number | null = null;
    const tick = (now: number) => {
      const elapsed = now - previous;
      previous = now;
      probeRef.current.record(elapsed);
      const follow = followRef.current;
      if (follow.active && follow.stops.length > 0) {
        const base = asked ?? positionRef.current;
        const step = followStep({
          positionMs: base,
          nowMs: now,
          holdUntilMs: holdUntil,
          speed: speedRef.current,
          stops: follow.stops,
        });
        holdUntil = step.holdUntilMs;
        if (step.moved) {
          asked = step.positionMs;
          dispatch({ type: "transport/advance", position: step.positionMs - base });
        } else if (step.atEnd) {
          dispatch({ type: "transport/pause" });
        }
      } else {
        asked = null;
        dispatch({ type: "transport/advance", position: elapsed * speedRef.current });
      }
      frameHandle = window.requestAnimationFrame(tick);
    };
    frameHandle = window.requestAnimationFrame(tick);
    return () => {
      window.cancelAnimationFrame(frameHandle);
    };
  }, [state.playing, state.lens]);

  // Hide incompatible figures during the render preceding effect invalidation as well.
  const inputsCurrent = useMemo(() => state.request !== null && lastSentRef.current?.graph === document && settingsEqual(lastSentRef.current.settings, settings),[document,settings,state.request]);
  const visibleState = useMemo(() => inputsCurrent && !state.stale ? state : { ...state,report:null,previousReport:null,failure:null,playing:false,selectedRequest:null,selectedSequence:null,bottleneckStationId:null,stale:state.stale || state.request !== null },[inputsCurrent,state]);
  // Every field except the playhead, so the stable context does not change on `transport/advance`.
  const {
    request, requestRevision, report: visibleReport, previousReport: visiblePreviousReport, phase, failure, inFlight,
    playing, speed, loop, selectedStationId, selectedSequence, timelineOpen, stale, bottleneckStationId, lens,
    selectedRequest, paletteOpen, shortcutsOpen,
  } = visibleState;
  const stableState = useMemo<StableSimulationState>(
    () => ({
      request, requestRevision, report: visibleReport, previousReport: visiblePreviousReport, phase, failure, inFlight,
      playing, speed, loop, selectedStationId, selectedSequence, timelineOpen, stale, bottleneckStationId, lens,
      selectedRequest, paletteOpen, shortcutsOpen,
    }),
    [
      request, requestRevision, visibleReport, visiblePreviousReport, phase, failure, inFlight,
      playing, speed, loop, selectedStationId, selectedSequence, timelineOpen, stale, bottleneckStationId, lens,
      selectedRequest, paletteOpen, shortcutsOpen,
    ],
  );
  const visibleResponse = visibleState.report;
  const frameIndex = useMemo(
    () => (visibleResponse?.result === undefined ? null : buildFrameIndex(visibleResponse.result)),
    [visibleResponse],
  );

  const frame = useMemo(
    () => (frameIndex === null ? null : buildFrame(frameIndex, state.position)),
    [frameIndex, state.position],
  );

  /**
   * The previous run's frame at the same position.
   *
   * This is the ghost a Levers change is read against: the same instant of the run before the one on
   * screen, available in the component queue tooltip. It is a frame of the previous report and never a
   * client-side estimate of what the change did.
   */
  const previousIndex = useMemo(
    () => (visibleResponse === null || state.previousReport?.result === undefined ? null : buildFrameIndex(state.previousReport.result)),
    [state.previousReport, visibleResponse],
  );
  const frameRef = useRef<SimulationFrame | null>(frame);
  useLayoutEffect(() => {
    frameRef.current = frame;
  }, [frame]);
  const readFrame = useCallback(() => frameRef.current, []);

  const ghostFrame = useMemo(
    () => (previousIndex === null ? null : buildFrame(previousIndex, state.position)),
    [previousIndex, state.position],
  );

  const selectedJourney = useMemo(
    () => (frameIndex === null || state.selectedRequest === null ? null : journeyOf(frameIndex, state.selectedRequest)),
    [frameIndex, state.selectedRequest],
  );
  const ribbon = useMemo(() => (selectedJourney === null ? null : ribbonOf(selectedJourney)), [selectedJourney]);
  const followPlan = useMemo(() => (ribbon === null ? [] : followStops(ribbon)), [ribbon]);
  const following =
    isFollowSpeed(state.speed) && state.selectedRequest !== null && followPlan.length > 0;
  followRef.current = { active: following, stops: followPlan };
  const followStopNow = useMemo(() => stopAt(followPlan, state.position), [followPlan, state.position]);
  const followStationId = followStopNow?.stationId ?? null;

  const pathStationIds = useMemo(() => {
    const ids = new Set<string>();
    for (const visit of selectedJourney?.visits ?? []) {
      ids.add(visit.stationId);
    }
    return ids;
  }, [selectedJourney]);

  const report = visibleResponse?.result ?? null;
  const previous = visibleResponse === null ? null : state.previousReport?.result ?? null;
  // Report aggregates do not change as the playhead moves. Keep trace-wide work off the frame loop.
  const bottleneck = useMemo(() => report === null ? null : engineBottleneck(report), [report]);
  const previousBottleneck = useMemo(() => previous === null ? null : engineBottleneck(previous), [previous]);
  const kindCounts = useMemo(() => frameIndex === null ? null : traceKindCounts(frameIndex), [frameIndex]);

  const selectedStation =
    frame === null || state.selectedStationId === null
      ? null
      : (frame.stations.find((station) => station.id === state.selectedStationId) ?? null);

  const selectedMetrics = useMemo(
    () => report === null || state.selectedStationId === null ? null : stationMetrics(report, state.selectedStationId),
    [report, state.selectedStationId],
  );
  const selectedSeries = useMemo(
    () => report === null || state.selectedStationId === null ? null : stationSeries(report, state.selectedStationId),
    [report, state.selectedStationId],
  );

  const nextRejectionMs = useMemo(() => {
    const trace = report?.trace;
    if (trace === undefined) {
      return null;
    }
    return trace.find((event) => event.kind === "rejection" && event.time_ms > state.position)?.time_ms ?? null;
  }, [report, state.position]);

  const nextSaturationMs = useMemo(() => queuedPressureAfter(visibleResponse,state.position),[visibleResponse,state.position]);

  const comparisonWindow=report!==null && previous!==null && supportsOutcomeComparison(report) && supportsOutcomeComparison(previous) && report.covered_ms===previous.covered_ms;
  const bottleneckDelta = comparisonWindow ? deltaOf(
    previousBottleneck?.utilisation_permille ?? null,
    bottleneck?.utilisation_permille ?? null,
  ) : null;

  const endToEndDelta = comparisonWindow ? deltaOf(
    previous?.network.end_to_end_latency.status === "available"
      ? previous.network.end_to_end_latency.median_ms
      : null,
    report?.network.end_to_end_latency.status === "available"
      ? report.network.end_to_end_latency.median_ms
      : null,
  ) : null;

  /**
   * Asks the capacity route for a sweep of this document.
   *
   * The body is the run panel's own inputs without an arrival interval — each swept point supplies its
   * own — and the analysis budgets the sweep ships with. A refusal and an unreachable service are kept
   * apart from a report exactly as the run is.
   */
  const sweepKey = useMemo(() => JSON.stringify([document, settings]), [document, settings]);
  const runSweep = useCallback(() => {
    if (settings.workloads?.length) return;
    const request = {
      graph: workloadGraph(document, settings),
      run: toCapacityRunInputs(settings),
      sweep: sweepOf(DEFAULT_CAPACITY_SETTINGS),
      analysis: analysisOf(DEFAULT_CAPACITY_SETTINGS),
    };
    sweepAbortRef.current?.abort();
    const sequence = ++sweepSequenceRef.current;
    const controller = new AbortController();
    sweepAbortRef.current = controller;
    setSweep({ phase:"running",report:null,revision:sweepKey });
    void capacity(request, controller.signal).then((attempt) => {
      if (controller.signal.aborted || sequence !== sweepSequenceRef.current) return;
      if (attempt.outcome === "completed") {
        setSweep({ phase: "completed", report: attempt.report, revision: sweepKey });
        return;
      }
      if (attempt.outcome === "unreachable") {
        setSweep({ phase: "unreachable", report: null, revision: "" });
        return;
      }
      setSweep({ phase: "refused", report: null, revision: "" });
    });
  }, [document, settings, sweepKey]);

  // One sweep per document revision, and only while a lens that reads it is showing. The capacity
  // response names the binding station and what would not help; without it the Pressure sentence falls
  // back to the run's own aggregate and says so.
  const sweepWanted = !settings.workloads?.length && (state.lens === "pressure" || state.lens === "levers");
  useEffect(() => {
    if (!sweepWanted || state.phase !== "completed" || report === null) {
      return;
    }
    if (sweep.phase === "running" || sweep.revision === sweepKey) {
      return;
    }
    const handle = window.setTimeout(() => {
      runSweep();
    }, RERUN_DEBOUNCE_MS);
    return () => {
      window.clearTimeout(handle);
    };
  }, [document.revision, report, runSweep, state.phase, sweep.phase, sweep.revision, sweepWanted, sweepKey]);

  /**
   * Follows one request: the canvas fades to its path, the ribbon is drawn from its journey, and at a
   * follow speed the playhead walks its hops.
   *
   * `seek` is only passed by the keyboard picks, which name a request the reader cannot see yet; a click
   * on a moving dot must not move the playhead under the pointer.
   */
  const selectRequest = useCallback(
    (request: number | null, options?: { readonly seek: boolean }) => {
      dispatch({ type: "request/select", request });
      if (request === null || options?.seek !== true || frameIndex === null) {
        return;
      }
      const journey = journeyOf(frameIndex, request);
      const start = journey?.visits[0]?.arrivalMs;
      if (start !== undefined) {
        dispatch({ type: "transport/seek", position: start });
      }
    },
    [frameIndex],
  );

  const followSlowest = useCallback(() => {
    if (frameIndex === null) {
      return;
    }
    const pick = slowestJourney(frameIndex);
    if (pick !== null) {
      selectRequest(pick.request, { seek: true });
    }
  }, [frameIndex, selectRequest]);

  const followLongestWaiting = useCallback(() => {
    if (frameIndex === null) {
      return;
    }
    const pick = longestWaitingJourney(frameIndex);
    if (pick !== null) {
      selectRequest(pick.request, { seek: true });
    }
  }, [frameIndex, selectRequest]);

  const updateSettings = useCallback((change: Partial<RunSettings>) => {
    setSettingsState((current) => ({ ...current, ...change }));
  }, []);

  const setSettings = useCallback((next: RunSettings) => {
    setSettingsState(next);
  }, []);

  const runNow = useCallback(() => {
    run(settings, false, document, true);
  }, [document, run, settings]);

  const selectStation = useCallback((stationId: string | null) => {
    dispatch({ type: "station/select", stationId });
  }, []);

  const selectEvent = useCallback((sequence: number) => {
    dispatch({ type: "timeline/select", sequence });
  }, []);

  const value = useMemo<SimulationContextValue>(
    () => ({
      state: stableState,
      settings,
      frameIndex,
      report,
      previousReport: previous,
      bottleneck,
      previousBottleneck,
      bottleneckDelta,
      endToEndDelta,
      selectedMetrics,
      selectedSeries,
      runCount,
      kindCounts,
      reducedMotion,
      playable: inputsCurrent && transportAvailable(stableState),
      drawnParticleCap: MAX_DRAWN_PARTICLES,
      readFrame,
      setSettings,
      updateSettings,
      runNow,
      armReplay: () => {
        replayArmedRef.current = true;
      },
      toggle: () => {
        dispatch({ type: "transport/toggle" });
      },
      play: () => {
        dispatch({ type: "transport/play" });
      },
      pause: () => {
        dispatch({ type: "transport/pause" });
      },
      seek: (position: number) => {
        dispatch({ type: "transport/seek", position });
      },
      setSpeed: (speed: PlaybackSpeed) => {
        dispatch({ type: "transport/speed", speed });
      },
      step: (direction: 1 | -1) => {
        dispatch({ type: "transport/step", direction });
      },
      nextRejection: () => {
        dispatch({ type: "transport/next-rejection" });
      },
      nextSaturation: () => {
        dispatch({ type: "transport/next-saturation" });
      },
      setLoop: (loop: boolean) => {
        dispatch({ type: "transport/loop", loop });
      },
      selectStation,
      selectEvent,
      toggleTimeline: () => {
        dispatch({ type: "timeline/toggle" });
      },
      lens: stableState.lens,
      setLens: (lens: Lens) => {
        dispatch({ type: "lens/set", lens });
      },
      selectedRequest: visibleState.selectedRequest,
      selectedJourney,
      ribbon,
      followPlan,
      followStationId,
      pathStationIds,
      following,
      followDwell: followDwellMs(stableState.speed),
      selectRequest,
      followSlowest,
      followLongestWaiting,
      setPaletteOpen: (open: boolean) => {
        dispatch({ type: "palette/set", open });
      },
      setShortcutsOpen: (open: boolean) => {
        dispatch({ type: "shortcuts/set", open });
      },
      capacity: !inputsCurrent || stableState.stale || settings.workloads?.length || sweep.revision !== sweepKey ? null : sweep.report,
      capacityPhase: !inputsCurrent || stableState.stale || sweep.revision !== sweepKey ? "idle" : sweep.phase,
      runSweep,
    }),
    [
      stableState,
      inputsCurrent,
      sweepKey,
      settings,
      frameIndex,
      kindCounts,
      report,
      previous,
      bottleneck,
      previousBottleneck,
      bottleneckDelta,
      endToEndDelta,
      selectedMetrics,
      selectedSeries,
      runCount,
      reducedMotion,
      readFrame,
      setSettings,
      updateSettings,
      runNow,
      selectStation,
      selectEvent,
      selectedJourney,
      ribbon,
      followPlan,
      followStationId,
      pathStationIds,
      following,
      selectRequest,
      followSlowest,
      followLongestWaiting,
      sweep,
      runSweep,
    ],
  );

  const frameValue = useMemo<SimulationFrameValue>(
    () => ({
      position: state.position,
      frame,
      ghostFrame,
      selectedStation,
      followStop: followStopNow,
      nextRejectionMs,
      nextSaturationMs,
    }),
    [state.position, frame, ghostFrame, selectedStation, followStopNow, nextRejectionMs, nextSaturationMs],
  );

  return (
    <SimulationContext.Provider value={value}>
      <SimulationFrameContext.Provider value={frameValue}>{children}</SimulationFrameContext.Provider>
    </SimulationContext.Provider>
  );
}

/** Reads the simulation context. Throws when used outside the provider, which is a wiring bug. */
export function useSimulation(): SimulationContextValue {
  const value = useContext(SimulationContext);
  if (value === null) {
    throw new Error("useSimulation must be used inside a SimulationProvider");
  }
  return value;
}

/**
 * Reads what changes with the playhead. A component that calls this re-renders on every animation frame
 * while a run plays, so only the parts that draw the frame should.
 */
export function useSimulationFrame(): SimulationFrameValue {
  const value = useContext(SimulationFrameContext);
  if (value === null) {
    throw new Error("useSimulationFrame must be used inside a SimulationProvider");
  }
  return value;
}

/** The reported figures a bottleneck rests on, named for the callout. */
export function bottleneckMetric(station: StationMetrics): string {
  const utilisation =
    station.utilisation_permille === null
      ? "no capacity, so no utilisation"
      : `${String(station.utilisation_permille)} per-mille`;
  return `${utilisation} from ${String(station.busy_ms)} ms busy of ${String(station.capacity_ms)} ms capacity`;
}

/** The failure's own words, whichever side produced it. */
export function failureText(failure: RunFailure): string {
  return failure.kind === "unreachable" ? failure.message : failure.refusal.message;
}

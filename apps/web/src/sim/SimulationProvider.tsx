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
 * The context also carries the motion preference. Reduced motion replaces movement with state — the
 * canvas draws the same particles at their reported positions and the scrubber still works — so no
 * information is ever available only while something moves.
 */

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useReducer,
  useRef,
  useState,
  type ReactNode,
} from "react";

import type { Graph } from "@azmuth-hld/contracts";

import { simulate } from "./client";
import { attachFrameProbe, createFrameProbe, type FrameProbeWindow } from "./frameProbe";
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
  INITIAL_SIMULATION_STATE,
  simulationReducer,
  transportAvailable,
  type FigureDelta,
  type PlaybackSpeed,
  type RunFailure,
  type SimulationState,
} from "./playback";
import { buildRunRequest, defaultRunSettings, settingsEqual, type RunSettings } from "./runInputs";
import type { SimulationReport, StationMetrics, StationSeries } from "./types";

/** How long after the last edit a re-run is sent. One interaction, one run. */
export const RERUN_DEBOUNCE_MS = 400;

/** What the surface reads from the provider. */
export interface SimulationContextValue {
  readonly state: SimulationState;
  readonly settings: RunSettings;
  readonly frameIndex: FrameIndex | null;
  readonly frame: SimulationFrame | null;
  readonly report: SimulationReport | null;
  readonly previousReport: SimulationReport | null;
  readonly bottleneck: StationMetrics | null;
  readonly previousBottleneck: StationMetrics | null;
  readonly bottleneckDelta: FigureDelta | null;
  readonly endToEndDelta: FigureDelta | null;
  readonly selectedStation: FrameStation | null;
  readonly selectedMetrics: StationMetrics | null;
  readonly selectedSeries: StationSeries | null;
  readonly runCount: number;
  readonly kindCounts: Readonly<Record<string, number>> | null;
  readonly reducedMotion: boolean;
  readonly playable: boolean;
  readonly drawnParticleCap: number;
  readonly setSettings: (settings: RunSettings) => void;
  readonly updateSettings: (change: Partial<RunSettings>) => void;
  readonly runNow: () => void;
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
  /** Milliseconds of the first rejection after the playhead, or `null` when there is none. */
  readonly nextRejectionMs: number | null;
  /** Milliseconds of the first saturation after the playhead, or `null` when there is none. */
  readonly nextSaturationMs: number | null;
}

const SimulationContext = createContext<SimulationContextValue | null>(null);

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
  const [state, dispatch] = useReducer(simulationReducer, INITIAL_SIMULATION_STATE);
  const [settings, setSettingsState] = useState<RunSettings>(defaultRunSettings);
  const [runCount, setRunCount] = useState(0);
  const reducedMotion = useReducedMotion();
  const inFlightRef = useRef(0);
  const abortRef = useRef<AbortController | null>(null);
  /** The graph and settings of the last request, so the debounce only fires on a real change. */
  const lastSentRef = useRef<{ graph: Graph; settings: RunSettings } | null>(null);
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

  useEffect(() => {
    attachFrameProbe(probeRef.current, window as unknown as FrameProbeWindow);
  }, []);

  const run = useCallback((next: RunSettings, keepPosition: boolean, graph: Graph) => {
    const request = buildRunRequest(graph, next);
    const inFlight = inFlightRef.current + 1;
    inFlightRef.current = inFlight;
    lastSentRef.current = { graph, settings: next };
    dispatch({ type: "run/start", request, inFlight, keepPosition });
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;
    void simulate(request, controller.signal).then((attempt) => {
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
    if (sent !== null && settingsEqual(sent.settings, settings) && sent.graph === document) {
      return;
    }
    if (sent === null && document.nodes.length === 0) {
      return;
    }
    if (sent !== null) {
      // A held report belongs to a document or inputs that no longer exist. Mark it stale now rather
      // than when the answer arrives, so no figure is read as current in the meantime.
      dispatch({ type: "document/changed" });
    }
    const delay = sent === null ? 0 : RERUN_DEBOUNCE_MS;
    const handle = window.setTimeout(() => {
      run(settings, sent !== null, document);
    }, delay);
    return () => {
      window.clearTimeout(handle);
    };
  }, [document, run, settings]);

  // The playback clock. It reads the wall clock to decide how far to advance and dispatches UI state
  // only; the frame it produces is a pure function of the trace and the position it lands on.
  //
  // The speed is read from a ref rather than from the effect's dependencies, because the effect must run
  // exactly once per play/pause. Depending on the whole state would tear the loop down and rebuild it on
  // every advance — which is also what silently reset the frame-rate probe on every frame.
  useEffect(() => {
    if (!state.playing) {
      return;
    }
    probeRef.current.reset(positionRef.current);
    let frameHandle = 0;
    let previous = performance.now();
    const tick = (now: number) => {
      const elapsed = now - previous;
      previous = now;
      probeRef.current.record(elapsed);
      dispatch({ type: "transport/advance", position: elapsed * speedRef.current });
      frameHandle = window.requestAnimationFrame(tick);
    };
    frameHandle = window.requestAnimationFrame(tick);
    return () => {
      window.cancelAnimationFrame(frameHandle);
    };
  }, [state.playing]);

  const frameIndex = useMemo(
    () => (state.report?.result === undefined ? null : buildFrameIndex(state.report.result)),
    [state.report],
  );

  const frame = useMemo(
    () => (frameIndex === null ? null : buildFrame(frameIndex, state.position)),
    [frameIndex, state.position],
  );

  const report = state.report?.result ?? null;
  const previous = state.previousReport?.result ?? null;
  const bottleneck = report === null ? null : engineBottleneck(report);
  const previousBottleneck = previous === null ? null : engineBottleneck(previous);

  const selectedStation =
    frame === null || state.selectedStationId === null
      ? null
      : (frame.stations.find((station) => station.id === state.selectedStationId) ?? null);

  const selectedMetrics =
    report === null || state.selectedStationId === null ? null : stationMetrics(report, state.selectedStationId);
  const selectedSeries =
    report === null || state.selectedStationId === null ? null : stationSeries(report, state.selectedStationId);

  const nextRejectionMs = useMemo(() => {
    const trace = report?.trace;
    if (trace === undefined) {
      return null;
    }
    return trace.find((event) => event.kind === "rejection" && event.time_ms > state.position)?.time_ms ?? null;
  }, [report, state.position]);

  const nextSaturationMs = useMemo(() => {
    if (report === null) {
      return null;
    }
    for (const event of report.trace) {
      if (event.time_ms <= state.position) {
        continue;
      }
      const station = report.model.stations[event.station];
      if (station === undefined || station.role === "pass_through" || station.servers === 0) {
        continue;
      }
      if (event.busy_servers >= station.servers) {
        return event.time_ms;
      }
    }
    return null;
  }, [report, state.position]);

  const bottleneckDelta = deltaOf(
    previousBottleneck?.utilisation_permille ?? null,
    bottleneck?.utilisation_permille ?? null,
  );

  const endToEndDelta = deltaOf(
    previous?.network.end_to_end_latency.status === "available"
      ? previous.network.end_to_end_latency.median_ms
      : null,
    report?.network.end_to_end_latency.status === "available"
      ? report.network.end_to_end_latency.median_ms
      : null,
  );

  const updateSettings = useCallback((change: Partial<RunSettings>) => {
    setSettingsState((current) => ({ ...current, ...change }));
  }, []);

  const setSettings = useCallback((next: RunSettings) => {
    setSettingsState(next);
  }, []);

  const runNow = useCallback(() => {
    run(settings, true, document);
  }, [document, run, settings]);

  const selectStation = useCallback((stationId: string | null) => {
    dispatch({ type: "station/select", stationId });
  }, []);

  const selectEvent = useCallback((sequence: number) => {
    dispatch({ type: "timeline/select", sequence });
  }, []);

  const value = useMemo<SimulationContextValue>(
    () => ({
      state,
      settings,
      frameIndex,
      frame,
      report,
      previousReport: previous,
      bottleneck,
      previousBottleneck,
      bottleneckDelta,
      endToEndDelta,
      selectedStation,
      selectedMetrics,
      selectedSeries,
      runCount,
      kindCounts: frameIndex === null ? null : traceKindCounts(frameIndex),
      reducedMotion,
      playable: transportAvailable(state),
      drawnParticleCap: MAX_DRAWN_PARTICLES,
      setSettings,
      updateSettings,
      runNow,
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
      nextRejectionMs,
      nextSaturationMs,
    }),
    [
      state,
      settings,
      frameIndex,
      frame,
      report,
      previous,
      bottleneck,
      previousBottleneck,
      bottleneckDelta,
      endToEndDelta,
      selectedStation,
      selectedMetrics,
      selectedSeries,
      runCount,
      reducedMotion,
      setSettings,
      updateSettings,
      runNow,
      selectStation,
      selectEvent,
      nextRejectionMs,
      nextSaturationMs,
    ],
  );

  return <SimulationContext.Provider value={value}>{children}</SimulationContext.Provider>;
}

/** Reads the simulation context. Throws when used outside the provider, which is a wiring bug. */
export function useSimulation(): SimulationContextValue {
  const value = useContext(SimulationContext);
  if (value === null) {
    throw new Error("useSimulation must be used inside a SimulationProvider");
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

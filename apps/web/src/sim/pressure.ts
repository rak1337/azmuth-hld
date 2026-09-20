/**
 * Pressure: why the system is slow right now, and what would not help.
 *
 * The canvas shows waiting as chip stacks; this module is the sentence above it. Everything in it is
 * either a field of the capacity response or a timestamp/count the trace carried, and the two kinds are
 * kept apart on the surface: a fact is stated, and a projection is labelled as a projection.
 *
 * The one line nobody builds is the third one. The design asks for **what would not help**, and the
 * capacity response already derives it: at the load where the binding station crosses the threshold, the
 * next-most-utilised station below that threshold is where a change cannot fix the constraint. This
 * module names it, with the response's own per-mille figure, and calls it what it is — a projection from
 * a re-simulated model, not a promise about production.
 *
 * No figure is invented. Where the response does not answer — no sweep has been run, the sweep found no
 * saturation, a station's kind declares no capacity field — the sentence says exactly that.
 */

import type { CapacityReport, LoadRate } from "./capacityTypes";
import { engineBottleneck, type FrameIndex, type StationRecord } from "./frame";
import type { SimulationReport } from "./types";
import { formatPermille } from "./runInputs";

/** One line under the headline sentence. */
export interface PressureEvidence {
  readonly id: "queue-growth" | "projection" | "does-not-help";
  readonly text: string;
  /** Whether the line is a projection the engine re-simulated rather than a reported fact. */
  readonly projection: boolean;
  /**
   * What the line is, in one word, for the badge beside it.
   *
   * `reported` is a trace or response figure, `projection` is a re-simulated model result, and
   * `not_modelled` is the absence of an answer — which is a different thing from either and says so
   * rather than borrowing the badge of a fact.
   */
  readonly source: "reported" | "projection" | "not_modelled";
}

/** The binding constraint, named, with the evidence under it. */
export interface PressureConstraint {
  readonly stationId: string;
  /** Whether the name came from the capacity response or, with none, from the run's own aggregates. */
  readonly source: "capacity" | "run";
  /**
   * The station whose requests make up the binding station's queue, from the trace's own route events,
   * or `null` when the trace shows no relationship delivering into it.
   */
  readonly waitingFrom: string | null;
  /** The one sentence, in the largest type on screen. */
  readonly headline: string;
  /** Exactly three one-line pieces of evidence. */
  readonly evidence: readonly PressureEvidence[];
  /** The threshold the sweep declared, or `null` when there is no capacity response. */
  readonly thresholdPermille: number | null;
  /** The binding station's own reported per-mille utilisation, or `null`. */
  readonly observedPermille: number | null;
}

/** How one station's reported queue changed over the observed window. */
export interface QueueGrowth {
  readonly stationId: string;
  readonly minDepth: number;
  readonly maxDepth: number;
  /** First millisecond at which the maximum was reported. */
  readonly fromMs: number;
  /** Millisecond the maximum was reached. */
  readonly toMs: number;
  /** Queue depth at the playhead, from the same records. */
  readonly atPositionMs: number;
  readonly depthAtPosition: number;
}

/** The station's reported queue over the window, from the trace's own `queue_depth` fields. */
export function queueGrowthAt(index: FrameIndex, stationId: string, position: number): QueueGrowth | null {
  const stationIndex = index.stationIndexById.get(stationId);
  if (stationIndex === undefined) {
    return null;
  }
  const records: readonly StationRecord[] = index.stationRecords[stationIndex] ?? [];
  if (records.length === 0) {
    return null;
  }
  let minDepth = Number.POSITIVE_INFINITY;
  let maxDepth = 0;
  for (const record of records) {
    minDepth = Math.min(minDepth, record.queueDepth);
    maxDepth = Math.max(maxDepth, record.queueDepth);
  }
  const firstMax = records.find((record) => record.queueDepth === maxDepth) ?? records[0];
  const beforeMax = records.filter(
    (record) => record.timeMs <= (firstMax?.timeMs ?? 0) && record.queueDepth === minDepth,
  );
  const lastMin = beforeMax[beforeMax.length - 1] ?? records[0];
  let depthAtPosition = 0;
  for (const record of records) {
    if (record.timeMs > position) {
      break;
    }
    depthAtPosition = record.queueDepth;
  }
  return {
    stationId,
    minDepth: Number.isFinite(minDepth) ? minDepth : 0,
    maxDepth,
    fromMs: lastMin?.timeMs ?? 0,
    toMs: firstMax?.timeMs ?? 0,
    atPositionMs: position,
    depthAtPosition,
  };
}

/**
 * The station that delivered most of the binding station's work, from the trace's own route events.
 *
 * This is what makes "api is waiting on primary" a derivation rather than a phrase: the hop the trace
 * reports most often into the binding station came from this one.
 */
export function waitingFrom(index: FrameIndex, stationId: string): string | null {
  const counts = new Map<string, number>();
  for (const hop of index.hops) {
    if (hop.toStationId !== stationId) {
      continue;
    }
    counts.set(hop.fromStationId, (counts.get(hop.fromStationId) ?? 0) + 1);
  }
  let best: { id: string; count: number } | null = null;
  for (const [id, count] of counts) {
    if (best === null || count > best.count || (count === best.count && id < best.id)) {
      best = { id, count };
    }
  }
  return best?.id ?? null;
}

/** The longest wait the trace reports at one station, and how many waits it reports there. */
export function longestWaitAt(
  index: FrameIndex,
  stationId: string,
): { readonly longestMs: number; readonly waits: number } | null {
  let longest = 0;
  let waits = 0;
  for (const life of index.lives) {
    for (const segment of life.segments) {
      if (segment.stationId !== stationId || segment.endMs === null) {
        continue;
      }
      if (segment.stage !== "queued" && segment.stage !== "arrived") {
        continue;
      }
      waits += 1;
      longest = Math.max(longest, segment.endMs - segment.startMs);
    }
  }
  return waits === 0 ? null : { longestMs: longest, waits };
}

/** A load, as the capacity response echoes it. */
export function formatLoad(rate: LoadRate): string {
  const unit = rate.unit === "per_second" ? "requests/s" : rate.unit === "per_minute" ? "requests/min" : "requests/hour";
  return `${rate.value.toLocaleString("en-US")} ${unit}`;
}

/** The binding station and threshold the capacity response reports, or `null` when it names none. */
export function capacityBinding(capacity: CapacityReport | null): {
  readonly stationId: string;
  readonly pointIndex: number;
  readonly load: LoadRate;
  readonly observedPermille: number;
  readonly thresholdPermille: number;
} | null {
  if (capacity === null) {
    return null;
  }
  if (capacity.guidance.status === "derived") {
    return {
      stationId: capacity.guidance.binding_station,
      pointIndex: capacity.guidance.point_index,
      load: capacity.guidance.load,
      observedPermille: capacity.guidance.before_permille,
      thresholdPermille: capacity.guidance.threshold_permille,
    };
  }
  if (capacity.saturation.status === "reached") {
    return {
      stationId: capacity.saturation.binding_station,
      pointIndex: capacity.saturation.point_index,
      load: capacity.saturation.load,
      observedPermille: capacity.saturation.observed_permille,
      thresholdPermille: capacity.saturation.threshold_permille,
    };
  }
  return null;
}

/**
 * The station the response shows as the one that would not help: the most-utilised station at the
 * binding load that is still below the declared threshold.
 *
 * A station below the threshold cannot be what is binding, so changing it cannot remove the constraint.
 * A station whose kind declares a capacity field is preferred, because "adding a replica to it does not
 * help" is the sentence a reader can act on; where none is below the threshold the most-utilised station
 * that is below it is named instead, and the line says its kind declares no capacity field.
 */
export function doesNotHelp(
  capacity: CapacityReport | null,
): { readonly stationId: string; readonly permille: number | null; readonly scalable: boolean; readonly change: string } | null {
  if (capacity === null) {
    return null;
  }
  const binding = capacityBinding(capacity);
  if (binding === null) {
    return null;
  }
  const point = capacity.points.find((candidate) => candidate.index === binding.pointIndex);
  if (point === undefined) {
    return null;
  }
  const parametersOf = (stationId: string) => {
    const kind = capacity.model.stations.find((station) => station.station_id === stationId)?.kind;
    return capacity.model.kind_parameters.find((candidate) => candidate.kind === kind) ?? null;
  };
  let best: { stationId: string; permille: number; scalable: boolean } | null = null;
  for (const station of point.stations) {
    if (station.station_id === binding.stationId) {
      continue;
    }
    if (station.utilisation_permille === null || station.utilisation_permille >= binding.thresholdPermille) {
      continue;
    }
    const scalable = parametersOf(station.station_id)?.scalable ?? false;
    const better =
      best === null ||
      (scalable && !best.scalable) ||
      (scalable === best.scalable &&
        (station.utilisation_permille > best.permille ||
          (station.utilisation_permille === best.permille && station.station_id < best.stationId)));
    if (better) {
      best = { stationId: station.station_id, permille: station.utilisation_permille, scalable };
    }
  }
  if (best === null) {
    return null;
  }
  const parameters = parametersOf(best.stationId);
  return {
    stationId: best.stationId,
    permille: best.permille,
    scalable: best.scalable,
    change: parameters?.scale_field ?? "",
  };
}

/**
 * The one sentence, and the three lines under it.
 *
 * The headline names the binding station the capacity response reports — the criterion the packet sets —
 * or, when no sweep has answered, the run's own most-utilised station, saying which of the two it is. Its
 * evidence is always three lines: what the queue did (a trace fact), what the response projects would
 * help (a projection), and what the response shows would not help (also a projection).
 */
export function pressureConstraint(args: {
  readonly report: SimulationReport | null;
  readonly index: FrameIndex | null;
  readonly capacity: CapacityReport | null;
  readonly position: number;
}): PressureConstraint | null {
  const { report, index, capacity, position } = args;
  const binding = capacityBinding(capacity);
  const fallback = report === null ? null : engineBottleneck(report);
  const stationId = binding?.stationId ?? fallback?.station_id ?? null;
  if (stationId === null) {
    return null;
  }
  const source: PressureConstraint["source"] = binding === null ? "run" : "capacity";
  const observedPermille = binding?.observedPermille ?? fallback?.utilisation_permille ?? null;
  const thresholdPermille = binding?.thresholdPermille ?? null;
  const from = index === null ? null : waitingFrom(index, stationId);
  const growth = index === null ? null : queueGrowthAt(index, stationId, position);
  const wait = index === null ? null : longestWaitAt(index, stationId);

  const queueClause =
    growth === null
      ? "the trace reports no queue for it"
      : `${String(growth.depthAtPosition)} queued at ${String(Math.round(position))} ms`;
  const waitClause =
    wait === null
      ? "no wait reported at it"
      : `${String(wait.longestMs)} ms longest of ${String(wait.waits)} reported wait${wait.waits === 1 ? "" : "s"}`;
  const capacityClause =
    source === "capacity" && binding !== null
      ? `${stationId} at ${formatPermille(observedPermille)} of capacity for the swept load ${formatLoad(binding.load)}, against the ${String(binding.thresholdPermille)} ‰ threshold`
      : `${stationId} at ${formatPermille(observedPermille)} of capacity in this run; no capacity sweep has answered, so no threshold is declared`;

  const headline =
    from === null
      ? `${stationId} is the binding constraint — ${queueClause}, ${waitClause}; ${capacityClause}`
      : `${from} is waiting on ${stationId} — ${queueClause}, ${waitClause}; ${capacityClause}`;

  return {
    stationId,
    source,
    waitingFrom: from,
    headline,
    evidence: [
      queueEvidence(growth),
      projectionEvidence(capacity, stationId),
      doesNotHelpEvidence(capacity, thresholdPermille),
    ],
    thresholdPermille,
    observedPermille,
  };
}

/** The trace's own queue history at the binding station. */
function queueEvidence(growth: QueueGrowth | null): PressureEvidence {
  if (growth === null) {
    return {
      id: "queue-growth",
      text: "the trace retains no queue_depth event for this station, so its queue is not modelled here",
      projection: false,
      source: "not_modelled",
    };
  }
  if (growth.maxDepth === growth.minDepth) {
    return {
      id: "queue-growth",
      text: `queue held at ${String(growth.maxDepth)} across the ${String(growth.atPositionMs)} ms observed, from the trace's queue_depth`,
      projection: false,
      source: "reported",
    };
  }
  return {
    id: "queue-growth",
    text: `queue grew ${String(growth.minDepth)} → ${String(growth.maxDepth)} between ${String(growth.fromMs)} ms and ${String(growth.toMs)} ms, from the trace's queue_depth`,
    projection: false,
    source: "reported",
  };
}

/** What the capacity response's own re-simulation says would help. */
function projectionEvidence(capacity: CapacityReport | null, stationId: string): PressureEvidence {
  if (capacity === null) {
    return {
      id: "projection",
      text: "no capacity response yet: press the sweep in Levers, or P, and the engine will project what would help",
      projection: false,
      source: "not_modelled",
    };
  }
  if (capacity.guidance.status !== "derived") {
    return {
      id: "projection",
      text: `the capacity response derives no change: ${capacity.guidance.reason}`,
      projection: false,
      source: "not_modelled",
    };
  }
  const candidate =
    capacity.guidance.candidates.find((entry) => entry.projection !== null) ?? capacity.guidance.candidates[0];
  if (candidate === undefined) {
    return {
      id: "projection",
      text: "the capacity response derived no candidate change for this constraint",
      projection: false,
      source: "not_modelled",
    };
  }
  const change =
    candidate.change === "add_servers"
      ? `adding ${String((candidate.to_servers ?? 0) - (candidate.from_servers ?? 0))} server${(candidate.to_servers ?? 0) - (candidate.from_servers ?? 0) === 1 ? "" : "s"} to ${stationId}`
      : candidate.change === "reduce_service_ms"
        ? `cutting ${stationId}'s service time from ${String(candidate.from_service_ms ?? 0)} ms to ${String(candidate.to_service_ms ?? 0)} ms`
        : candidate.change.replace(/_/g, " ");
  const projected =
    candidate.projection === null
      ? `predicted ${formatPermille(candidate.predicted_utilisation_permille)}`
      : `would drain it to ${formatPermille(candidate.projection.observed_utilisation_permille)}`;
  const expressible = candidate.expressible_in_contract
    ? ""
    : "; contract v0 has no field for it on this kind, so the run's service time is the lever";
  return {
    id: "projection",
    text: `${change} ${projected} — projection, not a promise${expressible}`,
    projection: true,
    source: "projection",
  };
}

/** What the capacity response shows would not help, and why. */
function doesNotHelpEvidence(capacity: CapacityReport | null, thresholdPermille: number | null): PressureEvidence {
  if (capacity === null) {
    return {
      id: "does-not-help",
      text: "what would not help is not modelled until a capacity sweep answers, because it names a station below the sweep's threshold",
      projection: false,
      source: "not_modelled",
    };
  }
  if (thresholdPermille === null) {
    return {
      id: "does-not-help",
      text: "the sweep reached no threshold, so the response names no station that would not help",
      projection: false,
      source: "not_modelled",
    };
  }
  const pick = doesNotHelp(capacity);
  if (pick === null) {
    return {
      id: "does-not-help",
      text: `every station the sweep reported is at or above the ${String(thresholdPermille)} ‰ threshold, so the response names none that would not help`,
      projection: false,
      source: "not_modelled",
    };
  }
  const lever = pick.scalable
    ? `adding a ${pick.change === "concurrency" ? "concurrency slot" : "replica"} to ${pick.stationId}`
    : `changing ${pick.stationId}`;
  const because = pick.scalable
    ? `${pick.stationId} is at ${formatPermille(pick.permille)} at the binding load, below the ${String(thresholdPermille)} ‰ threshold`
    : `${pick.stationId} is at ${formatPermille(pick.permille)}, below the ${String(thresholdPermille)} ‰ threshold, and its kind declares no capacity field`;
  return {
    id: "does-not-help",
    text: `${lever} does not help — ${because}, so the constraint is not there — projection`,
    projection: true,
    source: "projection",
  };
}

/** Pressure at the playhead, kept separate from run averages and capacity trials. */

import type { CapacityReport, LoadRate } from "./capacityTypes";
import { engineBottleneck, type FrameIndex } from "./frame";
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
   * Missing observations and absent trials are unavailable, rather than reported zeroes.
   */
  readonly source: "reported" | "projection" | "unavailable";
}

/** The binding constraint, named, with the evidence under it. */
export interface PressureConstraint {
  readonly stationId: string;
  /** Whether the name came from the capacity response or, with none, from the run's own aggregates. */
  readonly source: "capacity" | "run";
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
  /** Last preceding minimum before the retained peak. */
  readonly fromMs: number;
  /** Millisecond the maximum was reached. */
  readonly toMs: number;
  /** Queue depth at the playhead, from the same records. */
  readonly busyServersAtPosition: number;
  readonly atPositionMs: number;
  readonly depthAtPosition: number;
}

type QueuePrefix = { minimum:Float64Array; maximum:Float64Array; from:Float64Array; to:Float64Array };
const queuePrefixes = new WeakMap<FrameIndex, Map<number,QueuePrefix>>();

/** Index once per report/station, then seek without scanning the trace on animation frames. */
export function queueGrowthAt(index: FrameIndex, stationId: string, position: number): QueueGrowth | null {
  const stationIndex = index.stationIndexById.get(stationId);
  if (stationIndex === undefined) return null;
  const records=index.stationRecords[stationIndex] ?? [];
  const atPosition=Math.max(0,Math.min(index.report.covered_ms,Number.isFinite(position) ? position : 0));
  let low=0, high=records.length;
  while (low < high) { const mid=(low+high)>>>1; if (records[mid]!.timeMs <= atPosition) low=mid+1; else high=mid; }
  const at=low-1;
  if (at < 0) return index.truncated ? null : { stationId,minDepth:0,maxDepth:0,fromMs:0,toMs:0,atPositionMs:atPosition,depthAtPosition:0,busyServersAtPosition:0 };
  let cached=queuePrefixes.get(index);
  if (!cached) { cached=new Map();queuePrefixes.set(index,cached); }
  let prefix=cached.get(stationIndex);
  if (!prefix) {
    prefix={ minimum:new Float64Array(records.length),maximum:new Float64Array(records.length),from:new Float64Array(records.length),to:new Float64Array(records.length) };
    let minimum=index.truncated ? Number.POSITIVE_INFINITY : 0, maximum=index.truncated ? -1 : 0;
    let minimumAt=0, beforePeak=0, peakFrom=0, peakAt=0;
    for (let i=0; i<records.length; i+=1) {
      const record=records[i]!;
      if (record.queueDepth <= minimum) { minimum=record.queueDepth;minimumAt=record.timeMs; }
      if (record.queueDepth > maximum) { maximum=record.queueDepth;beforePeak=minimum;peakFrom=minimumAt;peakAt=record.timeMs; }
      prefix.minimum[i]=beforePeak;prefix.maximum[i]=maximum;prefix.from[i]=peakFrom;prefix.to[i]=peakAt;
    }
    cached.set(stationIndex,prefix);
  }
  return { stationId,minDepth:prefix.minimum[at]!,maxDepth:prefix.maximum[at]!,fromMs:prefix.from[at]!,toMs:prefix.to[at]!,atPositionMs:atPosition,depthAtPosition:records[at]!.queueDepth,busyServersAtPosition:records[at]!.busyServers };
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

/** A below-threshold station is an observed comparison, not a tested scaling verdict. */
export function lowerPriorityScaleTarget(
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

/** Keep instantaneous state, aggregate utilisation and scaling trials explicitly separate. */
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
  const growth = index === null ? null : queueGrowthAt(index, stationId, position);
  const servers = report?.model.stations.find(station => station.id === stationId)?.servers;
  const queueClause = growth === null
    ? `state unavailable at ${Math.round(position)} ms`
    : `${growth.depthAtPosition} queued, ${growth.busyServersAtPosition}/${servers ?? "?"} workers busy at ${Math.round(growth.atPositionMs)} ms`;
  const capacityClause = source === "capacity" && binding !== null
    ? `sweep utilisation ${formatPermille(observedPermille)} at ${formatLoad(binding.load)} (threshold ${binding.thresholdPermille} ‰)`
    : `whole-run utilisation ${formatPermille(observedPermille)}; no capacity sweep has answered`;
  const headline = `${stationId}: ${queueClause}. ${capacityClause}.`;

  return {
    stationId,
    source,
    headline,
    evidence: [
      queueEvidence(growth),
      projectionEvidence(capacity, stationId),
      otherCapacityEvidence(capacity, thresholdPermille),
    ],
    thresholdPermille,
    observedPermille,
  };
}

/** The trace's own queue history at the binding station. */
function queueEvidence(growth: QueueGrowth | null): PressureEvidence {
  if (growth === null) {
    return { id:"queue-growth",text:"No station state is retained at this playhead position; queue pressure is unavailable.",projection:false,source:"unavailable" };
  }
  const history = growth.maxDepth > growth.minDepth
    ? `queue rose ${growth.minDepth} → ${growth.maxDepth} between ${growth.fromMs} ms and ${growth.toMs} ms`
    : `retained queue peak ${growth.maxDepth} at ${growth.toMs} ms`;
  return { id:"queue-growth",text:`${history}; ${growth.depthAtPosition} queued at ${growth.atPositionMs} ms.`,projection:false,source:"reported" };
}

/** What the capacity response's own re-simulation says would help. */
function projectionEvidence(capacity: CapacityReport | null, stationId: string): PressureEvidence {
  if (capacity === null) {
    return {
      id: "projection",
      text: "Run a capacity sweep for a scaling trial; no result is available yet.",
      projection: false,
      source: "unavailable",
    };
  }
  if (capacity.guidance.status !== "derived") {
    return {
      id: "projection",
      text: `the capacity response derives no change: ${capacity.guidance.reason}`,
      projection: false,
      source: "unavailable",
    };
  }
  const recommended = capacity.guidance.recommended;
  const candidate = (recommended === null ? undefined : capacity.guidance.candidates[recommended]) ?? capacity.guidance.candidates.find(entry => entry.projection !== null) ?? capacity.guidance.candidates[0];
  if (candidate === undefined) {
    return {
      id: "projection",
      text: "the capacity response derived no candidate change for this constraint",
      projection: false,
      source: "unavailable",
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
      : `trial utilisation ${formatPermille(candidate.projection.observed_utilisation_permille)}, ${candidate.projection.observed_completed} completed, ${candidate.projection.observed_rejected} rejected; engine verdict: ${candidate.projection.verdict}`;
  const expressible = candidate.expressible_in_contract
    ? ""
    : "; this capacity change has no editable graph field for this component";
  return {
    id: "projection",
    text: `${change} ${projected} — projection, not a promise${expressible}`,
    projection: true,
    source: "projection",
  };
}

/** Observed below-threshold utilisation does not establish a scaling counterfactual. */
function otherCapacityEvidence(capacity: CapacityReport | null, thresholdPermille: number | null): PressureEvidence {
  if (capacity === null) {
    return {
      id: "does-not-help",
      text: "No capacity comparison is available until a sweep answers.",
      projection: false,
      source: "unavailable",
    };
  }
  if (thresholdPermille === null) {
    return {
      id: "does-not-help",
      text: "The sweep reached no threshold; it does not establish a capacity constraint.",
      projection: false,
      source: "unavailable",
    };
  }
  const pick = lowerPriorityScaleTarget(capacity);
  if (pick === null) {
    return {
      id: "does-not-help",
      text: `The sweep identifies no known station below the ${String(thresholdPermille)} ‰ threshold for comparison.`,
      projection: false,
      source: "unavailable",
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
    text: `${lever} is a lower-priority capacity trial: ${because}. Its effect has not been re-simulated, so improvement is unknown.`,
    projection: false,
    source: "reported",
  };
}

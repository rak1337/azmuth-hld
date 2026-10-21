/**
 * A component's interior: what the run reports is happening inside it, and what the run does not report.
 *
 * Two rules govern every pixel here.
 *
 * 1. **Every figure is a field of the response.** The live counts come from the frame the trace derives,
 *    the totals from the station's own aggregates, the sparkline from the station's reported buckets, and
 *    the latency from its reported distribution. Nothing is computed here that the engine did not report,
 *    and a quantity the engine reports as unavailable renders as unavailable rather than as zero.
 * 2. **A quantity the model does not report says so.** The interior prints the literal words "not
 *    modelled" beside the engine's own reason, rather than a gauge with a plausible-looking needle.
 *
 * The drawing is bounded: a fixed number of elements per card, and a sparkline downsampled to at most
 * `SPARK_SAMPLES` points, so a document that declares ten thousand buckets cannot turn a card into ten
 * thousand DOM nodes. The traffic overlay is where per-event drawing happens, and it is one canvas.
 */

import type { StationMetrics, StationSeries } from "./types";
import type { FrameStation } from "./frame";
import { formatPermille } from "./runInputs";
import {
  interiorOf,
  INTERIOR_LABELS,
  INTERIOR_QUANTITIES,
  type InteriorKind,
} from "../graph/interiors";
import type { NodeKind } from "@azmuth-hld/contracts";

/** Most points one card's sparkline may draw, whatever the response's bucket count. */
export const SPARK_SAMPLES = 28;

/** Props for an interior. */
export interface ComponentInteriorProps {
  readonly kind: NodeKind;
  /** The station's live state at the playhead, or `null` before a run. */
  readonly station: FrameStation | null;
  /** The station's aggregates for the whole run. */
  readonly metrics: StationMetrics | null;
  /** The station's reported buckets. */
  readonly series: StationSeries | null;
  /** Playback position, used only to mark the current bucket. */
  readonly positionMs: number;
}

/** A reported figure, or `null` when the response carries none. */
interface Figure {
  readonly key: string;
  readonly label: string;
  readonly value: string;
}

/** The engine's reported quantities for one interior, in the order they are drawn. */
function reportedFigures(interior: InteriorKind, station: FrameStation | null, metrics: StationMetrics | null): Figure[] {
  const busy = station === null || station.lowerBound ? null : station.busyServers;
  const queue = station === null || station.lowerBound ? null : station.queueDepth;
  const servers = metrics?.pass_through || station?.passThrough ? 0 : metrics?.servers ?? station?.servers ?? 0;
  const permille = formatPermille(metrics?.utilisation_permille ?? null);
  const p95 =
    metrics !== null && metrics.latency.status === "available" ? `${String(metrics.latency.p95_ms)} ms p95` : "unavailable";
  const count = (value: number | undefined | null): string => (value == null ? "unavailable" : String(value));

  switch (interior) {
    case "database": {
      return [
        { key: "in_service", label: "In service", value: count(busy) },
        { key: "waiting", label: "Waiting", value: count(queue) },
        { key: "latency", label: "Service latency", value: p95 },
        { key: "utilisation", label: "Utilisation", value: permille },
      ];
    }
    case "cache": {
      return [
        { key: "in_service", label: "In service", value: count(busy) },
        { key: "waiting", label: "Waiting", value: count(queue) },
        { key: "completed", label: "Served", value: count(metrics?.completed) },
        { key: "hits", label: "Logical hits", value: count(metrics?.cache?.hits) },
        { key: "misses", label: "Logical misses", value: count(metrics?.cache?.misses) },
        { key: "evictions", label: "LRU evictions", value: count(metrics?.cache?.evictions) },
        { key: "utilisation", label: "Utilisation", value: permille },
      ];
    }
    case "load_balancer": {
      return [
        { key: "in_flight", label: "In flight", value: count(busy) },
        { key: "waiting", label: "Waiting", value: count(queue) },
        {
          key: "completed",
          label: "Completed",
          value:
            metrics == null ? "unavailable" : `${String(metrics.completed)} of ${String(metrics.arrivals)} arrivals`,
        },
        { key: "rejected", label: "Rejected", value: count(metrics?.rejected) },
      ];
    }
    case "queue": {
      return [
        { key: "backlog", label: "Backlog", value: count(queue) },
        { key: "in_service", label: "Being consumed", value: count(busy) },
        { key: "completed", label: "Completed", value: count(metrics?.completed) },
        { key: "in_system", label: "In system", value: count(metrics?.in_system) },
      ];
    }
    case "compute": {
      return [
        {
          key: "in_service",
          label: "In service",
          // With no run there is no reported busy count, and a count of servers alone would read as a
          // measurement. The response reports both or neither.
          value: busy === null ? "unavailable" : `${String(busy)} of ${String(servers)} servers`,
        },
        { key: "waiting", label: "Waiting", value: count(queue) },
        { key: "in_system", label: "In system", value: count(metrics?.in_system) },
        { key: "utilisation", label: "Utilisation", value: permille },
      ];
    }
    case "model": {
      return [
        { key: "in_service", label: "Serving", value: count(busy) },
        { key: "waiting", label: "Waiting", value: count(queue) },
        { key: "latency", label: "Service latency", value: p95 },
        { key: "completed", label: "Completed", value: count(metrics?.completed) },
      ];
    }
    case "storage": {
      return [
        { key: "arrivals", label: "Arrivals", value: count(metrics?.arrivals) },
        { key: "in_service", label: "In service", value: count(busy) },
        { key: "latency", label: "Service latency", value: p95 },
        { key: "completed", label: "Completed", value: count(metrics?.completed) },
      ];
    }
    case "boundary": {
      return [
        { key: "arrivals", label: "Arrivals", value: count(metrics?.arrivals) },
        { key: "completed", label: "Completed", value: count(metrics?.completed) },
        {
          key: "pass_through",
          label: "Model",
          value: metrics == null ? "unavailable" : metrics.pass_through ? "pass-through" : "queueing",
        },
        { key: "in_system", label: "In system", value: count(metrics?.in_system) },
      ];
    }
  }
}

/** One point of the sparkline, plus what it is. */
interface Spark {
  readonly values: readonly number[];
  readonly label: string;
  readonly ceiling: number;
}

/**
 * The station's reported series, downsampled, and named for what it is.
 *
 * Utilisation is preferred where the model reports it (a pass-through station reports none), and the
 * queue depth is drawn instead for those stations. Both come straight from the response's buckets.
 */
export function sparkOf(series: StationSeries | null): Spark | null {
  if (series === null || series.buckets.length === 0) {
    return null;
  }
  const utilisations = series.buckets.map((bucket) => bucket.utilisation_permille).filter((value): value is number => value !== null);
  const fromUtilisation = utilisations.length > 0;
  const values = fromUtilisation
    ? series.buckets.map((bucket) => bucket.utilisation_permille ?? 0)
    : series.buckets.map((bucket) => bucket.max_queue_depth);
  const step = Math.max(1, Math.ceil(values.length / SPARK_SAMPLES));
  const sampled: number[] = [];
  for (let index = 0; index < values.length; index += step) {
    // The largest value in each window, so downsampling hides no peak.
    sampled.push(Math.max(...values.slice(index, index + step)));
  }
  return {
    values: sampled,
    label: fromUtilisation ? "utilisation per reported bucket" : "peak queue depth per reported bucket",
    ceiling: fromUtilisation ? 1000 : Math.max(1, ...sampled),
  };
}

/** The index of the reported bucket the playhead is inside, mapped onto the sampled series. */
export function sparkCursor(series: StationSeries | null, sampled: number, positionMs: number): number | null {
  if (series === null || series.buckets.length === 0 || sampled === 0) {
    return null;
  }
  const bucket = series.buckets.find((candidate) => positionMs >= candidate.start_ms && positionMs < candidate.end_ms);
  const index = bucket?.index ?? series.buckets.length - 1;
  const step = Math.max(1, Math.ceil(series.buckets.length / SPARK_SAMPLES));
  return Math.min(sampled - 1, Math.floor(index / step));
}

/** The sparkline's fixed drawing box, stretched to the card by the CSS. */
const SPARK_WIDTH = 100;
const SPARK_HEIGHT = 20;

/** One component's interior. */
export function ComponentInterior({ kind, station, metrics, series, positionMs }: ComponentInteriorProps) {
  const interior = interiorOf(kind);
  const figures = reportedFigures(interior, station, metrics);
  const missing = INTERIOR_QUANTITIES[interior].filter((quantity) => quantity.source === "not_modelled");
  const spark = sparkOf(series);
  const cursor = spark === null ? null : sparkCursor(series, spark.values.length, positionMs);
  const servers = metrics?.pass_through || station?.passThrough ? 0 : metrics?.servers ?? station?.servers ?? 0;
  const busy = station?.lowerBound ? 0 : station?.busyServers ?? 0;
  const queued = station?.lowerBound ? 0 : station?.queueDepth ?? 0;
  const capacity = Math.max(1, servers);
  const busyShare = Math.min(1, busy / capacity);
  const queuedShare = Math.min(1 - busyShare, queued / capacity);
  const lowerBound = station?.lowerBound ?? false;

  const points =
    spark === null
      ? ""
      : spark.values
          .map((value, index) => {
            const x = spark.values.length === 1 ? SPARK_WIDTH : (index / (spark.values.length - 1)) * SPARK_WIDTH;
            const y = SPARK_HEIGHT - Math.min(1, value / spark.ceiling) * SPARK_HEIGHT;
            return `${x.toFixed(1)},${y.toFixed(1)}`;
          })
          .join(" ");

  return (
    <div className="interior" data-testid="interior" data-interior={interior}>
      <div className="interior__head">
        <span className="interior__family" data-testid="interior-family">
          {INTERIOR_LABELS[interior]}
        </span>
        <span className="interior__live ui-tabular" data-testid="interior-live">
          {servers === 0
            ? "no servers"
            : lowerBound ? "State unknown" : `${String(busy)}/${String(servers)} busy`}
        </span>
      </div>

      {/* The occupancy bar: reported busy servers against the declared server count, and the queue. */}
      <div
        className="interior__bar"
        role="img"
        aria-label={
          servers === 0
            ? "This station is modelled as a pass-through, with no servers to occupy"
            : lowerBound ? "Worker occupancy and waiting depth are unavailable at this time" : `${String(busy)} of ${String(servers)} servers busy with ${String(queued)} waiting`
        }
      >
        <span className="interior__bar-busy" style={{ inlineSize: `${String(busyShare * 100)}%` }} />
        <span className="interior__bar-queue" style={{ inlineSize: `${String(queuedShare * 100)}%` }} />
      </div>

      {spark === null ? (
        <p className="interior__spark-empty" data-testid="interior-spark-empty">
          No reported buckets for this station.
        </p>
      ) : (
        <svg
          className="interior__spark"
          data-testid="interior-spark"
          viewBox={`0 0 ${String(SPARK_WIDTH)} ${String(SPARK_HEIGHT)}`}
          preserveAspectRatio="none"
          role="img"
          aria-label={`${spark.label}, from the run's own buckets`}
        >
          <polyline className="interior__spark-line" points={points} />
          {cursor === null ? null : (
            <line
              className="interior__spark-cursor"
              x1={((cursor / Math.max(1, spark.values.length - 1)) * SPARK_WIDTH).toFixed(1)}
              x2={((cursor / Math.max(1, spark.values.length - 1)) * SPARK_WIDTH).toFixed(1)}
              y1={0}
              y2={SPARK_HEIGHT}
            />
          )}
        </svg>
      )}

      <dl className="interior__figures">
        {figures.map((figure) => (
          <div className="interior__figure" key={figure.key}>
            <dt>{figure.label}</dt>
            <dd className="ui-tabular" data-testid={`interior-figure-${figure.key}`}>
              {figure.value}
            </dd>
          </div>
        ))}
      </dl>

      {missing.length === 0 ? null : (
        <p className="interior__missing" data-testid="interior-not-modelled">
          <span className="interior__missing-tag">not modelled:</span>
          {missing.map((quantity) => (
            <span
              className="interior__missing-label"
              key={quantity.key}
              data-testid={`interior-not-modelled-${quantity.key}`}
              // The engine's own reason, on the quantity it cannot fill.
              title={quantity.because ?? ""}
            >
              {quantity.label}
            </span>
          ))}
        </p>
      )}
    </div>
  );
}

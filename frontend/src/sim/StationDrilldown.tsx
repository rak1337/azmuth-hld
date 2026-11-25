import { WriteBackTrial } from './comparisons/WriteBackTrial';
/**
 * What is happening inside one component.
 *
 * The panel shows the station's slice of the timeline as the engine's own declared buckets, its aggregate
 * counts, its latency distribution and the requests the trace reports inside it at the playback position.
 * Nothing here is computed on the client beyond selecting from the run: the buckets are the response's
 * buckets, the counts are the response's counts, the latency figures are the response's figures, and the
 * request list is the frame's own trace-derived state.
 *
 * Where a figure is a frame-derived instant rather than a total it is labelled as one, and where the
 * trace is a retained suffix every instant is labelled a lower bound. A pass-through station reports no
 * capacity, so its utilisation reads "not applicable" rather than zero.
 */

import { useState } from "react";

import { Badge, Icon } from "@azmuth-hld/ui";

import {
  journeyOf,
  stationMetrics,
  stationSeries,
  type FrameIndex,
  type FrameParticle,
  type FrameStation,
  type RequestJourney,
  type SimulationFrame,
} from "./frame";
import { CacheCapacityTrial } from "./comparisons/CacheCapacityTrial";
import { queueExplanation } from "./queueExplanation";
import { useSimulation, useSimulationFrame } from "./SimulationProvider";
import { formatMs, formatPermille } from "./runInputs";
import type { LatencyStats, SimulationReport } from "./types";

/** One labelled figure. */
function Figure({ label, value, testId }: { readonly label: string; readonly value: string; readonly testId?: string }) {
  return (
    <div className="drill__figure">
      <dt>{label}</dt>
      <dd className="ui-tabular" data-testid={testId}>
        {value}
      </dd>
    </div>
  );
}

/** A latency distribution, at the precision the response carries. */
function LatencyFacts({ label, stats }: { readonly label: string; readonly stats: LatencyStats }) {
  if (stats.status === "unavailable") {
    return (
      <p className="drill__unavailable">
        {`${label}: no request completed inside the window, so the engine reports no samples rather than zero.`}
      </p>
    );
  }
  return (
    <dl className="drill__facts" data-testid="drill-latency">
      <Figure label="samples" value={String(stats.count)} />
      <Figure label="min" value={formatMs(stats.min_ms)} />
      <Figure label="median" value={formatMs(stats.median_ms)} />
      <Figure label="p95" value={formatMs(stats.p95_ms)} />
      <Figure label="max" value={formatMs(stats.max_ms)} />
    </dl>
  );
}

/** The station's declared buckets: occupancy and queue depth over time, drawn as buckets. */
function BucketChart({ report, stationId }: { readonly report: SimulationReport; readonly stationId: string }) {
  const series = stationSeries(report, stationId);
  if (series === null || series.buckets.length === 0) {
    return <p className="drill__unavailable">The engine reported no bucket series for this station.</p>;
  }
  const maxQueue = series.buckets.reduce((most, bucket) => Math.max(most, bucket.max_queue_depth), 0);
  const width = 300;
  const height = 78;
  const slot = width / series.buckets.length;

  return (
    <div className="drill__chart" data-testid="drill-buckets">
      <svg viewBox={`0 0 ${String(width)} ${String(height)}`} role="img" aria-label="Occupancy and queue depth per bucket">
        {series.buckets.map((bucket) => {
          const x = bucket.index * slot;
          const occupancy =
            bucket.capacity_ms === 0 ? 0 : bucket.busy_ms / bucket.capacity_ms;
          const barHeight = Math.max(0, Math.min(1, occupancy)) * (height - 30);
          const queueHeight = maxQueue === 0 ? 0 : (bucket.max_queue_depth / maxQueue) * 22;
          return (
            <g key={bucket.index}>
              <rect
                x={x + 1}
                y={height - 24 - barHeight}
                width={Math.max(1, slot - 2)}
                height={barHeight}
                className="drill__bar"
                data-testid={`drill-occupancy-${String(bucket.index)}`}
              >
                <title>{`${String(bucket.start_ms)}–${String(bucket.end_ms)} ms: ${String(bucket.busy_ms)} ms busy of ${String(bucket.capacity_ms)} ms capacity (${formatPermille(bucket.utilisation_permille)})`}</title>
              </rect>
              <rect
                x={x + 1}
                y={height - 22 - queueHeight}
                width={Math.max(1, slot - 2)}
                height={queueHeight}
                className="drill__bar drill__bar--queue"
                data-testid={`drill-queue-${String(bucket.index)}`}
              >
                <title>{`${String(bucket.start_ms)}–${String(bucket.end_ms)} ms: mean queue ${String(bucket.mean_queue_depth)}, maximum ${String(bucket.max_queue_depth)}, ${String(bucket.arrivals)} arrivals, ${String(bucket.completions)} completions, ${String(bucket.rejections)} rejections`}</title>
              </rect>
            </g>
          );
        })}
      </svg>
      <div className="drill__legend">
        <span>
          <span className="drill__swatch drill__swatch--occupancy" aria-hidden="true" /> occupancy per bucket
        </span>
        <span>
          <span className="drill__swatch drill__swatch--queue" aria-hidden="true" /> maximum queue depth
        </span>
        <span className="ui-tabular">
          {`${String(series.buckets.length)} buckets of ${String(report.bucket_width_ms)} ms`}
        </span>
      </div>
      <table className="drill__table" data-testid="drill-bucket-table">
        <caption className="ui-visually-hidden">Buckets: queue depth, occupancy and counts</caption>
        <thead>
          <tr>
            <th scope="col">Bucket</th>
            <th scope="col">mean q</th>
            <th scope="col">max q</th>
            <th scope="col">busy</th>
            <th scope="col">arr</th>
            <th scope="col">done</th>
            <th scope="col">rej</th>
          </tr>
        </thead>
        <tbody>
          {series.buckets.map((bucket) => (
            <tr key={bucket.index} data-testid={`drill-bucket-row-${String(bucket.index)}`}>
              <th scope="row" className="ui-tabular">{`${String(bucket.start_ms)}–${String(bucket.end_ms)}`}</th>
              <td className="ui-tabular">{bucket.mean_queue_depth}</td>
              <td className="ui-tabular">{bucket.max_queue_depth}</td>
              <td className="ui-tabular">{formatPermille(bucket.utilisation_permille)}</td>
              <td className="ui-tabular">{bucket.arrivals}</td>
              <td className="ui-tabular">{bucket.completions}</td>
              <td className="ui-tabular">{bucket.rejections}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/** The requests the trace reports inside this station at the playback position. */
function InsideList({
  frame,
  station,
  onFollow,
}: {
  readonly frame: SimulationFrame;
  readonly station: FrameStation;
  readonly onFollow: (request: number) => void;
}) {
  // The frame includes both a station marker and an edge marker during routing.
  // Show the edge position once, so a request occupies one row in the drilldown.
  const byRequest = new Map<number, FrameParticle>();
  for (const particle of frame.particles) {
    if (particle.stationId !== station.id && particle.toStationId !== station.id) continue;
    if (!byRequest.has(particle.request) || particle.onEdge) byRequest.set(particle.request, particle);
  }
  const inside = [...byRequest.values()];
  if (inside.length === 0) {
    return (
      <p className="drill__unavailable" data-testid="drill-inside-empty">
        {frame.truncated ? `No requests are visible in the retained trace for ${station.id} at ${String(frame.position)} ms; missing requests may still be present.` : `Nothing is inside ${station.id} at ${String(frame.position)} ms.`}
      </p>
    );
  }
  return (
    <table className="drill__table drill__table--requests" data-testid="drill-inside">
      <caption className="ui-visually-hidden">Requests inside this station at the playback position</caption>
      <thead>
        <tr>
          <th scope="col">request</th>
          <th scope="col">stage</th>
          <th scope="col">where</th>
          <th scope="col">elapsed</th>
        </tr>
      </thead>
      <tbody>
        {inside.map((particle) => (
          <tr key={`${String(particle.request)}-${particle.stationId}`}>
            <th scope="row" className="ui-tabular">
              <button
                type="button"
                className="drill__follow"
                data-testid={`drill-follow-${String(particle.request)}`}
                onClick={() => {
                  onFollow(particle.request);
                }}
              >
                {particle.request}
              </button>
            </th>
            <td>{particle.stage === "redelivery_backoff" ? "retained by broker; redelivery pending" : particle.stage === "awaiting_consumer_ack" ? "processed; awaiting consumer acknowledgement" : particle.stage === "admission_wait" ? "waiting outside queue; sender blocked" : particle.stage === "awaiting_read_quorum" ? "waiting for database replies" : particle.stage === "awaiting_ack" ? "waiting for visible copies" : particle.stage}{particle.queryBranch ? " (parallel query)" : particle.orphanedDelivery ? " (broker record lost)" : particle.expiredDelivery ? " (lease expired)" : ""}</td>
            <td>{particle.onEdge ? `→ ${particle.toStationId ?? ""}` : particle.stationId}</td>
            <td className="ui-tabular">
              {particle.onEdge && particle.untilMs !== null
                ? `${String(Math.round(particle.elapsedMs))} / ${String(particle.dwellMs)} ms on the hop`
                : `${String(Math.round(particle.elapsedMs))} ms since ${particle.stage === "serving" ? "its service started" : "its last event"}`}
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

/**
 * One request's path end to end.
 *
 * The trace identifies a visit, not a journey, so the path is the chain of hops the trace reported and
 * every elapsed figure is the difference between two of its own timestamps. The sum of the visits is
 * printed beside the end-to-end latency the trace reported, because that is the claim a reader has to be
 * able to check rather than believe.
 */
function RequestPath({ index, request }: { readonly index: FrameIndex; readonly request: number }) {
  const journey: RequestJourney | null = journeyOf(index, request);
  if (journey === null) {
    return (
      <p className="drill__unavailable" data-testid="drill-path-empty">
        {`The trace reports nothing for request ${String(request)}.`}
      </p>
    );
  }
  return (
    <div className="drill__path" data-testid="drill-path" data-request={String(request)}>
      <ol className="drill__path-list">
        {journey.visits.map((visit, position) => (
          <li
            className="drill__path-visit"
            key={`${String(position)}-${visit.stationId}`}
            data-testid={`drill-path-visit-${String(position)}`}
          >
            <span className="drill__path-index ui-tabular">{position + 1}</span>
            <span className="drill__path-station">{visit.stationId}</span>
            <span className="drill__path-figure ui-tabular">
              {`arrived ${formatMs(visit.arrivalMs)} · waited ${visit.waitedMs === null ? "unavailable" : formatMs(visit.waitedMs)} · served ${visit.servedMs === null ? "unavailable" : formatMs(visit.servedMs)} · here ${formatMs(visit.dwellMs)}`}
            </span>
          </li>
        ))}
      </ol>
      <p className="drill__path-total ui-tabular" data-testid="drill-path-total">
        {journey.reportedEndToEndMs === null
          ? `${String(journey.visits.length)} hop(s) summing to ${formatMs(journey.totalMs)}; the trace reports no end-to-end latency for this request.`
          : `${String(journey.visits.length)} hop(s) summing to ${formatMs(journey.totalMs)} · reported end to end ${formatMs(journey.reportedEndToEndMs)} · ${journey.matches === true ? "the sum matches the reported latency" : "the sum does not match the reported latency"}`}
      </p>
      {journey.complete ? null : (
        <p className="drill__note" data-testid="drill-path-incomplete">
          {journey.hopLimited ? 'This journey ended at the configured hop limit; remaining processing was not run.' : 'This request had not finished its journey when the run stopped, so its path is as far as the trace follows it.'}
        </p>
      )}
    </div>
  );
}

/** The drill-down for the selected station, or an explanation of why there is not one. */
export function StationDrilldown() {
  const { report, previousReport, settings, setSettings, frameIndex, selectedMetrics, state, selectStation, selectEvent } =
    useSimulation();
  const { frame, selectedStation } = useSimulationFrame();
  /**
   * The request being followed, and the station it was followed from.
   *
   * View state only: following a request changes nothing about the run. The choice is dropped when the
   * reader moves to another station, so a path is never shown beside a station it never touched.
   */
  const [followed, setFollowed] = useState<{ readonly request: number; readonly stationId: string } | null>(null);

  if (selectedStation === null || report === null || frame === null) {
    return (
      <div className="drill" data-testid="drill-empty">
        <p className="drill__unavailable">
          Select a component on the canvas or find it in Commands to see what is happening inside it.
        </p>
      </div>
    );
  }

  const metrics = selectedMetrics ?? stationMetrics(report, selectedStation.id);
  const slice = frame.lastEvent?.stationId === selectedStation.id ? frame.lastEvent : null;

  return (
    <div className="drill" data-testid="drill-panel" data-station={selectedStation.id}>
      <header className="drill__head">
        <div>
          <h3 className="drill__title">{selectedStation.id}</h3>
          <p className="drill__subtitle ui-tabular">
            {`station ${String(selectedStation.index)} · ${String(selectedStation.servers)} server${selectedStation.servers === 1 ? "" : "s"} · at ${String(Math.round(frame.position))} ms`}
          </p>
        </div>
        <button type="button" className="ui-icon-button" aria-label="Close component detail" onClick={() => { selectStation(null); }}>
          <Icon name="close" size={14} />
        </button>
      </header>

      <div className="drill__live">
        <Badge
          tone={
            selectedStation.band === "saturated"
              ? "error"
              : selectedStation.band === "hot"
                ? "warn"
                : selectedStation.band === "busy"
                  ? "accent"
                  : "ok"
          }
          dot
        >
          {`utilisation ${formatPermille(metrics?.utilisation_permille ?? null)}`}
        </Badge>
        <span className="ui-tabular" data-testid="drill-live-queue">
          {selectedStation.lowerBound ? "Queue unknown" : `queue ${String(selectedStation.queueDepth)}`}
        </span>
        <span className="ui-tabular" data-testid="drill-live-busy">
          {selectedStation.passThrough ? "Pass-through" : selectedStation.lowerBound ? "Worker occupancy unknown" : `${String(selectedStation.busyServers)}/${String(selectedStation.servers)} busy`}
        </span>
        <span className="ui-tabular" data-testid="drill-live-state-at">
          {`reported at ${String(selectedStation.stateAtMs)} ms (event ${String(selectedStation.stateSequence)})`}
        </span>
      </div>

      {selectedStation.lowerBound ? (
        <p className="drill__lower" data-testid="drill-lower-bound">
          No station observation is retained at this time, so its queue and worker occupancy are unknown.
        </p>
      ) : null}

      <details className="drill__queue"><summary>Queue behaviour</summary>
        {metrics?.admission_waiting != null ? <p>{metrics.admission_waiting} arrived transfers waiting outside the local queue at the observation boundary. These retain sender workers and are separate from the waiting-queue limit.</p> : null}
        {queueExplanation(report, selectedStation).map(fact => <p key={fact}>{fact}</p>)}
        <CacheCapacityTrial report={report} previous={previousReport} stationId={selectedStation.id} settings={settings} onSettings={setSettings} stale={state.stale} />
        <WriteBackTrial report={report} previous={previousReport} stationId={selectedStation.id} settings={settings} onSettings={setSettings} stale={state.stale} />
      </details>

      {metrics === null ? (
        <p className="drill__unavailable">This station appears in the trace but not in the station metrics.</p>
      ) : (
        <>
          <dl className="drill__facts drill__facts--wide" data-testid="drill-totals">
            <Figure label="arrivals" value={String(metrics.arrivals)} testId="drill-arrivals" />
            <Figure label="completed" value={String(metrics.completed)} testId="drill-completed" />
            <Figure label="rejected" value={String(metrics.rejected)} testId="drill-rejected" />
            {report.network.truncated_journeys>0 ? <Figure label="hop limited" value={metrics.hop_limited==null ? 'unavailable' : String(metrics.hop_limited)} /> : null}
            <Figure label="in system" value={metrics.hop_limited==null && report.network.truncated_journeys>0 ? 'unavailable' : String(metrics.in_system)} />
            <Figure label="busy" value={formatMs(metrics.busy_ms)} />
            <Figure label="capacity" value={formatMs(metrics.capacity_ms)} />
            <Figure label="utilisation" value={formatPermille(metrics.utilisation_permille)} />
            <Figure
              label="pass-through"
              value={metrics.pass_through ? "yes: no queue, no server" : "no"}
            />
          </dl>

          <h4 className="drill__section">Latency through this station</h4>
          <LatencyFacts label={`${selectedStation.id} completion latency`} stats={metrics.latency} />
          <p className="drill__note">
            Measured from the moment this station&apos;s server began the request to the moment it finished,
            over every completion it processed. Waiting time before a server became free is not part of it.
          </p>

          <h4 className="drill__section">Occupancy and queue depth over time</h4>
          <BucketChart report={report} stationId={selectedStation.id} />

          <h4 className="drill__section">Requests inside at this position</h4>
          <InsideList
            frame={frame}
            station={selectedStation}
            onFollow={(request) => {
              setFollowed({ request, stationId: selectedStation.id });
            }}
          />

          <h4 className="drill__section">Follow one request end to end</h4>
          {followed === null || followed.stationId !== selectedStation.id ? (
            <p className="drill__note" data-testid="drill-path-hint">
              Pick a request above to see its whole path: every station it visited, how long it waited,
              how long it was served, and the sum against the latency the trace reported.
            </p>
          ) : frameIndex === null ? (
            <p className="drill__unavailable">The trace is not indexed yet.</p>
          ) : (
            <RequestPath index={frameIndex} request={followed.request} />
          )}

          <h4 className="drill__section">Most recent trace event</h4>
          {slice === null ? (
            <p className="drill__unavailable">
              {frame.lastEvent === null
                ? "No retained trace event has happened at or before this position."
                : "The most recent trace event belongs to another station. Open the causal timeline to inspect earlier events."}
            </p>
          ) : (
            <button
              type="button"
              className="drill__slice"
              data-testid="drill-slice"
              onClick={() => {
                selectEvent(slice.sequence);
              }}
            >
              {`event ${String(slice.sequence)} · ${slice.kind} · request ${String(slice.request)} · ${formatMs(slice.timeMs)}`}
              {slice.stationLatencyMs === null ? "" : ` · station latency ${formatMs(slice.stationLatencyMs)}`}
              {slice.endToEndLatencyMs === null ? "" : ` · end to end ${formatMs(slice.endToEndLatencyMs)}`}
            </button>
          )}
        </>
      )}

      <p className="drill__source ui-tabular" data-testid="drill-source">
        {`model ${report.model.model_version} · contract ${report.model.contract_version} · run ${report.model.run.id} · seed ${String(report.model.run.seed)} · ${state.report?.model_version ?? ""}`}
      </p>
    </div>
  );
}

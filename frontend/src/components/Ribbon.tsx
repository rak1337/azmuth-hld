/**
 * The ribbon: one request's life as a row on the screen.
 *
 * It is the centrepiece of the Trace lens and deliberately not a dashboard. Left to right, in the
 * trace's own milliseconds: a hollow segment for each stretch the request spent waiting for someone else,
 * a solid one for each stretch it was being served, and a hatched one where the trace retained no
 * service start. Clicking a segment moves the canvas to that station at that instant, and lists what the
 * request was queued behind, by request id.
 *
 * The row fills as the playhead moves: a segment the trace has already passed is drawn filled, and one
 * it has not reached is an outline. At a follow speed the playhead lands on these very boundaries, so the
 * ribbon filling segment by segment is the same fact as the canvas dwelling at each hop.
 */

import { useState } from "react";

import { Badge, Icon } from "@azmuth-hld/ui";

import { useSimulation, useSimulationFrame } from "../sim/SimulationProvider";
import { formatMs } from "../sim/runInputs";
import { queuedBehind, segmentLabel, type RibbonSegment } from "../sim/ribbon";

/** How each kind of segment is named in text, so colour is never the only cue. */
const KIND_LABEL: Record<RibbonSegment["kind"], string> = {
  wait: "waiting",
  served: "served",
  unreported: "not split by the trace",
};

/** The ribbon row. Renders nothing until a request is followed. */
export function Ribbon() {
  const {
    ribbon,
    frameIndex,
    state,
    following,
    followDwell,
    selectRequest,
    selectStation,
    seek,
  } = useSimulation();
  const { frame, followStop } = useSimulationFrame();
  const [inspected, setInspected] = useState<number | null>(null);

  if (ribbon === null) {
    /*
     * Nothing to draw until a request is followed.
     *
     * This used to be a full-width strip explaining how to follow one, and on a canvas nobody had touched
     * it read as a dead band across the bottom of the drawing rather than as an instruction. What it said
     * now lives in the bar's own "no request followed" state, and the canvas keeps its whole surface until
     * there is a life to draw on it.
     */
    return null;
  }

  const position = frame?.position ?? 0;
  const span = Math.max(1, ribbon.endMs - ribbon.startMs);
  const segment = inspected === null ? null : (ribbon.segments[inspected] ?? null);
  const behind =
    segment === null || frameIndex === null
      ? []
      : queuedBehind(frameIndex, segment.stationId, segment.startMs, segment.request);
  const ahead = behind.filter((entry) => entry.ahead);

  return (
    <div className="ribbon" data-testid="ribbon" data-request={String(ribbon.segments[0]?.request ?? "")}>
      <div className="ribbon__head">
        <span className="ribbon__id ui-tabular" data-testid="ribbon-request">
          {`request #${String(ribbon.segments[0]?.request ?? "?")}`}
        </span>
        <span className="ribbon__facts ui-tabular" data-testid="ribbon-facts">
          {`${String(ribbon.hopCount)} hop${ribbon.hopCount === 1 ? "" : "s"} · ${formatMs(ribbon.totalMs)} of reported time`}
        </span>
        <span className="ribbon__match ui-tabular" data-testid="ribbon-match">
          {ribbon.reportedEndToEndMs === null
            ? "the trace reports no end-to-end latency for this request"
            : ribbon.matches === true
              ? `the segments sum to the reported end to end ${formatMs(ribbon.reportedEndToEndMs)}`
              : `segments sum to ${formatMs(ribbon.totalMs)} against a reported ${formatMs(ribbon.reportedEndToEndMs)}`}
        </span>
        {ribbon.slowestWait === null ? null : (
          <span className="ribbon__slowest" data-testid="ribbon-slowest">
            <Badge tone="warn" dot>{`slowest hop ${ribbon.slowestWait.stationId}`}</Badge>
            <span className="ui-tabular">{`waiting ${formatMs(ribbon.slowestWait.durationMs)}`}</span>
          </span>
        )}
        {following ? (
          <span className="ribbon__following ui-tabular" data-testid="ribbon-following">
            {`following · a hop is held ${formatMs(Math.round(followDwell))} at ${String(state.speed)}×`}
          </span>
        ) : null}
        <button
          type="button"
          className="ribbon__clear"
          data-testid="ribbon-clear"
          onClick={() => {
            selectRequest(null);
          }}
        >
          <Icon name="close" size={13} /> Stop following
        </button>
      </div>

      <div className="ribbon__track" role="list" aria-label="The followed request's life, in reported time">
        {ribbon.segments.map((entry) => {
          const filled = entry.endMs <= position;
          const active = segment?.index === entry.index;
          const held = followStop?.segmentIndex === entry.index;
          return (
            <button
              key={entry.index}
              type="button"
              role="listitem"
              className="ribbon__segment"
              data-testid={`ribbon-segment-${String(entry.index)}`}
              data-kind={entry.kind}
              data-station={entry.stationId}
              data-filled={filled ? "true" : "false"}
              data-active={active ? "true" : undefined}
              data-held={held ? "true" : undefined}
              style={{ width: `${String(Math.max(2, (entry.durationMs / span) * 100))}%` }}
              title={`${segmentLabel(entry)} · click to move the canvas to ${entry.stationId} at ${formatMs(entry.startMs)}`}
              onClick={() => {
                setInspected(active ? null : entry.index);
                selectStation(entry.stationId);
                seek(entry.startMs);
              }}
            >
              <span className="ui-visually-hidden">{segmentLabel(entry)}</span>
              <span className="ribbon__segment-fill" aria-hidden="true" />
            </button>
          );
        })}
      </div>

      <div className="ribbon__legend">
        <span className="ribbon__key" data-kind="wait">
          hollow · waiting
        </span>
        <span className="ribbon__key" data-kind="served">
          solid · served
        </span>
        <span className="ribbon__key" data-kind="unreported">
          hatched · the trace reports no service start
        </span>
        <span className="ribbon__scale ui-tabular">{`${formatMs(ribbon.startMs)} → ${formatMs(ribbon.endMs)} of the run`}</span>
      </div>

      {segment === null ? null : (
        <div className="ribbon__inspect" data-testid="ribbon-inspect">
          <p className="ribbon__inspect-head ui-tabular">
            {`${segment.stationId} · ${KIND_LABEL[segment.kind]} · ${formatMs(segment.startMs)} → ${formatMs(segment.endMs)} (${formatMs(segment.durationMs)})`}
          </p>
          <p className="ribbon__inspect-body" data-testid="ribbon-queued-behind">
            {behind.length === 0
              ? `The trace reports nothing else at ${segment.stationId} at ${formatMs(segment.startMs)}: this request was not queued behind anyone.`
              : `${String(ahead.length)} request${ahead.length === 1 ? "" : "s"} the trace reports at ${segment.stationId} before it: ${ahead
                  .map((entry) => `#${String(entry.request)} (${entry.stage}, ${formatMs(entry.waitedMs)} already)`)
                  .join(", ")}`}
          </p>
        </div>
      )}
    </div>
  );
}

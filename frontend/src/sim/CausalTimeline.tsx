/**
 * The causal timeline.
 *
 * A waterfall of the trace: one lane per station, one tick per event the engine reported, at the
 * millisecond the trace gives it. It is a single drawing surface for the same reason the traffic overlay
 * is — a thousand-event run is a thousand marks — and it is scrubbable without being a second transport:
 * clicking a lane or picking an event dispatches the same seek the scrubber does.
 *
 * It is honest about the two things that could mislead:
 *
 * - **Truncation.** When the trace is a retained suffix, the watermark says so, names how many events the
 *   engine dropped, and marks the covered window as starting at the first retained event.
 * - **Buckets.** The ruler states the bucket width, because the series underneath is a declared reduction
 *   of real events rather than a continuous curve.
 *
 * The lane drawing is decorative for assistive technology; the same information is reachable as real
 * controls, because a lane is a range input with one stop per event.
 */

import { useEffect, useMemo, useRef, useState } from "react";

import { Badge, Icon } from "@azmuth-hld/ui";

import { useSimulation, useSimulationFrame } from "./SimulationProvider";
import { readPalette } from "./TrafficCanvas";
import { formatMs } from "./runInputs";

/** Height of one station lane, in CSS pixels. */
const LANE_HEIGHT = 22;
/** Left gutter for station names. */
const GUTTER = 96;

/** Draws the waterfall into one canvas, sized to its host. */
function useWaterfall(
  canvasRef: React.RefObject<HTMLCanvasElement | null>,
  hostRef: React.RefObject<HTMLDivElement | null>,
) {
  const { frameIndex, state, report } = useSimulation();
  const { frame } = useSimulationFrame();
  const [size, setSize] = useState({ width: 640, height: 200 });
  // The host is drawn only once there is a run, so it is measured when one arrives, not only on mount.
  const drawn = report !== null && frameIndex !== null;

  useEffect(() => {
    const host = hostRef.current;
    if (host === null || typeof ResizeObserver === "undefined") {
      return;
    }
    const observer = new ResizeObserver(() => {
      setSize({ width: host.clientWidth, height: Math.max(120, host.clientHeight) });
    });
    observer.observe(host);
    setSize({ width: host.clientWidth, height: Math.max(120, host.clientHeight) });
    return () => {
      observer.disconnect();
    };
  }, [hostRef, drawn]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (canvas === null || frameIndex === null || report === null || frame === null) {
      return;
    }
    const ratio = window.devicePixelRatio > 0 ? window.devicePixelRatio : 1;
    canvas.width = Math.max(1, Math.round(size.width * ratio));
    canvas.height = Math.max(1, Math.round(size.height * ratio));
    canvas.style.width = `${String(size.width)}px`;
    canvas.style.height = `${String(size.height)}px`;
    const context = canvas.getContext("2d");
    if (context === null) {
      return;
    }
    context.setTransform(ratio, 0, 0, ratio, 0, 0);
    context.clearRect(0, 0, size.width, size.height);

    // Tokens are read through the shared resolver: the token file is the only place a colour is written.
    const current = readPalette(canvas);
    if (current === null) {
      return;
    }
    const text = current.textMuted;
    const faint = current.borderStrong;
    const accent = current.accent;
    const ok = current.ok;
    const warn = current.warn;
    const error = current.error;
    const font = `11px ${current.fontFamily}`;

    const covered = Math.max(1, frameIndex.coveredMs);
    const span = Math.max(1, size.width - GUTTER - 8);
    const x = (timeMs: number) => GUTTER + (timeMs / covered) * span;
    const laneTop = (index: number) => 18 + index * LANE_HEIGHT;

    context.font = font;
    context.textBaseline = "middle";

    // Ruler at the declared bucket width, so the reader can see what a bucket is.
    context.strokeStyle = faint;
    context.fillStyle = text;
    context.textAlign = "center";
    context.lineWidth = 1;
    const width = Math.max(1, report.bucket_width_ms);
    for (let time = 0; time <= covered; time += width) {
      const at = x(time);
      context.beginPath();
      context.moveTo(at, 12);
      context.lineTo(at, size.height - 4);
      context.globalAlpha = 0.25;
      context.stroke();
      context.globalAlpha = 1;
      context.fillText(`${String(time)}`, at, 7);
    }

    // One lane per station, with the events the trace reports in it.
    report.model.stations.forEach((station, index) => {
      const top = laneTop(index);
      context.globalAlpha = 0.5;
      context.fillStyle = text;
      context.textAlign = "left";
      context.fillText(station.id, 4, top + LANE_HEIGHT / 2 - 2);
      context.globalAlpha = 0.18;
      context.fillRect(GUTTER, top, span, LANE_HEIGHT - 8);
      context.globalAlpha = 1;
    });

    for (const item of frameIndex.timeline) {
      const top = laneTop(item.stationIndex);
      if (top + LANE_HEIGHT > size.height) {
        continue;
      }
      const colour =
        item.kind === "rejection"
          ? error
          : item.kind === "route"
            ? ok
            : item.kind === "journey_end" || item.kind === "service_end"
              ? accent
              : warn;
      context.fillStyle = colour;
      context.globalAlpha = item.kind === "rejection" ? 1 : 0.75;
      const centre = x(item.timeMs);
      context.fillRect(centre - 0.75, top + 1, 1.5, LANE_HEIGHT - 10);
    }

    // The playhead, at the position every lane reads against.
    context.globalAlpha = 1;
    context.strokeStyle = accent;
    context.lineWidth = 2;
    const playhead = x(frame.position);
    context.beginPath();
    context.moveTo(playhead, 10);
    context.lineTo(playhead, size.height - 2);
    context.stroke();
    context.fillStyle = accent;
    context.textAlign = "center";
    context.fillText(`${String(Math.round(frame.position))} ms`, playhead, size.height - 8);

    // A selection, when the timeline is the thing that moved playback.
    if (state.selectedSequence !== null) {
      const selected = frameIndex.timeline.find((item) => item.sequence === state.selectedSequence);
      if (selected !== undefined) {
        context.strokeStyle = error;
        context.lineWidth = 1.5;
        const at = x(selected.timeMs);
        context.beginPath();
        context.moveTo(at, 10);
        context.lineTo(at, size.height - 2);
        context.stroke();
      }
    }
  }, [canvasRef, frame, frameIndex, report, size, state.selectedSequence]);

  return size;
}

/** The causal timeline panel. */
export function CausalTimeline() {
  const { frameIndex, report, state, selectEvent, seek } = useSimulation();
  const { frame } = useSimulationFrame();
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const hostRef = useRef<HTMLDivElement | null>(null);
  useWaterfall(canvasRef, hostRef);

  const stations = report?.model.stations ?? [];
  const lanesHeight = 18 + stations.length * LANE_HEIGHT + 16;

  const rejections = useMemo(
    () => frameIndex?.timeline.filter((item) => item.kind === "rejection") ?? [],
    [frameIndex],
  );

  if (report === null || frameIndex === null) {
    return (
      <section className="timeline" data-testid="timeline" aria-label="Causal timeline">
        <p className="timeline__empty">The timeline appears once a run has produced a trace.</p>
      </section>
    );
  }

  const onScrubTo = (clientX: number, rect: DOMRect) => {
    const span = Math.max(1, rect.width - GUTTER - 8);
    const fraction = Math.min(1, Math.max(0, (clientX - rect.left - GUTTER) / span));
    seek(fraction * frameIndex.coveredMs);
  };

  return (
    <section className="timeline" data-testid="timeline" aria-label="Causal timeline">
      <header className="timeline__head">
        <h2 className="app__rail-title">Causal timeline</h2>
        <span className="timeline__facts ui-tabular" data-testid="timeline-facts">
          {`${String(frameIndex.timeline.length)} events · ${String(stations.length)} stations · ${String(report.bucket_width_ms)} ms buckets · covered ${String(report.covered_ms)} ms`}
        </span>
        {report.truncation.truncated ? (
          <span data-testid="timeline-truncation">
            <Badge tone="warn" dot>
              {`truncated: ${String(report.truncation.dropped)} of ${String(report.truncation.total)} events dropped before sequence ${String(report.truncation.first_retained_sequence ?? 0)}`}
            </Badge>
          </span>
        ) : (
          <span data-testid="timeline-complete">
            <Badge tone="ok">{`complete trace: all ${String(report.truncation.total)} events retained`}</Badge>
          </span>
        )}
        {rejections.length === 0 ? null : (
          <span data-testid="timeline-rejections">
            <Badge tone="error" dot>
              {`${String(rejections.length)} rejection${rejections.length === 1 ? "" : "s"} reported`}
            </Badge>
          </span>
        )}
      </header>

      <div
        className="timeline__host"
        ref={hostRef}
        style={{ height: `${String(Math.max(140, lanesHeight))}px` }}
        data-testid="timeline-host"
      >
        <canvas
          ref={canvasRef}
          className="timeline__canvas"
          aria-hidden="true"
          onPointerDown={(event) => {
            onScrubTo(event.clientX, event.currentTarget.getBoundingClientRect());
          }}
        />
      </div>

      <div className="timeline__controls">
        <label className="timeline__label" htmlFor="timeline-event">
          Event
        </label>
        <select
          id="timeline-event"
          className="ui-select"
          data-testid="timeline-event-select"
          value={state.selectedSequence === null ? "" : String(state.selectedSequence)}
          onChange={(event) => {
            const value = Number(event.target.value);
            if (Number.isFinite(value)) {
              selectEvent(value);
            }
          }}
        >
          <option value="">Select an event…</option>
          {frameIndex.timeline.map((item) => (
            <option key={item.sequence} value={item.sequence}>
              {`${String(item.sequence)} · ${formatMs(item.timeMs)} · ${item.stationId} · ${item.kind} · request ${String(item.request)}`}
            </option>
          ))}
        </select>
        <button
          type="button"
          className="ui-button ui-button--secondary ui-button--sm"
          data-testid="timeline-nearest"
          onClick={() => {
            if (frame?.nextEvent !== null && frame?.nextEvent !== undefined) {
              selectEvent(frame.nextEvent.sequence);
            }
          }}
          disabled={frame?.nextEvent === null || frame?.nextEvent === undefined}
        >
          <Icon name="chevronRight" size={14} />
          Next event
        </button>
        <span className="timeline__note">
          Selecting an event moves playback to it and highlights the station it belongs to.
        </span>
      </div>
    </section>
  );
}

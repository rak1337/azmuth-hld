/**
 * The front door's stress test, drawn on the back of a napkin: pick a system, push traffic at it, watch what
 * gives first.
 *
 * Every number, every shaded box and the circled limit are what the engine reported for the chosen system at
 * the chosen rate, run in the browser like any other run. The sketch only decides how to draw them; it never
 * invents traffic, and a refused or failed run says so instead of drawing a guess.
 */

import { memo, useEffect, useId, useLayoutEffect, useRef, useState, type CSSProperties } from "react";

import { NODE_HEIGHT, NODE_WIDTH } from "../graph/layout";
import { simulate } from "../sim/client";
import { engineBottleneck } from "../sim/frame";
import { SATURATED_PERMILLE } from "../sim/RunStory";
import { buildRunRequest, defaultRunSettings, type RunSettings } from "../sim/runInputs";
import type { SimulationReport } from "../sim/types";
import { ATLAS_SYSTEMS, type AtlasSystem, type Journey } from "./journeys";
import { useSketch } from "./useSketch";

/** Rates that divide a second exactly, so the number on the slider is the arrival interval the engine runs. */
const RATES = [5, 10, 20, 25, 40, 50, 100, 125, 200, 250, 500, 1000] as const;
const DEFAULT_STOP = 5;
/** Long enough to skip the stops a drag passes through, short enough to feel live. */
const SETTLE_MS = 140;
/** Room around the drawing for the circle and the note that mark the limit, in layout units. */
const PAD = { x: 40, top: 76, bottom: 28 } as const;
const LABEL_SIZE = 30;
const LABEL_INSET = 18;

type Outcome = { readonly kind: "ran"; readonly report: SimulationReport } | { readonly kind: "failed"; readonly message: string };

function runSettings(rate: number): RunSettings {
  return { ...defaultRunSettings(), id: "front-door", arrivalIntervalMs: 1000 / rate };
}

/** One engine run per settled choice; the previous answer stays on screen until the next one lands. */
function useStressRun(system: AtlasSystem, rate: number): { readonly outcome: Outcome | null; readonly pending: boolean } {
  const key = `${system.id}@${String(rate)}`;
  const [answer, setAnswer] = useState<{ readonly key: string; readonly outcome: Outcome } | null>(null);
  useEffect(() => {
    const controller = new AbortController();
    const timer = window.setTimeout(() => {
      // Only the totals and per-part figures are read here, so the run keeps a one-event trace.
      const request = buildRunRequest(system.graph, { ...runSettings(rate), maxTraceEvents: 1 });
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
  }, [key, rate, system]);
  return { outcome: answer?.outcome ?? null, pending: answer?.key !== key };
}

const count = (value: number) => value.toLocaleString("en-US");
/** Rounded down, so a part short of flat out never reads 100%. */
const percent = (permille: number) => Math.floor(permille / 10);

/** "Primary database" reads as "primary database" mid-sentence; "API gateway" keeps its capitals. */
function inSentence(name: string): string {
  return /^[A-Z][a-z]/.test(name) ? name.charAt(0).toLowerCase() + name.slice(1) : name;
}

/** What a box says about itself: nothing when the engine measured nothing there. */
function busyLabel(permille: number | null): string {
  if (permille === null) return "";
  return permille >= 1000 ? "flat out" : `${String(percent(permille))}% busy`;
}

/** A loop drawn freehand around a box, starting and ending slightly apart the way a pen does. */
function circlePath(x: number, y: number): string {
  const cx = x + NODE_WIDTH / 2;
  const cy = y + NODE_HEIGHT / 2;
  const rx = NODE_WIDTH / 2 + 26;
  const ry = NODE_HEIGHT / 2 + 24;
  const p = (fx: number, fy: number) => `${String(Math.round(cx + rx * fx))} ${String(Math.round(cy + ry * fy))}`;
  return `M${p(-0.2, -1.02)} C${p(0.6, -1.12)}, ${p(1.08, -0.55)}, ${p(1, 0.1)} S${p(0.3, 1.05)}, ${p(-0.25, 1)} S${p(-1.05, 0.35)}, ${p(-0.98, -0.2)} S${p(-0.35, -1.18)}, ${p(0.25, -1.06)}`;
}

const NOTE_SIZE = 32;

interface Box { readonly x: number; readonly y: number; readonly width: number; readonly height: number }

interface NotePlace { readonly x: number; readonly y: number; readonly anchor: "start" | "end"; readonly box: Box }

function overlapArea(a: Box, b: Box): number {
  const width = Math.min(a.x + a.width, b.x + b.width) - Math.max(a.x, b.x);
  const height = Math.min(a.y + a.height, b.y + b.height) - Math.max(a.y, b.y);
  return width > 0 && height > 0 ? width * height : 0;
}

/**
 * Where the "breaks first!" note goes: above the ring, below it, then beside it, each also slid half a box
 * either way, taking the first spot that clears every other box. A crowded sketch may have no clear spot, and
 * then the note takes the least covered one; its paper-coloured halo keeps it readable over what it crosses.
 * Handwriting is measured as roughly half its size per letter, which errs towards more room for this face.
 */
function placeNote(target: { readonly x: number; readonly y: number }, others: readonly { readonly x: number; readonly y: number }[], text: string, rightHalf: boolean): NotePlace {
  const width = text.length * NOTE_SIZE * 0.48;
  const height = NOTE_SIZE * 1.3;
  const ascent = NOTE_SIZE;
  const midY = target.y + NODE_HEIGHT / 2 + NOTE_SIZE * 0.3;
  const at = (anchor: "start" | "end", x: number, y: number): NotePlace => ({
    x, y, anchor, box: { x: anchor === "start" ? x : x - width, y: y - ascent, width, height },
  });
  const flush = rightHalf ? "end" : "start";
  const flushX = rightHalf ? target.x + NODE_WIDTH : target.x;
  const shifts = [0, -NODE_WIDTH / 2, NODE_WIDTH / 2];
  const above = at(flush, flushX, target.y - 50);
  const candidates = [
    ...shifts.map((shift) => at(flush, flushX + shift, target.y - 50)),
    ...shifts.map((shift) => at(flush, flushX + shift, target.y + NODE_HEIGHT + 74)),
    at("start", target.x + NODE_WIDTH + 44, midY),
    at("end", target.x - 44, midY),
  ];
  const blocked = others.map((point) => ({ x: point.x - 10, y: point.y - 10, width: NODE_WIDTH + 20, height: NODE_HEIGHT + 20 }));
  let best = above;
  let least = Infinity;
  for (const place of candidates) {
    const covered = blocked.reduce((sum, box) => sum + overlapArea(place.box, box), 0);
    if (covered === 0) return place;
    if (covered < least) {
      least = covered;
      best = place;
    }
  }
  return best;
}

/** A wire with a little wobble in it, ending just short of the box so the arrowhead shows. */
function wirePath(line: { readonly x1: number; readonly y1: number; readonly x2: number; readonly y2: number }): string {
  const x1 = line.x1 + 4;
  const x2 = line.x2 - 10;
  const middle = (x1 + x2) / 2;
  return `M${String(x1)} ${String(line.y1)} C${String(middle + 8)} ${String(line.y1 - 7)}, ${String(middle - 8)} ${String(line.y2 + 5)}, ${String(x2)} ${String(line.y2)}`;
}

export interface StressTestProps {
  readonly onOpenRun: (journey: Journey) => void;
  readonly onEditSystem: (system: AtlasSystem) => void;
}

export const StressTest = memo(function StressTest({ onOpenRun, onEditSystem }: StressTestProps) {
  const [system, setSystem] = useState<AtlasSystem>(ATLAS_SYSTEMS[0] as AtlasSystem);
  const [stop, setStop] = useState(DEFAULT_STOP);
  const rate = RATES[stop] ?? RATES[DEFAULT_STOP];
  const sketch = useSketch(system.graph);
  const { outcome, pending } = useStressRun(system, rate);
  const ids = useId().replace(/:/g, "");
  const sliderId = `${ids}-rate`;
  const drawing = useRef<SVGSVGElement>(null);

  const report = outcome?.kind === "ran" ? outcome.report : null;
  const stations = new Map(report?.stations.map((station) => [station.station_id, station.utilisation_permille]) ?? []);
  const labels = new Map(system.graph.nodes.map((node) => [node.id, node.label]));
  const limit = report === null ? null : engineBottleneck(report);
  const limitPermille = limit?.utilisation_permille ?? null;
  const limitName = limit === null ? null : (labels.get(limit.station_id) ?? limit.station_id);
  const rejected = report?.network.rejected ?? 0;
  const breaks = limitName !== null && (rejected > 0 || (limitPermille ?? 0) >= SATURATED_PERMILLE);
  const limitPoint = breaks ? sketch?.points.find((point) => point.id === limit?.station_id) : undefined;

  // Handwriting is wider than the fallback, so a label is fitted once the font is in, and only shrunk if it overflows.
  useLayoutEffect(() => {
    const svg = drawing.current;
    if (svg === null) return;
    let live = true;
    const fit = () => {
      if (!live) return;
      for (const text of svg.querySelectorAll<SVGTextElement>(".napkin-box__label")) {
        // Without text metrics (a test DOM), the drawn size is left as it is.
        if (typeof text.getComputedTextLength !== "function") return;
        text.style.fontSize = "";
        text.removeAttribute("textLength");
        const room = NODE_WIDTH - 2 * LABEL_INSET;
        const width = text.getComputedTextLength();
        if (width <= room) continue;
        const size = Math.max(LABEL_SIZE * 0.62, (LABEL_SIZE * room) / width);
        text.style.fontSize = `${String(size)}px`;
        if (text.getComputedTextLength() > room) {
          text.setAttribute("textLength", String(room));
          text.setAttribute("lengthAdjust", "spacingAndGlyphs");
        }
      }
    };
    fit();
    void (document.fonts as FontFaceSet | undefined)?.ready.then(fit);
    return () => { live = false; };
  }, [sketch]);

  const frame = sketch?.frame;
  const noteText = `breaks first! ${busyLabel(limitPermille)}`.trim();
  const note = limitPoint === undefined || frame === undefined || sketch === undefined
    ? null
    : placeNote(limitPoint, sketch.points.filter((point) => point.id !== limitPoint.id), noteText, limitPoint.x + NODE_WIDTH / 2 - frame.x > frame.width * 0.6);
  const view = frame === undefined ? null : (() => {
    const left = Math.min(frame.x - PAD.x, (note?.box.x ?? Infinity) - 12);
    const top = Math.min(frame.y - PAD.top, (note?.box.y ?? Infinity) - 12);
    const right = Math.max(frame.x + frame.width + PAD.x, (note === null ? -Infinity : note.box.x + note.box.width + 12));
    const bottom = Math.max(frame.y + frame.height + PAD.bottom, (note === null ? -Infinity : note.box.y + note.box.height + 12));
    return { x: left, y: top, width: right - left, height: bottom - top };
  })();

  return (
    <div className="napkin-stress" data-testid="stress-test">
      <div className="napkin-systems" role="group" aria-label="System">
        {ATLAS_SYSTEMS.map((candidate) => (
          <button
            key={candidate.id}
            type="button"
            aria-pressed={candidate.id === system.id}
            data-testid={`atlas-${candidate.id}`}
            onClick={() => { setSystem(candidate); }}
          >
            {candidate.label.replace(/ example$/, "")}
          </button>
        ))}
      </div>

      <h2 id="first-run-title" className="first-run__title napkin__headline" data-testid="stress-headline">
        At {count(rate)} a second,{" "}
        {report === null ? <span className="napkin__thinking">let’s see…</span>
          : breaks ? <>the <u>{inSentence(limitName ?? "")}</u> breaks first.</>
          : <><u>nothing breaks</u>.</>}
      </h2>
      <p className="first-run__body napkin__lede">
        This is the whole system on the back of a napkin. Drag the dot to send more people at it; the shading is how
        busy each box is. Every number comes from the simulation engine, running right here in your browser.
      </p>

      <figure className="napkin-board" data-pending={pending || undefined}>
        {sketch === undefined || view === null ? <div className="napkin-board__blank" /> : (
          <svg
            ref={drawing}
            className="napkin-board__sketch"
            viewBox={`${String(view.x)} ${String(view.y)} ${String(view.width)} ${String(view.height)}`}
            style={{ "--sketch-width": String(view.width) } as CSSProperties}
            role="img"
            aria-label={`${system.label} sketch${report === null ? "" : `, ${[...stations].filter(([, permille]) => permille !== null).length} measured parts`}`}
          >
            <defs>
              <filter id={`${ids}-rough`}><feTurbulence type="fractalNoise" baseFrequency="0.035" numOctaves={2} seed={3} /><feDisplacementMap in="SourceGraphic" scale={3.2} /></filter>
              <filter id={`${ids}-rougher`}><feTurbulence type="fractalNoise" baseFrequency="0.02" numOctaves={2} seed={8} /><feDisplacementMap in="SourceGraphic" scale={5} /></filter>
              <pattern id={`${ids}-hatch`} width="8" height="8" patternUnits="userSpaceOnUse" patternTransform="rotate(-45)">
                <line className="napkin-hatch" x1="0" y1="0" x2="0" y2="8" />
              </pattern>
              <pattern id={`${ids}-hatch-hot`} width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(-45)">
                <line className="napkin-hatch napkin-hatch--hot" x1="0" y1="0" x2="0" y2="6" />
              </pattern>
              <marker id={`${ids}-arrow`} viewBox="0 0 10 10" refX="8" refY="5" markerWidth="9" markerHeight="9" orient="auto-start-reverse">
                <path className="napkin-arrow" d="M1 1 L9 5 L1 9" />
              </marker>
              {sketch.points.map((point) => (
                <clipPath key={point.id} id={`${ids}-clip-${point.id}`}>
                  <rect x={point.x} y={point.y} width={NODE_WIDTH} height={NODE_HEIGHT} rx={6} />
                </clipPath>
              ))}
            </defs>

            <g className="napkin-wires" filter={`url(#${ids}-rough)`}>
              {sketch.lines.map((line) => <path key={line.id} d={wirePath(line)} markerEnd={`url(#${ids}-arrow)`} />)}
            </g>

            {sketch.points.map((point) => {
              const permille = stations.get(point.id) ?? null;
              const hot = permille !== null && permille >= SATURATED_PERMILLE;
              return (
                <g key={point.id} className="napkin-box" data-hot={hot || undefined}>
                  <g filter={`url(#${ids}-rough)`}>
                    <rect className="napkin-box__body" x={point.x} y={point.y} width={NODE_WIDTH} height={NODE_HEIGHT} rx={6} />
                    <rect
                      className="napkin-box__shade"
                      x={point.x}
                      y={point.y}
                      height={NODE_HEIGHT}
                      fill={`url(#${ids}-${hot ? "hatch-hot" : "hatch"})`}
                      clipPath={`url(#${ids}-clip-${point.id})`}
                      style={{ width: `${String((NODE_WIDTH * Math.min(permille ?? 0, 1000)) / 1000)}px` }}
                    />
                    <rect className="napkin-box__echo" x={point.x + 4} y={point.y - 3} width={NODE_WIDTH - 3} height={NODE_HEIGHT + 4} rx={7} />
                  </g>
                  <text className="napkin-box__label" x={point.x + LABEL_INSET} y={point.y + 42}>{labels.get(point.id)}</text>
                  <text className="napkin-box__busy" x={point.x + LABEL_INSET} y={point.y + 70}>{busyLabel(permille)}</text>
                </g>
              );
            })}

            {limitPoint === undefined || note === null ? null : (
              <g key={`${system.id}:${limitPoint.id}`} className="napkin-limit">
                <path className="napkin-limit__ring" d={circlePath(limitPoint.x, limitPoint.y)} pathLength={1} filter={`url(#${ids}-rougher)`} />
                <text
                  className="napkin-limit__note"
                  x={note.x}
                  y={note.y}
                  textAnchor={note.anchor}
                >
                  {noteText}
                </text>
              </g>
            )}
          </svg>
        )}
      </figure>

      <div className="napkin-controls">
        <div className="napkin-slider" style={{ "--at": String(stop / (RATES.length - 1)) } as CSSProperties}>
          <div className="napkin-slider__ends" aria-hidden="true"><span>a trickle</span><span>a stampede</span></div>
          <output htmlFor={sliderId} className="napkin-slider__value ui-tabular">{count(rate)} a second</output>
          <div className="napkin-slider__track">
            <svg viewBox="0 0 1000 46" preserveAspectRatio="none" aria-hidden="true">
              <path d="M4 24 C120 20 220 28 340 23 S600 20 720 25 S900 22 996 23" filter={`url(#${ids}-rough)`} />
            </svg>
            {RATES.map((value, index) => (
              <span key={value} className="napkin-slider__notch" style={{ "--notch": String(index / (RATES.length - 1)) } as CSSProperties} aria-hidden="true" />
            ))}
            <input
              id={sliderId}
              type="range"
              min={0}
              max={RATES.length - 1}
              step={1}
              value={stop}
              aria-label="Traffic"
              aria-valuetext={`${count(rate)} requests a second`}
              onChange={(event) => { setStop(Number(event.currentTarget.value)); }}
              data-testid="stress-rate"
            />
            <span className="napkin-slider__thumb" aria-hidden="true" />
          </div>
        </div>

        <aside className="napkin-sticky" aria-label="What the run found">
          {outcome?.kind === "failed" ? (
            <p className="napkin-sticky__verdict" role="status">The engine couldn’t run this: {outcome.message}</p>
          ) : report === null ? (
            <p className="napkin-sticky__verdict napkin-sticky__verdict--waiting" role="status">Running the numbers…</p>
          ) : (
            <>
              <p className="napkin-sticky__verdict" role="status" data-testid="stress-verdict">
                {rejected > 0 ? <><em>{count(rejected)}</em> of {count(report.network.ingress_arrivals)} requests get turned away.</>
                  : breaks && report.network.in_system > 0 ? <><em>{count(report.network.in_system)}</em> of {count(report.network.ingress_arrivals)} requests never make it out.</>
                  : breaks ? <>The {inSentence(limitName ?? "")} is busy {percent(limitPermille ?? 0)}% of the time. No slack left.</>
                  : limitName !== null && limitPermille !== null ? <>Everything keeps up. Busiest box: the {inSentence(limitName ?? "")}, {percent(limitPermille)}%.</>
                  : <>Everything keeps up.</>}
              </p>
              <p className="napkin-sticky__facts ui-tabular">
                {count(report.network.completed)} finished
                {report.network.end_to_end_latency.status === "available" ? ` · slowest 5% took ${count(report.network.end_to_end_latency.p95_ms)} ms` : ""}
              </p>
            </>
          )}
          <div className="napkin-sticky__actions">
            <button
              type="button"
              className="napkin-sticky__open"
              data-testid="stress-open"
              onClick={() => {
                onOpenRun({
                  id: "front-door",
                  question: `${system.label} at ${count(rate)} requests a second`,
                  detail: "",
                  system,
                  lens: "trace",
                  settings: runSettings(rate),
                });
              }}
            >
              Replay this run →
            </button>
            <button type="button" className="napkin-sticky__edit" onClick={() => { onEditSystem(system); }}>Edit this sketch</button>
          </div>
        </aside>
      </div>
    </div>
  );
});

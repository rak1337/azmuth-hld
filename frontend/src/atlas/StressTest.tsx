/**
 * The front door's stress test, drawn on the back of a napkin: whatever system is written on the pad, push
 * traffic at it and watch what gives first.
 *
 * Every number, every shaded box and the circled limit are what the engine reported for the chosen system at
 * the chosen rate, run in the browser like any other run. The sketch only decides how to draw them; it never
 * invents traffic, and a refused or failed run says so instead of drawing a guess.
 */

import { memo, useEffect, useId, useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";

import { Icon } from "@azmuth-hld/ui";

import { NODE_KIND_ICONS } from "../graph/families";
import { NODE_HEIGHT, NODE_WIDTH } from "../graph/layout";
import { simulate } from "../sim/client";
import { SATURATED_PERMILLE } from "../sim/frame";
import { buildRunRequest, defaultRunSettings, type RunSettings } from "../sim/runInputs";
import type { SimulationReport } from "../sim/types";
import { diagnose, type Diagnosis, type PartReading } from "./diagnosis";
import type { AtlasSystem, Journey } from "./journeys";
import { useSketch } from "./useSketch";

/** Rates that divide a second exactly, so the number on the slider is the arrival interval the engine runs. */
const RATES = [5, 10, 20, 25, 40, 50, 100, 125, 200, 250, 500, 1000] as const;
const DEFAULT_STOP = 5;
/** Long enough to skip the stops a drag passes through, short enough to feel live. */
const SETTLE_MS = 140;
/** Room around the drawing for the circle and the note that mark the limit, in layout units. */
const PAD = { x: 40, top: 76, bottom: 28 } as const;
const LABEL_SIZE = 30;
const LABEL_INSET = 16;
const GLYPH_SIZE = 20;

type Outcome = { readonly kind: "ran"; readonly report: SimulationReport } | { readonly kind: "failed"; readonly message: string };

function runSettings(rate: number): RunSettings {
  return { ...defaultRunSettings(), id: "front-door", arrivalIntervalMs: 1000 / rate };
}

/** One engine run per settled choice; the previous answer stays on screen until the next one lands. */
function useStressRun(system: AtlasSystem, rate: number): { readonly outcome: Outcome | null; readonly pending: boolean } {
  const key = `${system.id}@${String(rate)}`;
  const [answer, setAnswer] = useState<{ readonly key: string; readonly outcome: Outcome } | null>(null);
  const empty = system.graph.nodes.length === 0;
  useEffect(() => {
    if (empty) return;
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
  }, [empty, key, rate, system]);
  return { outcome: empty ? null : answer?.outcome ?? null, pending: !empty && answer?.key !== key };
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

const seconds = (ms: number) => (ms % 1000 === 0 ? `${count(ms / 1000)}-second` : `${count(ms)} ms`);
const plural = (n: number, one: string, many: string) => `${count(n)} ${n === 1 ? one : many}`;

/** "the application tier", "the read replica and the job queue", "A, B and 3 more". */
function partList(parts: readonly PartReading[]): string {
  const named = parts.slice(0, 2).map((part) => `the ${inSentence(part.name)}`);
  const rest = parts.length - named.length;
  if (rest > 0) return `${named.join(", ")} and ${plural(rest, "other part", "other parts")}`;
  return named.join(" and ");
}

/** The words written next to the circled part: what piled up there. */
function noteFor(limit: PartReading): string {
  if (limit.rejected > 0) return `jammed! ${count(limit.rejected)} turned away`;
  if (limit.stuck > 0) return `jammed! ${count(limit.stuck)} waiting`;
  return `no slack left! ${busyLabel(limit.permille)}`;
}

/** Why the limit is the limit, in plain words, from its own counts. */
function limitWhy(limit: PartReading, durationMs: number): string {
  const busy = `It was busy ${String(percent(limit.permille))}% of the ${seconds(durationMs)} run.`;
  const reached = `${plural(limit.arrivals, "request", "requests")} reached it and it finished ${count(limit.completed)}`;
  if (limit.rejected > 0) {
    return `${busy} ${reached}. Its queue was full, so the rest were turned away${limit.stuck > 0 ? `, and ${count(limit.stuck)} more were still waiting when the run ended` : ""}.`;
  }
  if (limit.stuck > 0) {
    return `${busy} ${reached}: work arrived faster than it could clear it, so a queue built up behind it.`;
  }
  return `${busy} It finished all ${count(limit.arrivals)} requests that reached it, but with no spare time left, so any more would have to wait.`;
}

/** The whole system's totals, said once, with the latency qualified by whose it is. */
function totals(diagnosis: Diagnosis): string {
  const { arrivals, completed, rejected, inFlight, p95Ms } = diagnosis;
  const parts = [`${count(completed)} of ${count(arrivals)} requests finished`];
  if (rejected > 0) parts.push(`${count(rejected)} turned away`);
  if (inFlight > 0) parts.push(`${count(inFlight)} still in the system`);
  const latency = p95Ms === null ? "" : ` Of the ones that finished, 95% took ${count(p95Ms)} ms or less.`;
  return `Whole system: ${parts.join(", ")}.${latency}`;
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
  /** The system to stress. A new object is a new system: it is drawn and run again. */
  readonly system: AtlasSystem;
  /** Drawn beside the sketch on a wide screen and above it on a narrow one: where the system is written. */
  readonly pad?: ReactNode;
  readonly onOpenRun: (journey: Journey) => void;
  readonly onEditSystem: (system: AtlasSystem) => void;
}

export const StressTest = memo(function StressTest({ system, pad, onOpenRun, onEditSystem }: StressTestProps) {
  const [stop, setStop] = useState(DEFAULT_STOP);
  const rate = RATES[stop] ?? RATES[DEFAULT_STOP];
  const drawn = useSketch(system.graph);
  const sketch = drawn?.sketch;
  const { outcome, pending: running } = useStressRun(system, rate);
  const empty = system.graph.nodes.length === 0;
  const pending = running || (drawn !== undefined && drawn.graph !== system.graph);
  const ids = useId().replace(/:/g, "");
  const sliderId = `${ids}-rate`;
  const drawing = useRef<SVGSVGElement>(null);

  const report = outcome?.kind === "ran" ? outcome.report : null;
  const stations = new Map(report?.stations.map((station) => [station.station_id, station.utilisation_permille]) ?? []);
  // The run speaks about the system as written; the boxes are labelled from the graph they were drawn from.
  const diagnosis = report === null ? null : diagnose(report, new Map(system.graph.nodes.map((node) => [node.id, node.label])));
  const drawnGraph = drawn?.graph ?? system.graph;
  const labels = new Map(drawnGraph.nodes.map((node) => [node.id, node.label]));
  const kinds = new Map(drawnGraph.nodes.map((node) => [node.id, node.kind]));
  const limit = diagnosis?.limit ?? null;
  const limitPoint = limit === null ? undefined : sketch?.points.find((point) => point.id === limit.id);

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

  // On a phone the sketch scrolls sideways, so a newly circled part is brought into view rather than left off-screen.
  const limitId = limit?.id;
  useEffect(() => {
    const svg = drawing.current;
    const board = svg?.parentElement;
    const ring = svg?.querySelector(".napkin-limit__ring");
    if (limitId === undefined || board == null || ring == null || board.scrollWidth <= board.clientWidth) return;
    // The ring and its note are framed together; if both can't fit, the ring wins.
    const frameBox = board.getBoundingClientRect();
    const ringBox = ring.getBoundingClientRect();
    const noteBox = svg?.querySelector(".napkin-limit__note")?.getBoundingClientRect() ?? ringBox;
    const start = Math.min(ringBox.left, noteBox.left);
    const end = Math.max(ringBox.right, noteBox.right);
    const offset = end - start <= frameBox.width ? (start + end) / 2 - (frameBox.left + frameBox.width / 2) : ringBox.left - frameBox.left - 12;
    const left = board.scrollLeft + offset;
    const still = typeof window.matchMedia === "function" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    board.scrollTo({ left, behavior: still ? "auto" : "smooth" });
  }, [limitId, system.id]);

  const frame = sketch?.frame;
  const noteText = limit === null ? "" : noteFor(limit);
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

      <h2 id="first-run-title" className="first-run__title napkin__headline" data-testid="stress-headline">
        At {count(rate)} a second,{" "}
        {empty ? <span className="napkin__thinking">what are we building?</span>
          : diagnosis === null ? <span className="napkin__thinking">let’s see…</span>
          : limit !== null ? <>the <u>{inSentence(limit.name)}</u> can’t keep up.</>
          : <><u>everything keeps up</u>.</>}
      </h2>
      <p className="first-run__body napkin__lede">
        Write the parts and the wires between them, or start from an example, and the napkin draws it. Drag the dot
        to send more requests a second at it. Each box is shaded by how much of the run it spent working; red means
        over 90%, with no slack left. Every number comes from the simulation engine, running right here in your browser.
      </p>
      <div className="napkin-workspace">
        {pad}
        <figure className="napkin-board" data-pending={pending || undefined}>
          {empty ? (
            <div className="napkin-board__blank napkin-board__hint">
              <p>Write a wire on the pad, like <code>users -&gt; api -&gt; db</code>, and it gets drawn here.</p>
            </div>
          ) : sketch === undefined || view === null ? <div className="napkin-board__blank" /> : (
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
                const kind = kinds.get(point.id);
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
                    {kind === undefined ? null : (
                      <Icon className="napkin-box__glyph" name={NODE_KIND_ICONS[kind]} size={GLYPH_SIZE} strokeWidth={1.75} x={point.x + LABEL_INSET} y={point.y + 14} />
                    )}
                    <text className="napkin-box__busy" x={point.x + NODE_WIDTH - LABEL_INSET} y={point.y + 30} textAnchor="end">{busyLabel(permille)}</text>
                    <text className="napkin-box__label" x={point.x + LABEL_INSET} y={point.y + 72}>{labels.get(point.id)}</text>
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
      </div>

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
          {empty ? (
            <p className="napkin-sticky__verdict napkin-sticky__verdict--waiting" role="status">Nothing to run yet.</p>
          ) : outcome?.kind === "failed" ? (
            <p className="napkin-sticky__verdict" role="status">The engine couldn’t run this: {outcome.message}</p>
          ) : report === null ? (
            <p className="napkin-sticky__verdict napkin-sticky__verdict--waiting" role="status">Running the numbers…</p>
          ) : (
            <>
              <p className="napkin-sticky__verdict" role="status" data-testid="stress-verdict">
                {limit === null
                  ? <>Every part had time to spare.</>
                  : limit.rejected > 0 ? <><em>{count(limit.rejected)}</em> requests were turned away at the {inSentence(limit.name)}.</>
                  : limit.stuck > 0 ? <><em>{count(limit.stuck)}</em> requests were still waiting at the {inSentence(limit.name)} when the run ended.</>
                  : <>The {inSentence(limit.name)} is working flat out.</>}
              </p>
              {diagnosis === null ? null : (
                <div className="napkin-sticky__why" data-testid="stress-why">
                  {limit !== null ? <p>{limitWhy(limit, diagnosis.durationMs)}</p>
                    : diagnosis.busiest !== null ? <p>The busiest part, the {inSentence(diagnosis.busiest.name)}, was working {String(percent(diagnosis.busiest.permille))}% of the {seconds(diagnosis.durationMs)} run. Nothing passed 90%, so every part still had room for more.</p>
                    : null}
                  {diagnosis.alsoOverloaded.length === 0 ? null : (
                    <p>Also over 90% busy: {partList(diagnosis.alsoOverloaded)}.</p>
                  )}
                  <p className="ui-tabular">{totals(diagnosis)}</p>
                </div>
              )}
            </>
          )}
          <div className="napkin-sticky__actions">
            <button
              type="button"
              className="napkin-sticky__open"
              data-testid="stress-open"
              disabled={empty}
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
            <button type="button" className="napkin-sticky__edit" data-testid="stress-edit" disabled={empty} onClick={() => { onEditSystem(system); }}>Edit this sketch</button>
          </div>
        </aside>
      </div>
    </div>
  );
});

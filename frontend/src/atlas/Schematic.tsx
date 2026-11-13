/**
 * The schematic: the written system as boxes and square wires, with the run's own requests moving through it.
 *
 * Parts are boxes placed in the canvas's own layers, so the schematic reads in the same order as the
 * workbench. What moves is the engine's trace, replayed slowly on a loop: a dot leaves a part at the instant
 * the trace reports it routing a request down that wire (wires take no simulated time, so the trip is drawn
 * over a fixed half second to be seen), ticks above a box are requests the trace reports waiting there, and
 * the meter in each box is how much of the run the engine measured it working. Nothing is drawn that the
 * engine did not report, and a partial trace is said under the drawing rather than hidden.
 *
 * Text lives in the DOM (names, figures, the flag on the limit), so it is crisp, themed and readable by a
 * screen reader; the canvas behind it draws only lines and dots, in the ink of the current mode.
 */

import { memo, useEffect, useMemo, useRef, useState, type CSSProperties, type RefObject } from "react";

import type { Graph } from "@azmuth-hld/contracts";
import { Icon } from "@azmuth-hld/ui";

import { NODE_KIND_ICONS } from "../graph/families";
import { NODE_WIDTH } from "../graph/layout";
import { buildFrame, buildFrameIndex, SATURATED_PERMILLE, type FrameIndex, type SimulationFrame } from "../sim/frame";
import type { SimulationReport } from "../sim/types";
import { APPEARANCE_EVENT, resolveColorToken } from "../theme";
import type { PartReading } from "./diagnosis";
import type { Sketch } from "./sketch";
import { busyLabel, count } from "./stressRun";

/** Simulated time runs this many times slower than the wall clock, so a single request can be followed by eye. */
export const REPLAY_SLOWDOWN = 8;
/** The pause at the end of the trace before it plays again, in wall-clock milliseconds. */
const LOOP_REST_MS = 900;
/** How long a dot takes to cross its wire, in wall-clock milliseconds. Wires here take no simulated time. */
const TRIP_MS = 520;
/** A box's height; its width follows the room the layout gives it. */
const BOX_H = 56;
const TICK_GAP = 4;

/** A request the engine routed from one part to the next, at the instant it reports. */
interface Hop { readonly from: string; readonly to: string; readonly at: number }

/** Every routing the trace reports, in time order. */
function hopsOf(report: SimulationReport): Hop[] {
  const hops: Hop[] = [];
  for (const event of report.trace) {
    const to = event.route_to;
    if (to !== null && to !== undefined && to !== "") hops.push({ from: event.station_id, to, at: event.time_ms });
  }
  return hops.sort((a, b) => a.at - b.at);
}

/** The first hop at or after `time`. */
function firstFrom(hops: readonly Hop[], time: number): number {
  let low = 0;
  let high = hops.length;
  while (low < high) {
    const middle = (low + high) >> 1;
    if ((hops[middle] as Hop).at < time) low = middle + 1;
    else high = middle;
  }
  return low;
}

interface Size { readonly width: number; readonly height: number }
interface Point { readonly x: number; readonly y: number }
interface Box extends Point { readonly id: string }
interface Placement {
  readonly boxes: ReadonlyMap<string, Box>;
  /** Tall stages lay the system out top to bottom instead of left to right. */
  readonly upright: boolean;
  readonly boxWidth: number;
}

/** Room above the first row for a queue, and below the last for the limit's flag. */
const PAD_TOP = 40;
const PAD_BOTTOM = 40;
/** The room a box needs around it: across, and down. */
const NEED_ACROSS = 168;
const NEED_DOWN = 112;

/** The layout's layers, in order, each with its parts in order: the canvas's own columns. */
function layersOf(sketch: Sketch): string[][] {
  const columns = new Map<number, { id: string; y: number }[]>();
  for (const point of sketch.points) {
    const key = Math.round(point.x / (NODE_WIDTH / 2));
    const column = columns.get(key) ?? [];
    column.push({ id: point.id, y: point.y });
    columns.set(key, column);
  }
  return [...columns.entries()].sort(([a], [b]) => a - b).map(([, column]) => column.sort((a, b) => a.y - b.y).map((entry) => entry.id));
}

const step = (room: number, slots: number) => (slots <= 1 ? Infinity : room / (slots - 1));

/** One way round: layers spread along the flow, the parts of a layer spread evenly across it and centred. */
function fitFor(layers: readonly string[][], size: Size, upright: boolean) {
  const depth = layers.length;
  const breadth = Math.max(...layers.map((layer) => layer.length));
  const columns = upright ? breadth : depth;
  const rows = upright ? depth : breadth;
  const padX = Math.max(64, Math.min(96, size.width * 0.1));
  const roomX = Math.max(1, size.width - 2 * padX);
  const roomY = Math.max(1, size.height - PAD_TOP - PAD_BOTTOM - BOX_H);
  const stepX = step(roomX, columns);
  const stepY = step(roomY, rows);
  const room = Math.min(stepX / NEED_ACROSS, stepY / NEED_DOWN);
  return { columns, rows, padX, roomX, roomY, stepX, stepY, room };
}

/** Where a slot of a line of `slots` sits, with `count` parts centred among them. */
function along(start: number, room: number, slots: number, count: number, index: number): number {
  if (slots <= 1) return start + room / 2;
  const gap = room / (slots - 1);
  return start + (index + (slots - count) / 2) * gap;
}

/** Fits the layout into the stage, left to right or top to bottom, whichever leaves the parts more room. */
function place(sketch: Sketch, size: Size): Placement | null {
  if (size.width < 40 || size.height < 40 || sketch.points.length === 0) return null;
  const layers = layersOf(sketch);
  const across = fitFor(layers, size, false);
  const down = fitFor(layers, size, true);
  const upright = down.room > across.room * 1.1;
  const fit = upright ? down : across;
  const boxWidth = Math.max(96, Math.min(164, Number.isFinite(fit.stepX) ? fit.stepX - 20 : 164, size.width - 24));
  const half = boxWidth / 2 + 8;
  const top = PAD_TOP + BOX_H / 2;
  const boxes = new Map<string, Box>();
  layers.forEach((layer, depth) => {
    layer.forEach((id, index) => {
      const raw = upright ? along(fit.padX, fit.roomX, fit.columns, layer.length, index) : along(fit.padX, fit.roomX, fit.columns, fit.columns, depth);
      // A box near the edge is kept inside the drawing.
      const x = Math.min(Math.max(raw, half), size.width - half);
      const y = upright ? along(top, fit.roomY, fit.rows, fit.rows, depth) : along(top, fit.roomY, fit.rows, layer.length, index);
      boxes.set(id, { id, x, y });
    });
  });
  return { boxes, upright, boxWidth };
}

/**
 * The square path a wire takes: out of one side of a box, a single bend half way, into the facing side of
 * the next. A wire that runs backwards loops round outside the boxes rather than through them.
 */
function routeBetween(a: Box, b: Box, placement: Placement): Point[] {
  const w = placement.boxWidth / 2;
  const h = BOX_H / 2;
  if (!placement.upright) {
    const start = { x: a.x + w, y: a.y };
    const end = { x: b.x - w, y: b.y };
    if (end.x - start.x > 16) {
      const middle = (start.x + end.x) / 2;
      return [start, { x: middle, y: start.y }, { x: middle, y: end.y }, end];
    }
    const over = Math.min(a.y, b.y) - h - 18;
    return [start, { x: start.x + 12, y: start.y }, { x: start.x + 12, y: over }, { x: end.x - 12, y: over }, { x: end.x - 12, y: end.y }, end];
  }
  const start = { x: a.x, y: a.y + h };
  const end = { x: b.x, y: b.y - h };
  if (end.y - start.y > 16) {
    const middle = (start.y + end.y) / 2;
    return [start, { x: start.x, y: middle }, { x: end.x, y: middle }, end];
  }
  const aside = Math.max(a.x, b.x) + w + 18;
  return [start, { x: start.x, y: start.y + 12 }, { x: aside, y: start.y + 12 }, { x: aside, y: end.y - 12 }, { x: end.x, y: end.y - 12 }, end];
}

/** The point a share `t` of the way along a path, by length. */
function pointOn(path: readonly Point[], t: number): Point {
  let total = 0;
  for (let index = 1; index < path.length; index += 1) {
    const a = path[index - 1] as Point;
    const b = path[index] as Point;
    total += Math.abs(b.x - a.x) + Math.abs(b.y - a.y);
  }
  let left = Math.max(0, Math.min(1, t)) * total;
  for (let index = 1; index < path.length; index += 1) {
    const a = path[index - 1] as Point;
    const b = path[index] as Point;
    const length = Math.abs(b.x - a.x) + Math.abs(b.y - a.y);
    if (left <= length && length > 0) {
      const share = left / length;
      return { x: a.x + (b.x - a.x) * share, y: a.y + (b.y - a.y) * share };
    }
    left -= length;
  }
  return path[path.length - 1] as Point;
}

interface Ink {
  readonly text: string;
  readonly muted: string;
  readonly line: string;
  readonly mono: string;
}

const INK_TOKENS = { text: "--color-text", muted: "--color-text-muted", line: "--color-line-strong" } as const;

function readInk(element: HTMLElement): Ink | null {
  if (typeof getComputedStyle !== "function") return null;
  const styles = getComputedStyle(element);
  const values: Partial<Record<keyof typeof INK_TOKENS, string>> = {};
  for (const [key, token] of Object.entries(INK_TOKENS) as [keyof typeof INK_TOKENS, string][]) {
    const value = resolveColorToken(styles, token);
    if (value === "") return null;
    values[key] = value;
  }
  return { ...(values as Record<keyof typeof INK_TOKENS, string>), mono: styles.getPropertyValue("--font-mono").trim() || "monospace" };
}

/** The mode's ink, read now and again whenever light or dark is switched. */
function useInk(host: RefObject<HTMLElement | null>): Ink | null {
  const [ink, setInk] = useState<Ink | null>(null);
  useEffect(() => {
    const element = host.current;
    if (element === null) return;
    // The new mode's attribute lands in the same task as the event; read once styles have caught up.
    const read = () => { window.requestAnimationFrame(() => { setInk(readInk(element)); }); };
    read();
    window.addEventListener(APPEARANCE_EVENT, read);
    return () => { window.removeEventListener(APPEARANCE_EVENT, read); };
  }, [host]);
  return ink;
}

function useSize(host: RefObject<HTMLElement | null>): Size {
  const [size, setSize] = useState<Size>({ width: 0, height: 0 });
  useEffect(() => {
    const element = host.current;
    if (element === null) return;
    const measure = () => {
      const box = element.getBoundingClientRect();
      setSize((previous) => (previous.width === box.width && previous.height === box.height ? previous : { width: box.width, height: box.height }));
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    return () => { observer.disconnect(); };
  }, [host]);
  return size;
}

function reducedMotion(): boolean {
  return typeof window.matchMedia === "function" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

function strokePath(context: CanvasRenderingContext2D, path: readonly Point[]) {
  context.beginPath();
  path.forEach((point, index) => {
    if (index === 0) context.moveTo(point.x, point.y);
    else context.lineTo(point.x, point.y);
  });
  context.stroke();
}

/** A small closed arrowhead where a wire meets the box it feeds. */
function arrowhead(context: CanvasRenderingContext2D, path: readonly Point[]) {
  const tip = path[path.length - 1] as Point;
  const from = path[path.length - 2] as Point;
  const angle = Math.atan2(tip.y - from.y, tip.x - from.x);
  const size = 6;
  context.beginPath();
  context.moveTo(tip.x, tip.y);
  context.lineTo(tip.x - size * Math.cos(angle - 0.45), tip.y - size * Math.sin(angle - 0.45));
  context.lineTo(tip.x - size * Math.cos(angle + 0.45), tip.y - size * Math.sin(angle + 0.45));
  context.closePath();
  context.fill();
}

/** Draws one frame: wires, requests waiting, parts working, and requests in transit. */
function paint(
  context: CanvasRenderingContext2D,
  size: Size,
  placement: Placement,
  wires: readonly { readonly source: string; readonly target: string }[],
  frame: SimulationFrame | null,
  hops: readonly Hop[],
  position: number,
  ink: Ink,
) {
  const { boxes, boxWidth } = placement;
  context.clearRect(0, 0, size.width, size.height);
  context.lineJoin = "miter";
  context.lineCap = "butt";

  // Wires: a hairline, drawn in full ink while the trace has requests on it.
  const busyWire = new Map<string, number>();
  for (const edge of frame?.edges ?? []) busyWire.set(`${edge.fromStationId}>${edge.toStationId}`, edge.inFlight);
  const flight = TRIP_MS / REPLAY_SLOWDOWN;
  for (let index = firstFrom(hops, position - flight); index < hops.length && (hops[index] as Hop).at <= position; index += 1) {
    const hop = hops[index] as Hop;
    const key = `${hop.from}>${hop.to}`;
    busyWire.set(key, (busyWire.get(key) ?? 0) + 1);
  }
  const routes = new Map<string, Point[]>();
  for (const wire of wires) {
    const a = boxes.get(wire.source);
    const b = boxes.get(wire.target);
    if (a === undefined || b === undefined) continue;
    const path = routeBetween(a, b, placement);
    routes.set(`${wire.source}>${wire.target}`, path);
    const live = (busyWire.get(`${wire.source}>${wire.target}`) ?? 0) > 0;
    context.strokeStyle = live ? ink.text : ink.line;
    context.fillStyle = live ? ink.text : ink.line;
    context.lineWidth = live ? 1.5 : 1;
    strokePath(context, path);
    arrowhead(context, path);
  }

  // Each part: ticks above it for requests waiting, a bar under it for servers working, a dashed frame when turning work away.
  const stations = new Map(frame?.stations.map((station) => [station.id, station]) ?? []);
  context.font = `500 10px ${ink.mono}`;
  context.textBaseline = "alphabetic";
  for (const box of boxes.values()) {
    const station = stations.get(box.id);
    if (station === undefined) continue;
    const left = box.x - boxWidth / 2;
    const top = box.y - BOX_H / 2;
    if (station.queueDepth > 0) {
      const room = Math.floor((boxWidth - 64) / TICK_GAP);
      const ticks = Math.min(station.queueDepth, room);
      context.fillStyle = ink.text;
      for (let index = 0; index < ticks; index += 1) context.fillRect(left + index * TICK_GAP, top - 12, 1.5, 8);
      context.textAlign = "right";
      context.fillText(`${count(station.queueDepth)} waiting`, left + boxWidth, top - 5);
      context.textAlign = "left";
    }
    if (station.rejecting) {
      context.strokeStyle = ink.text;
      context.lineWidth = 1;
      context.setLineDash([3, 3]);
      context.strokeRect(left - 5.5, top - 5.5, boxWidth + 11, BOX_H + 11);
      context.setLineDash([]);
    }
  }

  // Dots: each request the engine routed down a wire, from the instant it was routed.
  context.fillStyle = ink.text;
  const dot = (path: readonly Point[], t: number) => {
    const at = pointOn(path, t);
    context.beginPath();
    context.arc(at.x, at.y, 2.5, 0, Math.PI * 2);
    context.fill();
  };
  for (let index = firstFrom(hops, position - flight); index < hops.length; index += 1) {
    const hop = hops[index] as Hop;
    if (hop.at > position) break;
    const path = routes.get(`${hop.from}>${hop.to}`);
    if (path === undefined) continue;
    // Eased so the dot leaves briskly and settles into the part that receives it.
    const raw = (position - hop.at) / flight;
    dot(path, 1 - (1 - raw) * (1 - raw));
  }
  // Requests the trace reports still travelling a wire.
  for (const particle of frame?.particles ?? []) {
    if (!particle.onEdge || particle.toStationId === null) continue;
    const path = routes.get(`${particle.stationId}>${particle.toStationId}`);
    if (path !== undefined) dot(path, particle.progress ?? 0.5);
  }
}

export interface SchematicProps {
  readonly graph: Graph;
  readonly sketch: Sketch | undefined;
  readonly report: SimulationReport | null;
  readonly limit: PartReading | null;
  readonly label: string;
  readonly pending: boolean;
}

export const Schematic = memo(function Schematic({ graph, sketch, report, limit, label, pending }: SchematicProps) {
  const host = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const size = useSize(host);
  const ink = useInk(host);
  const placement = useMemo(() => (sketch === undefined ? null : place(sketch, size)), [sketch, size]);
  const index = useMemo<FrameIndex | null>(() => (report === null ? null : buildFrameIndex(report)), [report]);
  const hops = useMemo(() => (report === null ? [] : hopsOf(report)), [report]);
  const utilisation = useMemo(() => new Map(report?.stations.map((station) => [station.station_id, station.utilisation_permille]) ?? []), [report]);
  const [playing, setPlaying] = useState(() => !reducedMotion());
  const [shownAt, setShownAt] = useState(0);
  const limitId = limit?.id ?? null;
  const wires = graph.edges;

  useEffect(() => {
    const element = canvas.current;
    const context = element?.getContext("2d") ?? null;
    if (element === null || context === null || placement === null || ink === null) return;
    const ratio = Math.min(2, window.devicePixelRatio || 1);
    element.width = Math.round(size.width * ratio);
    element.height = Math.round(size.height * ratio);
    context.setTransform(ratio, 0, 0, ratio, 0, 0);
    const covered = Math.max(1, index?.coveredMs ?? 1);
    const loopMs = covered * REPLAY_SLOWDOWN + LOOP_REST_MS;
    let visible = true;
    const observer = typeof IntersectionObserver === "function"
      ? new IntersectionObserver(([entry]) => { visible = entry?.isIntersecting ?? true; })
      : null;
    observer?.observe(element);

    // A still drawing shows the run half way through: a real instant of the trace, not an average.
    const still = covered / 2;
    const draw = (position: number) => {
      const frame = index === null ? null : buildFrame(index, position);
      paint(context, size, placement, wires, frame, hops, position, ink);
    };
    if (!playing || index === null) {
      draw(still);
      setShownAt(index === null ? 0 : still);
      return () => { observer?.disconnect(); };
    }
    let handle = 0;
    let lastReported = -1;
    const start = performance.now();
    const tick = (now: number) => {
      handle = window.requestAnimationFrame(tick);
      if (!visible) return;
      const position = Math.min(covered, ((now - start) % loopMs) / REPLAY_SLOWDOWN);
      draw(position);
      // The caption's clock moves in tenths, so React renders ten times a second, not sixty.
      const tenth = Math.floor(position / 100);
      if (tenth !== lastReported) {
        lastReported = tenth;
        setShownAt(position);
      }
    };
    handle = window.requestAnimationFrame(tick);
    return () => {
      window.cancelAnimationFrame(handle);
      observer?.disconnect();
    };
  }, [hops, index, ink, placement, playing, size, wires]);

  // The most layers or parts side by side: how tall a phone's drawing has to be to give each its room.
  const rows = sketch === undefined ? 1 : Math.max(1, layersOf(sketch).length);
  const nodes = new Map(graph.nodes.map((node) => [node.id, node]));
  const truncated = report?.truncation.truncated === true;
  const coveredMs = index?.coveredMs ?? 0;

  return (
    <figure className="schematic" data-pending={pending || undefined} aria-label={label} style={{ "--rows": String(rows) } as CSSProperties}>
      <div ref={host} className="schematic__plate">
        <canvas ref={canvas} className="schematic__wires" aria-hidden="true" />
        {placement === null ? null : (
          <ul className="schematic__parts" style={{ "--box-w": `${String(placement.boxWidth)}px`, "--box-h": `${String(BOX_H)}px` } as CSSProperties}>
            {[...placement.boxes.values()].map((box) => {
              const node = nodes.get(box.id);
              if (node === undefined) return null;
              const permille = utilisation.get(box.id) ?? null;
              const hot = permille !== null && permille >= SATURATED_PERMILLE;
              const isLimit = box.id === limitId;
              return (
                <li
                  key={box.id}
                  className="part"
                  data-hot={hot || undefined}
                  data-limit={isLimit || undefined}
                  style={{ "--x": `${String(box.x)}px`, "--y": `${String(box.y)}px`, "--busy": String(Math.min(1000, permille ?? 0) / 1000) } as CSSProperties}
                >
                  <span className="part__name">
                    <Icon name={NODE_KIND_ICONS[node.kind]} size={13} strokeWidth={1.75} />
                    <span>{node.label}</span>
                  </span>
                  <span className="part__meter" aria-hidden="true"><i /></span>
                  {permille === null ? <span className="part__busy">—</span> : <span className="part__busy ui-tabular">{busyLabel(permille)}</span>}
                  {isLimit ? <span className="part__flag">can’t keep up</span> : null}
                </li>
              );
            })}
          </ul>
        )}
      </div>
      <figcaption className="schematic__caption">
        {index === null ? <span>Waiting for the engine…</span> : (
          <>
            <button type="button" className="schematic__play" onClick={() => { setPlaying((value) => !value); }} data-testid="schematic-play">
              <Icon name={playing ? "pause" : "play"} size={12} />
              <span>{playing ? "Pause" : "Play"}</span>
            </button>
            <span className="ui-tabular">
              The engine’s trace, {playing ? `replayed ${String(REPLAY_SLOWDOWN)}× slower` : "paused"} · {(shownAt / 1000).toFixed(1)} s of {(coveredMs / 1000).toFixed(1)} s
            </span>
            {truncated ? <span className="schematic__partial">the trace kept only the latest events, so early requests are not drawn</span> : null}
          </>
        )}
      </figcaption>
    </figure>
  );
});

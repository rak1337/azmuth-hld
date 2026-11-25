/**
 * The lesson stage: the step's system as isometric blocks, replaying the run the engine reported.
 *
 * The blocks, wires and labels are drawn once per run. Only the moving layer (dots on wires, queue ticks,
 * turned-away marks) follows the replay clock, so a frame costs a few dozen SVG nodes, not the stage.
 * A dot is a route event the engine traced, travelling from the moment it left to the moment the engine
 * scheduled it to arrive; nothing is drawn that the trace does not hold. Responses are not modelled, so
 * dots only ever travel forward.
 */

import type { Graph, NodeKind } from "@azmuth-hld/contracts";
import { memo, useMemo } from "react";

import { busyLabel } from "../../atlas/stressRun";
import { familyOf, type NodeFamily } from "../../graph/families";
import { IconPath, kindIcon } from "../icons";
import { NODE_KIND_LABELS } from "../../graph/model";
import { declaredServers } from "../../sim/runInputs";
import type { SimulationReport } from "../../sim/types";
import { flowOf, isoLayout, type Placed, type StageLayout } from "./isoLayout";
import { usePlaybackTime, type Playback } from "./playback";

/** Footprint of a block: the floor diamond's width and height, and how tall it stands. */
const W = 112;
const H = 56;
const D = 44;
/** The shortest a hop is drawn, in simulated milliseconds, so a zero-latency hop is still seen. */
/** Dots travel at one steady pace, in stage units per simulated millisecond, so nothing zips or crawls. */
const DOT_SPEED = 0.9;
/** How far, in stage units, a dot takes to fade in after leaving and to fade out before arriving. */
const DOT_FADE = 14;
/** Arc-length samples per wire, so a dot keeps that pace through the curve. */
const ARC_STEPS = 32;
const REJECT_SHOW_SIM_MS = 70;
const MAX_TICKS = 8;

/** The field colour a block is painted in, by what the part does: three flat face tones and a meter tone. */
type Paint = "apricot" | "sea" | "sky" | "butter" | "heather" | "stone" | "hot";

const FAMILY_PAINT: Partial<Record<NodeFamily, Paint>> = {
  clients: "stone",
  edge: "sky",
  routing: "apricot",
  compute: "sea",
  data: "heather",
  messaging: "butter",
};

const face = (paint: Paint, which: "top" | "left" | "right" | "meter") => ({ fill: `var(--learn-${paint}-${which})` });

type Shape = "cube" | "cylinder" | "slabs" | "laptop";

function shapeOf(kind: NodeKind): Shape {
  if (kind === "cache") return "cube";
  const family = familyOf(kind);
  if (family === "data") return "cylinder";
  if (family === "messaging") return "slabs";
  if (family === "clients") return "laptop";
  return "cube";
}

function paintOf(kind: NodeKind): Paint {
  if (kind === "cache") return "butter";
  if (kind === "dns") return "apricot";
  return FAMILY_PAINT[familyOf(kind)] ?? "stone";
}

type Point = readonly [number, number];

/** A closed polygon with sharp corners: the stage is a line drawing, not a render. */
function poly(points: readonly Point[]): string {
  return `${points.map((point, index) => `${index === 0 ? "M" : "L"} ${f(point[0])} ${f(point[1])}`).join(" ")} Z`;
}

/** How high a part's top face sits above its floor point, for marks drawn on it. */
function topOf(kind: NodeKind): number {
  const shape = shapeOf(kind);
  if (shape === "laptop") return 14;
  if (shape === "slabs") return D - 2;
  return D;
}

const f = (value: number) => String(Math.round(value * 100) / 100);

interface Wire {
  readonly id: string;
  readonly from: string;
  readonly to: string;
  readonly d: string;
  readonly dashed: boolean;
  readonly points: readonly [number, number, number, number, number, number, number, number];
  /** Cumulative length at each of {@link ARC_STEPS} even steps of the curve parameter. */
  readonly arc: readonly number[];
  readonly length: number;
}

function wireOf(id: string, a: Placed, b: Placed, dashed: boolean): Wire {
  const x1 = a.x + W / 2 + 2;
  const y1 = a.y - D / 2 + 4;
  const x2 = b.x - W / 2 - 9;
  const y2 = b.y - D / 2 + 4;
  const bend = Math.max(20, (x2 - x1) / 2);
  const c1x = x1 + bend;
  const c2x = x2 - bend;
  return {
    id,
    from: a.id,
    to: b.id,
    dashed,
    d: `M ${f(x1)} ${f(y1)} C ${f(c1x)} ${f(y1)}, ${f(c2x)} ${f(y2)}, ${f(x2)} ${f(y2)}`,
    ...arcOf([x1, y1, c1x, y1, c2x, y2, x2, y2]),
  };
}

function arcOf(points: Wire["points"]): Pick<Wire, "points" | "arc" | "length"> {
  const arc = [0];
  let [px, py] = along(points, 0);
  for (let step = 1; step <= ARC_STEPS; step += 1) {
    const [x, y] = along(points, step / ARC_STEPS);
    arc.push((arc[step - 1] ?? 0) + Math.hypot(x - px, y - py));
    px = x;
    py = y;
  }
  return { points, arc, length: arc[ARC_STEPS] ?? 0 };
}

/** The point `distance` units along the wire, measured along the curve. */
function atDistance(wire: Wire, distance: number): [number, number] {
  const target = Math.max(0, Math.min(wire.length, distance));
  let step = 1;
  while (step < ARC_STEPS && (wire.arc[step] ?? 0) < target) step += 1;
  const from = wire.arc[step - 1] ?? 0;
  const span = (wire.arc[step] ?? from) - from;
  const within = span > 0 ? (target - from) / span : 0;
  return along(wire.points, (step - 1 + within) / ARC_STEPS);
}

function along(points: Wire["points"], t: number): [number, number] {
  const [x0, y0, x1, y1, x2, y2, x3, y3] = points;
  const u = 1 - t;
  const a = u * u * u;
  const b = 3 * u * u * t;
  const c = 3 * u * t * t;
  const d = t * t * t;
  return [a * x0 + b * x1 + c * x2 + d * x3, a * y0 + b * y1 + c * y2 + d * y3];
}

interface Hop {
  readonly wire: Wire;
  readonly reverse: boolean;
  readonly startMs: number;
  readonly endMs: number;
}

interface StationTrack {
  readonly times: number[];
  readonly queue: number[];
  readonly busy: number[];
}

interface Motion {
  readonly hops: readonly Hop[];
  readonly tracks: ReadonlyMap<string, StationTrack>;
  readonly rejections: readonly { readonly stationId: string; readonly timeMs: number }[];
}

function motionOf(report: SimulationReport, wires: ReadonlyMap<string, Wire>): Motion {
  const hops: Hop[] = [];
  const tracks = new Map<string, StationTrack>();
  const rejections: { stationId: string; timeMs: number }[] = [];
  for (const event of report.trace) {
    let track = tracks.get(event.station_id);
    if (track === undefined) {
      track = { times: [], queue: [], busy: [] };
      tracks.set(event.station_id, track);
    }
    track.times.push(event.time_ms);
    track.queue.push(event.queue_depth);
    track.busy.push(event.busy_servers);
    if (event.kind === "rejection") rejections.push({ stationId: event.station_id, timeMs: event.time_ms });
    if (event.kind !== "route" || event.route_to == null) continue;
    const forward = wires.get(`${event.station_id}>${event.route_to}`);
    const backward = forward ? undefined : wires.get(`${event.route_to}>${event.station_id}`);
    const wire = forward ?? backward;
    if (wire === undefined) continue;
    const startMs = event.time_ms;
    const due = event.arrival_due_ms ?? startMs;
    hops.push({ wire, reverse: backward !== undefined, startMs, endMs: Math.max(due, startMs + wire.length / DOT_SPEED) });
  }
  return { hops, tracks, rejections };
}

/** The last recorded state at or before `t`, by binary search. */
function stateAt(track: StationTrack | undefined, t: number): { queue: number; busy: number } {
  if (track === undefined || track.times.length === 0 || (track.times[0] ?? 0) > t) return { queue: 0, busy: 0 };
  let lo = 0;
  let hi = track.times.length - 1;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if ((track.times[mid] ?? 0) <= t) lo = mid;
    else hi = mid - 1;
  }
  return { queue: track.queue[lo] ?? 0, busy: track.busy[lo] ?? 0 };
}

function wiresOf(graph: Graph, layout: StageLayout): ReadonlyMap<string, Wire> {
  const map = new Map<string, Wire>();
  for (const edge of graph.edges) {
    const [from, to] = flowOf(edge);
    const a = layout.parts.get(from);
    const b = layout.parts.get(to);
    if (a === undefined || b === undefined || map.has(`${from}>${to}`)) continue;
    map.set(`${from}>${to}`, wireOf(`${from}>${to}`, a, b, edge.relationship === "consumes_from"));
  }
  return map;
}

export interface StageProps {
  readonly graph: Graph;
  readonly report: SimulationReport | null;
  readonly limitId: string | null;
  readonly focus?: string;
  readonly playback: Playback;
  /** What the stage shows, said once for assistive technology. */
  readonly summary: string;
}

export function Stage({ graph, report, limitId, focus, playback, summary }: StageProps) {
  const layout = useMemo(() => isoLayout(graph), [graph]);
  const wires = useMemo(() => wiresOf(graph, layout), [graph, layout]);
  const motion = useMemo(() => (report ? motionOf(report, wires) : null), [report, wires]);
  const busy = useMemo(() => new Map(report?.stations.map((station) => [station.station_id, station.pass_through ? null : station.utilisation_permille]) ?? []), [report]);

  return (
    <svg
      className="learn-stage"
      viewBox={`0 0 ${String(layout.width)} ${String(layout.height)}`}
      role="img"
      aria-label={summary}
      data-testid="learn-stage"
    >
      <defs>
        <pattern id="learn-grid" width="28" height="16" patternUnits="userSpaceOnUse">
          <circle cx="7" cy="4" r="1" className="learn-grid-dot" />
          <circle cx="21" cy="12" r="1" className="learn-grid-dot" />
        </pattern>
        <radialGradient id="learn-grid-fade" cx="0.5" cy="0.5" r="0.6">
          <stop offset="0.35" style={{ stopColor: "var(--learn-white)", stopOpacity: 1 }} />
          <stop offset="1" style={{ stopColor: "var(--learn-white)", stopOpacity: 0 }} />
        </radialGradient>
        <mask id="learn-grid-mask">
          <rect width={layout.width} height={layout.height} fill="url(#learn-grid-fade)" />
        </mask>
        <pattern id="learn-hatch" width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(-45)">
          <line x1="0" y1="0" x2="0" y2="6" className="learn-hatch-line" />
        </pattern>
        <marker id="learn-arrow" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="8" markerHeight="8" orient="auto-start-reverse">
          <path d="M 2.5 1.5 L 8 5 L 2.5 8.5" className="learn-arrow" />
        </marker>
        <marker id="learn-arrow-muted" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="8" markerHeight="8" orient="auto-start-reverse">
          <path d="M 2.5 1.5 L 8 5 L 2.5 8.5" className="learn-arrow" data-muted="true" />
        </marker>
      </defs>
      <rect width={layout.width} height={layout.height} fill="url(#learn-grid)" mask="url(#learn-grid-mask)" className="learn-grid" />
      <StaticLayer graph={graph} layout={layout} wires={wires} busy={busy} limitId={limitId} focus={focus} />
      {motion ? <MovingLayer layout={layout} motion={motion} playback={playback} /> : null}
    </svg>
  );
}

/** The system a lesson ends on, drawn small and still for the course map: no run, so no meters or notes. */
export function StagePreview({ graph }: { readonly graph: Graph }) {
  const layout = useMemo(() => isoLayout(graph), [graph]);
  const wires = useMemo(() => wiresOf(graph, layout), [graph, layout]);
  const empty = useMemo(() => new Map<string, number | null>(), []);
  // Trim the room kept above blocks for notes, which a still preview never shows.
  const top = 64;
  return (
    <svg className="learn-preview" viewBox={`0 ${String(top)} ${String(layout.width)} ${String(layout.height - top)}`} aria-hidden="true" focusable="false">
      <StaticLayer graph={graph} layout={layout} wires={wires} busy={empty} limitId={null} focus={undefined} />
    </svg>
  );
}

interface StaticProps {
  readonly graph: Graph;
  readonly layout: StageLayout;
  readonly wires: ReadonlyMap<string, Wire>;
  readonly busy: ReadonlyMap<string, number | null>;
  readonly limitId: string | null;
  readonly focus: string | undefined;
}

const StaticLayer = memo(function StaticLayer({ graph, layout, wires, busy, limitId, focus }: StaticProps) {
  // Back to front: higher rows first, so a block never paints over the one in front of it.
  const order = [...graph.nodes].sort((a, b) => {
    const pa = layout.parts.get(a.id);
    const pb = layout.parts.get(b.id);
    return (pa?.y ?? 0) - (pb?.y ?? 0) || (pa?.x ?? 0) - (pb?.x ?? 0);
  });
  return (
    <g>
      <g aria-hidden="true">
        {[...wires.values()].map((wire) => (
          <path key={wire.id} d={wire.d} className="learn-wire" data-dashed={wire.dashed ? "true" : undefined} markerEnd={wire.dashed ? "url(#learn-arrow-muted)" : "url(#learn-arrow)"} />
        ))}
      </g>
      {order.map((node) => {
        const part = layout.parts.get(node.id);
        if (part === undefined) return null;
        return (
          <Block
            key={node.id}
            id={node.id}
            name={node.label}
            kind={node.kind}
            part={part}
            copies={declaredServers(graph, node.id) ?? 1}
            permille={busy.get(node.id) ?? null}
            measured={busy.has(node.id)}
            limit={node.id === limitId}
            focused={node.id === focus}
          />
        );
      })}
    </g>
  );
});

function diamondPoints(cx: number, cy: number, w: number, h: number): Point[] {
  return [
    [cx, cy - h / 2],
    [cx + w / 2, cy],
    [cx, cy + h / 2],
    [cx - w / 2, cy],
  ];
}

function diamond(cx: number, cy: number, w: number, h: number): string {
  return `M ${f(cx)} ${f(cy - h / 2)} L ${f(cx + w / 2)} ${f(cy)} L ${f(cx)} ${f(cy + h / 2)} L ${f(cx - w / 2)} ${f(cy)} Z`;
}

const DOT_SHAPE = diamond(0, 0, 9, 7);

const clip = (text: string, max: number) => (text.length > max ? `${text.slice(0, max - 1)}…` : text);

interface BlockProps {
  readonly id: string;
  readonly name: string;
  readonly kind: NodeKind;
  readonly part: Placed;
  readonly copies: number;
  readonly permille: number | null;
  readonly measured: boolean;
  readonly limit: boolean;
  readonly focused: boolean;
}

function Block({ id, name, kind, part, copies, permille, measured, limit, focused }: BlockProps) {
  const shape = shapeOf(kind);
  const paint: Paint = limit ? "hot" : paintOf(kind);
  const ghosts = Math.min(2, copies - 1);
  const height = topOf(kind);
  const flat = shape === "laptop";
  // Clients only send, so how busy they were says nothing; only the parts that serve get a note.
  const label = limit ? "can't keep up" : measured && !flat ? busyLabel(permille) : "";
  // The meter fills the front faces to the share of time the part was busy, as the engine measured it.
  const meter = measured && permille !== null ? Math.max(0, Math.min(1, permille / 1000)) : null;
  const noteY = part.y - H / 2 - height - (flat ? 56 : 36);
  const noteWidth = Math.max(56, label.length * 7.6 + 20);
  // A cylinder's rim hangs lower on its front than a cube's top edge, so its name sits lower too.
  const tagHalf = Math.max(44, clip(name, 18).length * 3.9 + 14);
  const nameDrop = shape === "cylinder" ? 17 : 9;
  return (
    <g
      className="learn-block"
      data-paint={paint}
      data-limit={limit ? "true" : undefined}
      data-focus={focused ? "true" : undefined}
      data-testid={`learn-block-${id}`}
    >
      <title>{`${name} (${NODE_KIND_LABELS[kind]})`}</title>
      {focused ? <path d={diamond(part.x, part.y + 4, W + 56, H + 28)} className="learn-focus-ring" /> : null}
      {Array.from({ length: ghosts }, (_, index) => (
        <g key={index} transform={`translate(${String(14 * (ghosts - index))} ${String(-7 * (ghosts - index))})`} className="learn-ghost">
          <BlockShape shape={shape} paint={paint} x={part.x} y={part.y} limit={false} meter={null} />
        </g>
      ))}
      <BlockShape shape={shape} paint={paint} x={part.x} y={part.y} limit={limit} meter={meter} />
      {flat ? null : (
        <g className="learn-block-face">
          <IconPath name={kindIcon(kind)} x={part.x - 9} y={part.y - height - 9} size={18} className="learn-block-icon" />
          <text x={part.x} y={part.y - D / 2 + nameDrop} textAnchor="middle" className="learn-block-name">
            {clip(name, 12)}
          </text>
          <text x={part.x} y={part.y - D / 2 + nameDrop + 15} textAnchor="middle" className="learn-block-kind">
            {clip(NODE_KIND_LABELS[kind].toLowerCase(), 16)}
          </text>
        </g>
      )}
      {flat ? (
        <g className="learn-tag-label">
          <rect x={part.x - tagHalf} y={part.y + H / 2 + 6} width={tagHalf * 2} height={22} rx={2} />
          <text x={part.x} y={part.y + H / 2 + 21.5} textAnchor="middle">
            {clip(name, 18)}
          </text>
        </g>
      ) : null}
      {copies > 1 ? (
        <g className="learn-copies">
          <rect x={part.x - W / 2 - 8} y={part.y - D - 21} width={34} height={21} rx={2} />
          <text x={part.x - W / 2 + 9} y={part.y - D - 5} textAnchor="middle">
            ×{copies}
          </text>
        </g>
      ) : null}
      {label ? (
        <g className="learn-note" data-tone={limit ? "hot" : permille !== null && permille >= 900 ? "warm" : "calm"}>
          <line x1={part.x} y1={noteY + 22} x2={part.x} y2={part.y - H / 2 - height - 1} />
          <circle cx={part.x} cy={part.y - H / 2 - height - 1} r={2.2} />
          <rect x={part.x - noteWidth / 2} y={noteY} width={noteWidth} height={22} rx={2} />
          <text x={part.x} y={noteY + 15.5} textAnchor="middle">
            {label}
          </text>
        </g>
      ) : null}
    </g>
  );
}

/** Quarter marks beside a part's right outer edge, so a meter reads like a gauge rather than a fill. */
function gauge(x: number, floor: number, depth: number): string {
  return [0.25, 0.5, 0.75]
    .map((share) => {
      const y = floor - depth * share;
      return `M ${f(x + 3)} ${f(y)} L ${f(x + (share === 0.5 ? 10 : 7))} ${f(y)}`;
    })
    .join(" ");
}

/**
 * A flat axonometric box: a hard footprint shadow, three face tones, a busy meter across the two front
 * faces, the inner edges as thin lines and the silhouette in ink.
 */
function Cube({ x, y, depth, paint, limit, meter }: { x: number; y: number; depth: number; paint: Paint; limit: boolean; meter: number | null }) {
  const l: Point = [x - W / 2, y];
  const b: Point = [x, y + H / 2];
  const rt: Point = [x + W / 2, y];
  const t: Point = [x, y - H / 2];
  const up = (point: Point, by = depth): Point => [point[0], point[1] - by];
  const level = meter === null ? 0 : meter * depth;
  const silhouette = poly([up(t), up(rt), rt, b, l, up(l)]);
  return (
    <g>
      <path d={poly(diamondPoints(x + 7, y + 5, W, H))} className="learn-footprint" />
      <path d={poly([l, b, up(b), up(l)])} style={face(paint, "left")} />
      <path d={poly([b, rt, up(rt), up(b)])} style={face(paint, "right")} />
      <path d={poly([up(t), up(rt), up(b), up(l)])} style={face(paint, "top")} />
      {level > 0 ? (
        <>
          <path d={poly([l, b, rt, up(rt, level), up(b, level), up(l, level)])} style={face(paint, "meter")} />
          {level < depth - 0.5 ? <path d={`M ${f(l[0])} ${f(l[1] - level)} L ${f(b[0])} ${f(b[1] - level)} L ${f(rt[0])} ${f(rt[1] - level)}`} className="learn-meter-line" /> : null}
        </>
      ) : null}
      {limit ? <path d={silhouette} fill="url(#learn-hatch)" className="learn-hatch" /> : null}
      {meter !== null && depth > D / 2 ? <path d={gauge(rt[0], rt[1], depth)} className="learn-gauge" /> : null}
      <path d={`M ${f(up(l)[0])} ${f(up(l)[1])} L ${f(up(b)[0])} ${f(up(b)[1])} L ${f(up(rt)[0])} ${f(up(rt)[1])} M ${f(b[0])} ${f(b[1])} L ${f(up(b)[0])} ${f(up(b)[1])}`} className="learn-edge-line" />
      <path d={silhouette} className="learn-outline" />
    </g>
  );
}

function BlockShape({ shape, paint, x, y, limit, meter }: { shape: Shape; paint: Paint; x: number; y: number; limit: boolean; meter: number | null }) {
  if (shape === "cylinder") {
    const rx = W / 2 - 4;
    const ry = H / 2 - 2;
    const level = meter === null ? 0 : meter * D;
    const band = (from: number, to: number) =>
      `M ${f(x - rx)} ${f(y - to)} L ${f(x - rx)} ${f(y - from)} A ${f(rx)} ${f(ry)} 0 0 0 ${f(x + rx)} ${f(y - from)} L ${f(x + rx)} ${f(y - to)} A ${f(rx)} ${f(ry)} 0 0 1 ${f(x - rx)} ${f(y - to)} Z`;
    const sideD = `M ${f(x - rx)} ${f(y - D)} L ${f(x - rx)} ${f(y)} A ${f(rx)} ${f(ry)} 0 0 0 ${f(x + rx)} ${f(y)} L ${f(x + rx)} ${f(y - D)} Z`;
    const rightD = `M ${f(x)} ${f(y - D + ry)} L ${f(x)} ${f(y + ry)} A ${f(rx)} ${f(ry)} 0 0 0 ${f(x + rx)} ${f(y)} L ${f(x + rx)} ${f(y - D)} A ${f(rx)} ${f(ry)} 0 0 1 ${f(x)} ${f(y - D + ry)} Z`;
    return (
      <g>
        <ellipse cx={x + 7} cy={y + 5} rx={rx} ry={ry} className="learn-footprint" />
        <path d={sideD} style={face(paint, "left")} />
        <path d={rightD} style={face(paint, "right")} />
        {level > 0 ? <path d={band(0, level)} style={face(paint, "meter")} /> : null}
        {level > 0 && level < D - 0.5 ? (
          <path d={`M ${f(x - rx)} ${f(y - level)} A ${f(rx)} ${f(ry)} 0 0 0 ${f(x + rx)} ${f(y - level)}`} className="learn-meter-line" />
        ) : null}
        <ellipse cx={x} cy={y - D} rx={rx} ry={ry} style={face(paint, "top")} />
        {limit ? <path d={sideD} fill="url(#learn-hatch)" className="learn-hatch" /> : null}
        {meter !== null ? <path d={gauge(x + rx, y, D)} className="learn-gauge" /> : null}
        <ellipse cx={x} cy={y - D} rx={rx - 12} ry={ry - 6} className="learn-edge-line" />
        <path d={sideD} className="learn-outline" />
        <ellipse cx={x} cy={y - D} rx={rx} ry={ry} className="learn-outline" />
      </g>
    );
  }
  if (shape === "slabs") {
    const slab = D / 3;
    return (
      <g>
        {[0, 1, 2].map((index) => (
          <g key={index} transform={`translate(0 ${String(-index * slab)})`}>
            <Cube x={x} y={y} depth={slab - 2} paint={paint} limit={limit} meter={meter === null ? null : Math.max(0, Math.min(1, meter * 3 - index))} />
          </g>
        ))}
      </g>
    );
  }
  if (shape === "laptop") {
    const s = 14;
    const baseY = y - s - 4;
    const kw = W - 40;
    const kh = H - 20;
    const back: Point = [x, baseY - kh / 2];
    const left: Point = [x - kw / 2, baseY];
    const lid = 34;
    const lineAt = (k: number, from: number, to: number) => {
      const ax = left[0] + (back[0] - left[0]) * from;
      const ay = left[1] + (back[1] - left[1]) * from - lid * k;
      const bx = left[0] + (back[0] - left[0]) * to;
      const by = left[1] + (back[1] - left[1]) * to - lid * k;
      return `M ${f(ax)} ${f(ay)} L ${f(bx)} ${f(by)}`;
    };
    return (
      <g>
        <Cube x={x} y={y} depth={s} paint={paint} limit={limit} meter={null} />
        <path d={poly(diamondPoints(x, baseY, kw, kh))} className="learn-laptop-base" />
        <path d={poly([left, back, [back[0], back[1] - lid], [left[0], left[1] - lid]])} className="learn-laptop-screen" />
        <path d={`${lineAt(0.72, 0.18, 0.7)} ${lineAt(0.55, 0.18, 0.82)} ${lineAt(0.38, 0.18, 0.55)}`} className="learn-laptop-scan" />
      </g>
    );
  }
  return <Cube x={x} y={y} depth={D} paint={paint} limit={limit} meter={meter} />;
}

function MovingLayer({ layout, motion, playback }: { layout: StageLayout; motion: Motion; playback: Playback }) {
  const t = usePlaybackTime(playback);
  const dots: { key: string; x: number; y: number; opacity: number }[] = [];
  for (let index = 0; index < motion.hops.length; index += 1) {
    const hop = motion.hops[index];
    if (hop === undefined || hop.startMs > t || hop.endMs <= t) continue;
    const progress = (t - hop.startMs) / Math.max(1, hop.endMs - hop.startMs);
    const travelled = hop.wire.length * progress;
    const [x, y] = atDistance(hop.wire, hop.reverse ? hop.wire.length - travelled : travelled);
    const opacity = Math.min(1, travelled / DOT_FADE, (hop.wire.length - travelled) / DOT_FADE);
    dots.push({ key: String(index), x, y, opacity: Math.max(0, opacity) });
  }
  return (
    <g aria-hidden="true" className="learn-moving">
      {[...layout.parts.values()].map((part) => {
        const { queue } = stateAt(motion.tracks.get(part.id), t);
        const ticks = Math.min(MAX_TICKS, queue);
        return (
          <g key={part.id}>
            {Array.from({ length: MAX_TICKS }, (_, index) => (
              <rect key={index} x={part.x - W / 2 - 10 - index * 8} y={part.y - 6} width={6} height={12} rx={1} className="learn-queue-tick" data-on={index < ticks} />
            ))}
            {queue > MAX_TICKS ? (
              <text x={part.x - W / 2 - 14 - MAX_TICKS * 8} y={part.y + 4} textAnchor="end" className="learn-queue-more">
                +{queue - MAX_TICKS}
              </text>
            ) : null}
          </g>
        );
      })}
      {dots.map((dot) => (
        <path key={dot.key} d={DOT_SHAPE} transform={`translate(${f(dot.x)} ${f(dot.y)})`} opacity={f(dot.opacity)} className="learn-dot" />
      ))}
      {motion.rejections
        .filter((mark) => mark.timeMs <= t && t < mark.timeMs + REJECT_SHOW_SIM_MS)
        .slice(0, 12)
        .map((mark, index) => {
          const part = layout.parts.get(mark.stationId);
          if (part === undefined) return null;
          const x = part.x + W / 2 + 4 + (index % 3) * 8;
          const y = part.y - H / 2 - D - 6 - Math.floor(index / 3) * 8;
          return (
            <path key={`${mark.stationId}-${String(mark.timeMs)}-${String(index)}`} d={`M ${x - 3} ${y - 3} L ${x + 3} ${y + 3} M ${x + 3} ${y - 3} L ${x - 3} ${y + 3}`} className="learn-reject" />
          );
        })}
    </g>
  );
}

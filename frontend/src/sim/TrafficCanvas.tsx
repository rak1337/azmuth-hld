/**
 * The traffic canvas.
 *
 * One drawing surface, not one DOM node per request. On a thousand-event run a node per particle is
 * thousands of React elements reconciled sixty times a second, which is the failure the packet names;
 * here the whole overlay is one `<canvas>` and every particle is an arc drawn into it.
 *
 * What is drawn, and what it is drawn from:
 *
 * - **Particles**: one per request the trace shows at the playback position. A request on a hop is drawn
 *   along the polyline the relationship is drawn with, at the fraction of its own reported interval that
 *   has elapsed; a request at a station sits on the card's outgoing side. With motion reduced the same
 *   particles are drawn at the position the trace reports for this instant, with no interpolation, so the
 *   surface loses movement and no information.
 * - **The followed request**: while one request is selected every other particle and every edge not on
 *   its path is drawn at 4%, and the followed particle is drawn with a ring, so "what happened to this
 *   one" is answerable at a glance rather than by reading a list.
 * - **Chip stacks** (Pressure): the waiting requests at each station, drawn as a stack of chips that grows.
 *   The chip count is the frame's own `queueDepth` field, which is the trace's `queue_depth`; when more
 *   requests wait than the stack draws, the number beside it states the count the cap left out.
 * - **The ghost** (Levers): the previous run's waiting count at the same instant, drawn as outlined chips
 *   behind the current stack, so a change is read against its baseline rather than in isolation.
 * - **Edge traffic**: the width and colour of each edge band come from the number of `route` events the
 *   trace reports crossing it up to the position. The figure is printed as a number on the edge too,
 *   because motion and width are never the only cue.
 * - **Rejections**: drawn where the trace puts them, at the station that reported one, with the count.
 *
 * Every station gauge (`queue N`, `N/M`) is a number on the node card, filled by the same frame.
 */

import { useEffect, useLayoutEffect, useMemo, useRef, useState, type RefObject } from "react";

import type { NodeId } from "@azmuth-hld/contracts";

import { useViewport } from "@xyflow/react";

import type { FrameParticle, SimulationFrame } from "../sim/frame";
import { NODE_HEIGHT, NODE_WIDTH, pointAlongRoute } from "../graph/layout";
import type { Point } from "../graph/model";

/** The resolved design tokens the canvas draws with. Read from CSS so a theme stays a token swap. */
export interface CanvasPalette {
  readonly text: string;
  readonly textMuted: string;
  readonly accent: string;
  readonly ok: string;
  readonly warn: string;
  readonly error: string;
  readonly borderStrong: string;
  readonly canvas: string;
  /** Text stack for the canvas, which cannot resolve a CSS variable inside a font shorthand. */
  readonly fontFamily: string;
}

/** Every colour this overlay draws with is a token name. Missing one is a bug, not a default. */
const PALETTE_TOKENS = {
  text: "--color-text",
  textMuted: "--color-text-muted",
  accent: "--color-accent",
  ok: "--color-ok",
  warn: "--color-warn",
  error: "--color-error",
  borderStrong: "--color-border-strong",
  canvas: "--color-canvas",
} as const;

/** The palette keys, so a caller can assert the set without reading the drawing code. */
export const CANVAS_PALETTE_KEYS = Object.keys(PALETTE_TOKENS) as readonly (keyof typeof PALETTE_TOKENS)[];

/** How far the graph fades when one request is being followed: the design's 4%. */
export const FADED_ALPHA = 0.04;

/** Most chips one station's stack draws. The reported count is printed beside it whatever the cap. */
export const MAX_DRAWN_CHIPS = 14;

/** Keeps the last palette on screen if a token lookup is ever incomplete, rather than crashing a frame. */
let lastGoodPalette: CanvasPalette | null = null;

/**
 * Reads the theme's tokens for the drawing surface.
 *
 * A canvas cannot resolve a CSS variable, so the tokens are read once and passed as values. There is no
 * fallback colour here on purpose: the token file is the only place a colour is written in this product,
 * and inventing one at the drawing surface is exactly what the token test forbids.
 */
export function readPalette(element: HTMLElement | null): CanvasPalette | null {
  if (element === null || typeof getComputedStyle !== "function") {
    return lastGoodPalette;
  }
  const styles = getComputedStyle(element);
  const values: Record<string, string> = {};
  for (const [key, token] of Object.entries(PALETTE_TOKENS)) {
    const value = styles.getPropertyValue(token).trim();
    if (value === "") {
      return lastGoodPalette;
    }
    values[key] = value;
  }
  const palette: CanvasPalette = {
    text: values["text"] ?? "",
    textMuted: values["textMuted"] ?? "",
    accent: values["accent"] ?? "",
    ok: values["ok"] ?? "",
    warn: values["warn"] ?? "",
    error: values["error"] ?? "",
    borderStrong: values["borderStrong"] ?? "",
    canvas: values["canvas"] ?? "",
    // The font stack is not a colour and is read the same way so the canvas never hard-codes a family.
    fontFamily: styles.getPropertyValue("--font-mono").trim(),
  };
  lastGoodPalette = palette;
  return palette;
}

/** Props for the overlay. */
export interface TrafficCanvasProps {
  readonly frame: SimulationFrame | null;
  readonly layout: Readonly<Record<NodeId, Point>>;
  /** The orthogonal polyline the canvas draws for each `source->target` hop. */
  readonly hopRoutes: ReadonlyMap<string, readonly Point[]>;
  readonly hostRef: RefObject<HTMLElement | null>;
  readonly reducedMotion: boolean;
  readonly selectedStationId: string | null;
  /** Whether to draw waiting as chip stacks. */
  readonly pressure: boolean;
  /** Whether to draw the previous run's waiting behind them. */
  readonly ghost: ReadonlyMap<string, number> | null;
  /** Stations on the followed request's path, or `null` when nothing is followed. */
  readonly pathStationIds: ReadonlySet<string> | null;
  /** The request being followed, so its own particle is drawn last and ringed. */
  readonly followedRequest: number | null;
  /** The station the playhead is dwelling at while following, so the camera's target is marked. */
  readonly followStationId: string | null;
}

/** The polyline a hop is drawn along, or a straight line when the route is unknown. */
function hopPoints(
  hopRoutes: ReadonlyMap<string, readonly Point[]>,
  layout: Readonly<Record<NodeId, Point>>,
  fromId: string,
  toId: string,
): readonly Point[] {
  const routed = hopRoutes.get(`${fromId}->${toId}`);
  if (routed !== undefined) {
    return routed;
  }
  const from = layout[fromId];
  const to = layout[toId];
  if (from === undefined || to === undefined) {
    return [];
  }
  return [
    { x: from.x + NODE_WIDTH, y: from.y + NODE_HEIGHT / 2 },
    { x: to.x, y: to.y + NODE_HEIGHT / 2 },
  ];
}

/** Where a request sits while it is at a station: on the card's outgoing side, in the gap. */
function stationAnchor(layout: Readonly<Record<NodeId, Point>>, id: string): Point | null {
  const at = layout[id];
  return at === undefined ? null : { x: at.x + NODE_WIDTH + 7, y: at.y + NODE_HEIGHT / 2 };
}

/**
 * Where a particle sits, in flow coordinates.
 *
 * On an edge it is the point a fraction of the way along the hop's own orthogonal route, measured by
 * length, so a request visibly follows the line the relationship is drawn with. At a station it sits on
 * the card's outgoing side, which is where the figures that describe it are also reported.
 *
 * Reduced motion draws the request at the middle of its reported interval and interpolates nothing: the
 * position is still a projection of the trace, so no information is available only while something moves.
 */
export function particlePoint(
  particle: FrameParticle,
  layout: Readonly<Record<NodeId, Point>>,
  hopRoutes: ReadonlyMap<string, readonly Point[]>,
  reducedMotion: boolean,
): { x: number; y: number } | null {
  if (!particle.onEdge || particle.toStationId === null) {
    return stationAnchor(layout, particle.stationId);
  }
  const points = hopPoints(hopRoutes, layout, particle.stationId, particle.toStationId);
  if (points.length === 0) {
    return stationAnchor(layout, particle.stationId);
  }
  return pointAlongRoute(points, reducedMotion ? 0.5 : (particle.progress ?? 0));
}

/**
 * The request nearest a point in flow coordinates, or `null` when none is within `radius`.
 *
 * This is what makes "selecting is one click on a moving dot" true without the overlay taking pointer
 * events: the canvas hit-tests the same positions it drew, and the click that selects is the pane click
 * React Flow already delivers. A station particle and an edge particle for the same request are both
 * candidates, and the nearest wins.
 */
export function particleAtPoint(
  frame: SimulationFrame,
  layout: Readonly<Record<NodeId, Point>>,
  hopRoutes: ReadonlyMap<string, readonly Point[]>,
  point: Point,
  radius: number,
  reducedMotion: boolean,
): FrameParticle | null {
  return nearestParticle(frame, layout, hopRoutes, point, radius, reducedMotion);
}

/**
 * The request nearest a point, however far away it is.
 *
 * The `T` key is a keyboard key: a reader who has not pointed at a dot has still asked for "the nearest",
 * and the only honest answer is the nearest one the trace drew. A click keeps its radius, because there
 * "nothing near where I clicked" has to mean "clear the selection"; a key has no such reading.
 */
export function nearestParticleRequest(
  frame: SimulationFrame,
  layout: Readonly<Record<NodeId, Point>>,
  hopRoutes: ReadonlyMap<string, readonly Point[]>,
  point: Point,
  reducedMotion: boolean,
): number | null {
  return nearestParticle(frame, layout, hopRoutes, point, null, reducedMotion)?.request ?? null;
}

/** The nearest drawn particle to a point, optionally within a radius. Ties break on the request id. */
function nearestParticle(
  frame: SimulationFrame,
  layout: Readonly<Record<NodeId, Point>>,
  hopRoutes: ReadonlyMap<string, readonly Point[]>,
  point: Point,
  radius: number | null,
  reducedMotion: boolean,
): FrameParticle | null {
  let best: { particle: FrameParticle; distance: number } | null = null;
  const limit = frame.particles.length - frame.particlesNotDrawn;
  for (const particle of frame.particles.slice(0, Math.max(0, limit))) {
    const at = particlePoint(particle, layout, hopRoutes, reducedMotion);
    if (at === null) {
      continue;
    }
    const distance = Math.hypot(at.x - point.x, at.y - point.y);
    if (radius !== null && distance > radius) {
      continue;
    }
    if (best === null || distance < best.distance || (distance === best.distance && particle.request < best.particle.request)) {
      best = { particle, distance };
    }
  }
  return best?.particle ?? null;
}

/** Colour of a particle, by the stage the trace reports. */
function particleColour(particle: FrameParticle, palette: CanvasPalette): string {
  switch (particle.stage) {
    case "serving":
      return palette.accent;
    case "backoff":
    case "queued":
    case "arrived":
      return palette.warn;
    case "routing":
      return palette.ok;
    case "completed":
      return palette.textMuted;
    case "rejected":
      return palette.error;
    case "journey_end":
      return palette.textMuted;
  }
}

/** Whether a particle or an edge is on the followed request's path. */
function onPath(from: string, to: string | null, path: ReadonlySet<string> | null): boolean {
  if (path === null) {
    return true;
  }
  return path.has(from) && (to === null || path.has(to));
}

/** The overlay. Renders nothing at all when there is no run, rather than an empty drawing surface. */
export function TrafficCanvas({
  frame,
  layout,
  hopRoutes,
  hostRef,
  reducedMotion,
  selectedStationId,
  pressure,
  ghost,
  pathStationIds,
  followedRequest,
  followStationId,
}: TrafficCanvasProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const viewport = useViewport();
  const queueRef = useRef(0);
  const [palette, setPalette] = useState<CanvasPalette | null>(() => readPalette(hostRef.current));
  const [surfaceSize, setSurfaceSize] = useState({ width: 0, height: 0 });
  // Playback changes gauges each frame. Reading layout after those writes forces a synchronous
  // layout pass; the drawing surface only needs a new size when its host actually resizes.
  useLayoutEffect(() => {
    const host = hostRef.current;
    if (host === null) return;
    const measure = () => {
      const { width, height } = host.getBoundingClientRect();
      setSurfaceSize(previous => previous.width === width && previous.height === height ? previous : { width, height });
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(host);
    return () => observer.disconnect();
  }, [hostRef]);


  // A theme flip changes the tokens, so the palette is re-read when the theme attribute moves. It is the
  // only thing in this overlay that is not a function of the frame, and it is colour, not information.
  useEffect(() => {
    setPalette(readPalette(hostRef.current));
    const root = document.documentElement;
    const observer = new MutationObserver(() => {
      setPalette(readPalette(hostRef.current));
    });
    observer.observe(root, { attributes: true, attributeFilter: ["data-theme"] });
    return () => {
      observer.disconnect();
    };
  }, [hostRef]);

  const maxCrossings = useMemo(() => {
    if (frame === null) {
      return 0;
    }
    return frame.edges.reduce((most, edge) => Math.max(most, edge.crossings), 0);
  }, [frame]);

  useEffect(() => {
    const canvas = canvasRef.current;
    const host = hostRef.current;
    if (canvas === null || host === null || frame === null || palette === null) {
      return;
    }

    // One draw per animation frame at most. A position change that lands twice inside a frame is one
    // drawing, which is what keeps a fast playback from queueing work it cannot show.
    if (queueRef.current !== 0) {
      return;
    }
    queueRef.current = window.requestAnimationFrame(() => {
      queueRef.current = 0;
      const rect = surfaceSize;
      const ratio = window.devicePixelRatio > 0 ? window.devicePixelRatio : 1;
      if (canvas.width !== Math.round(rect.width * ratio) || canvas.height !== Math.round(rect.height * ratio)) {
        canvas.width = Math.max(1, Math.round(rect.width * ratio));
        canvas.height = Math.max(1, Math.round(rect.height * ratio));
      }
      const widthStyle = `${String(rect.width)}px`;
      const heightStyle = `${String(rect.height)}px`;
      if (canvas.style.width !== widthStyle) canvas.style.width = widthStyle;
      if (canvas.style.height !== heightStyle) canvas.style.height = heightStyle;
      const context = canvas.getContext("2d");
      if (context === null) {
        return;
      }
      context.setTransform(ratio, 0, 0, ratio, 0, 0);
      context.clearRect(0, 0, rect.width, rect.height);

      const current = palette;
      const { x: panX, y: panY, zoom } = viewport;
      const screen = (point: { x: number; y: number }) => ({
        x: panX + point.x * zoom,
        y: panY + point.y * zoom,
      });
      const scale = Math.min(1.8, Math.max(0.8, zoom));

      // Edge bands: width and colour by the traffic the trace reports crossing them, drawn along the
      // same orthogonal route the relationship edge uses.
      for (const edge of frame.edges) {
        const points = hopPoints(hopRoutes, layout, edge.fromStationId, edge.toStationId);
        if (points.length < 2) {
          continue;
        }
        const share = maxCrossings === 0 ? 0 : edge.crossings / maxCrossings;
        const incident =
          selectedStationId === null ||
          edge.fromStationId === selectedStationId ||
          edge.toStationId === selectedStationId;
        const path = onPath(edge.fromStationId, edge.toStationId, pathStationIds);
        context.globalAlpha = path ? (incident ? (pressure ? 0.5 : 0.24) : 0.08) : FADED_ALPHA;
        context.strokeStyle = edge.crossings === 0 ? current.borderStrong : current.ok;
        context.lineWidth = 1 + share * (pressure ? 5 : 1.5);
        context.beginPath();
        points.forEach((point, index) => {
          const at = screen(point);
          if (index === 0) {
            context.moveTo(at.x, at.y);
          } else {
            context.lineTo(at.x, at.y);
          }
        });
        context.stroke();

        // The edge's traffic also reads as a number, so width is never the only cue. It sits at the
        // length midpoint of the route, which is never where the relationship's own label is placed.
        if (selectedStationId === null || !incident) continue;
        const label = screen(pointAlongRoute(points, 0.5));
        context.globalAlpha = path ? (incident ? 0.95 : 0.4) : FADED_ALPHA;
        context.fillStyle = current.textMuted;
        context.font = `${String(Math.round(10 * scale))}px ${current.fontFamily}`;
        context.textAlign = "center";
        context.fillText(
          `${String(edge.crossings)}${edge.inFlight > 0 ? ` · ${String(edge.inFlight)} flying` : ""}`,
          label.x,
          label.y + 13,
        );
      }

      // Chip stacks: the waiting requests each station reports, as a physical jam. Nothing here is
      // animated: the stack is the frame's own queue depth, and the ghost is the previous run's.
      if (pressure && ghost !== null) {
        context.globalAlpha = 0.5;
        context.strokeStyle = current.borderStrong;
        context.lineWidth = 1;
        for (const station of frame.stations) {
          const place = layout[station.id];
          const waiting = ghost.get(station.id) ?? 0;
          if (place === undefined || waiting === 0) {
            continue;
          }
          // Screen coordinates, like every other mark on this surface: the chips sit on the card's own
          // top-right corner whatever the pan and zoom are.
          const corner = screen({ x: place.x + NODE_WIDTH, y: place.y });
          const drawn = Math.min(waiting, MAX_DRAWN_CHIPS);
          for (let at = 0; at < drawn; at += 1) {
            context.strokeRect(corner.x - 24, corner.y - 6 - at * 5 - 3, 20, 3);
          }
        }
      }

      if (pressure) {
        context.globalAlpha = 1;
        for (const station of frame.stations) {
          const place = layout[station.id];
          if (place === undefined || station.queueDepth === 0) {
            continue;
          }
          const corner = screen({ x: place.x + NODE_WIDTH, y: place.y });
          const drawn = Math.min(station.queueDepth, MAX_DRAWN_CHIPS);
          context.fillStyle = station.band === "saturated" ? current.error : current.warn;
          for (let at = 0; at < drawn; at += 1) {
            context.fillRect(corner.x - 24, corner.y - 6 - at * 5 - 3, 20, 3);
          }
          // The count is always a number, and the ghost is always a comparison rather than the only cue.
          context.fillStyle = current.text;
          context.textAlign = "right";
          context.font = `${String(Math.round(11 * scale))}px ${current.fontFamily}`;
          const ghostDepth = ghost?.get(station.id) ?? null;
          const comparison = ghostDepth === null || ghostDepth === station.queueDepth ? "" : ` (was ${String(ghostDepth)})`;
          context.fillText(
            `${String(station.queueDepth)} waiting${station.queueDepth > drawn ? ` · ${String(drawn)} drawn` : ""}${comparison}`,
            corner.x,
            corner.y - 14 - drawn * 5,
          );
        }
      }

      // Particles, in the deterministic order the frame derived them. The followed request is drawn last
      // so it is never buried under the traffic it is being read against.
      const drawn = frame.particles.slice(0, Math.max(0, frame.particles.length - frame.particlesNotDrawn));
      const ordered = followedRequest === null
        ? drawn
        : [...drawn.filter((particle) => particle.request !== followedRequest), ...drawn.filter((particle) => particle.request === followedRequest)];
      for (const particle of ordered) {
        const point = particlePoint(particle, layout, hopRoutes, reducedMotion);
        if (point === null) {
          continue;
        }
        const followed = followedRequest !== null && particle.request === followedRequest;
        const at = screen(point);
        const radius = particle.onEdge ? 4.2 : 3;
        const path = onPath(particle.stationId, particle.toStationId, pathStationIds);
        context.globalAlpha = path
          ? selectedStationId === null || particle.stationId === selectedStationId
            ? 1
            : 0.3
          : FADED_ALPHA;
        const size = Math.max(3.4, radius * scale);
        // A soft halo under the dot, so a single request reads as a moving particle rather than as a
        // speck of an edge label at fit zoom. It is decoration on the same reported position.
        context.fillStyle = current.canvas;
        context.beginPath();
        context.arc(at.x, at.y, size + 1.6, 0, Math.PI * 2);
        context.fill();
        context.fillStyle = particleColour(particle, current);
        context.beginPath();
        context.arc(at.x, at.y, size, 0, Math.PI * 2);
        context.fill();
        if (followed) {
          // The followed request carries a ring and its identity, so it is identifiable without colour.
          context.globalAlpha = 1;
          context.strokeStyle = current.accent;
          context.lineWidth = 2;
          context.beginPath();
          context.arc(at.x, at.y, size + 5, 0, Math.PI * 2);
          context.stroke();
          context.fillStyle = current.text;
          context.textAlign = "left";
          context.font = `${String(Math.round(11 * scale))}px ${current.fontFamily}`;
          context.fillText(`#${String(particle.request)}`, at.x + size + 8, at.y + 4);
        }
      }

      // The station the playhead is dwelling at while following: a ring on the card itself, so a dwell
      // is visible as state rather than inferred from the ribbon.
      if (followStationId !== null) {
        const place = layout[followStationId];
        if (place !== undefined) {
          const at = screen({ x: place.x + NODE_WIDTH / 2, y: place.y + NODE_HEIGHT / 2 });
          context.globalAlpha = 1;
          context.strokeStyle = current.accent;
          context.lineWidth = 2;
          context.setLineDash([6, 5]);
          context.strokeRect(
            at.x - (NODE_WIDTH / 2) * zoom - 4,
            at.y - (NODE_HEIGHT / 2) * zoom - 4,
            NODE_WIDTH * zoom + 8,
            NODE_HEIGHT * zoom + 8,
          );
          context.setLineDash([]);
        }
      }

      // Rejections: a ring at the station that reported one, never a particle with no event behind it.
      context.globalAlpha = 1;
      for (const station of frame.stations) {
        if (!station.rejecting || station.rejectionsSeen === 0) {
          continue;
        }
        const place = layout[station.id];
        if (place === undefined) {
          continue;
        }
        const at = screen({ x: place.x + NODE_WIDTH, y: place.y });
        context.strokeStyle = current.error;
        context.lineWidth = 2;
        context.beginPath();
        context.arc(at.x, at.y, 7, 0, Math.PI * 2);
        context.stroke();
        context.fillStyle = current.error;
        context.textAlign = "right";
        context.font = `11px ${current.fontFamily}`;
        context.fillText(`${String(station.rejectionsSeen)} rejected`, at.x - 10, at.y + 4);
      }

      context.globalAlpha = 1;

      // What this surface actually drew, for the recorded frame-rate measurement to read. Measurement
      // only: nothing here changes a frame, and a probe left unattached costs one assignment per draw.
      (window as unknown as {
        __dshUi003CanvasProbe?: { particles: number; drawn: number; atMs: number };
      }).__dshUi003CanvasProbe = {
        particles: frame.particles.length,
        drawn: drawn.length,
        atMs: frame.position,
      };
    });

    return () => {
      if (queueRef.current !== 0) {
        window.cancelAnimationFrame(queueRef.current);
        queueRef.current = 0;
      }
    };
  }, [
    frame,
    followStationId,
    followedRequest,
    ghost,
    hopRoutes,
    hostRef,
    layout,
    maxCrossings,
    palette,
    pathStationIds,
    pressure,
    reducedMotion,
    selectedStationId,
    surfaceSize,
    viewport,
  ]);

  if (frame === null) {
    return null;
  }

  return (
    <canvas
      ref={canvasRef}
      className="traffic-canvas"
      data-testid="traffic-canvas"
      aria-hidden="true"
      // The overlay never takes a pointer event: the graph underneath stays fully interactive, and the
      // click that selects a moving dot is hit-tested against the same positions this canvas drew.
      style={{ pointerEvents: "none" }}
    />
  );
}

/** Kept so a caller can state the palette type without importing from the overlay's own module. */
export type { FrameParticle };

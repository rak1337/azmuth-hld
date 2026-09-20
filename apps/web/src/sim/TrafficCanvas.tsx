/**
 * The traffic canvas.
 *
 * One drawing surface, not one DOM node per request. On a thousand-event run a node per particle is
 * thousands of React elements reconciled sixty times a second, which is the failure the packet names;
 * here the whole overlay is one `<canvas>` and every particle is an arc drawn into it.
 *
 * What is drawn, and what it is drawn from:
 *
 * - **Particles**: one per request the trace shows in flight at the playback position, on the edge that
 *   request actually took. Its position along that edge is the fraction of its own reported interval
 *   that has elapsed. With motion reduced the same particles are drawn at the position the trace reports
 *   for this instant, with no interpolation, so the surface loses movement and no information.
 * - **Edge traffic**: the width and colour of each edge band come from the number of `route` events the
 *   trace reports crossing it up to the position. The figure is printed as a number on the edge too,
 *   because motion and width are never the only cue.
 * - **Rejections**: a rejection is drawn where the trace puts it, at the station that reported it, with
 *   the count beside it.
 *
 * Every station gauge (`queue N`, `N/M`) is a number on the node card, filled by the same frame.
 */

import { useEffect, useMemo, useRef, useState, type RefObject } from "react";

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

/** Colour of a particle, by the stage the trace reports. */
function particleColour(particle: FrameParticle, palette: CanvasPalette): string {
  switch (particle.stage) {
    case "serving":
      return palette.accent;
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

/** The overlay. Renders nothing at all when there is no run, rather than an empty drawing surface. */
export function TrafficCanvas({
  frame,
  layout,
  hopRoutes,
  hostRef,
  reducedMotion,
  selectedStationId,
}: TrafficCanvasProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const viewport = useViewport();
  const queueRef = useRef(0);
  const [palette, setPalette] = useState<CanvasPalette | null>(() => readPalette(hostRef.current));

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
      const rect = host.getBoundingClientRect();
      const ratio = window.devicePixelRatio > 0 ? window.devicePixelRatio : 1;
      if (canvas.width !== Math.round(rect.width * ratio) || canvas.height !== Math.round(rect.height * ratio)) {
        canvas.width = Math.max(1, Math.round(rect.width * ratio));
        canvas.height = Math.max(1, Math.round(rect.height * ratio));
      }
      canvas.style.width = `${String(rect.width)}px`;
      canvas.style.height = `${String(rect.height)}px`;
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
        context.globalAlpha = incident ? 0.5 : 0.16;
        context.strokeStyle = edge.crossings === 0 ? current.borderStrong : current.ok;
        context.lineWidth = Math.max(1, 1 + share * 5);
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
        const label = screen(pointAlongRoute(points, 0.5));
        context.globalAlpha = incident ? 0.95 : 0.4;
        context.fillStyle = current.textMuted;
        context.font = `${String(Math.round(10 * Math.min(1.4, Math.max(0.8, zoom))))}px ${current.fontFamily}`;
        context.textAlign = "center";
        context.fillText(
          `${String(edge.crossings)}${edge.inFlight > 0 ? ` · ${String(edge.inFlight)} flying` : ""}`,
          label.x,
          label.y + 13,
        );
      }

      // Particles, in the deterministic order the frame derived them.
      const drawn = frame.particles.slice(0, Math.max(0, frame.particles.length - frame.particlesNotDrawn));
      for (const particle of drawn) {
        const point = particlePoint(particle, layout, hopRoutes, reducedMotion);
        if (point === null) {
          continue;
        }
        const at = screen(point);
        const radius = particle.onEdge ? 4.2 : 3;
        context.globalAlpha = selectedStationId === null || particle.stationId === selectedStationId ? 1 : 0.3;
        const size = Math.max(3.4, radius * Math.min(1.8, Math.max(0.8, zoom)));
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
  }, [frame, hopRoutes, hostRef, layout, maxCrossings, palette, reducedMotion, selectedStationId, viewport]);

  if (frame === null) {
    return null;
  }

  return (
    <canvas
      ref={canvasRef}
      className="traffic-canvas"
      data-testid="traffic-canvas"
      aria-hidden="true"
      // The overlay never takes a pointer event: the graph underneath stays fully interactive.
      style={{ pointerEvents: "none" }}
    />
  );
}

/** Kept so a caller can state the palette type without importing from the overlay's own module. */
export type { FrameParticle };

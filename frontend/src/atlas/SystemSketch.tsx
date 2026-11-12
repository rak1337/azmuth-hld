/**
 * A small map of a real system.
 *
 * Drawn from the same graph and the same layout the canvas uses, so the picture on the card is the picture
 * the visitor is about to open and not an illustration of it.
 *
 * That layout is the canvas's full crossing search, too heavy for the page's main thread while the front door
 * paints and the visitor starts clicking. A card asks for its sketch once it is on screen; a worker works it
 * out, and the answer is kept for the rest of the visit.
 */

import { memo, useEffect, useRef, useState, type CSSProperties, type RefObject } from "react";
import type { Graph } from "@azmuth-hld/contracts";

import { NODE_HEIGHT, NODE_WIDTH } from "../graph/layout";
import { familyOf } from "../graph/families";
import { drawSketch, type Sketch } from "./sketch";

export interface SystemSketchProps {
  readonly graph: Graph;
  /** The hero draws itself in once, wire by wire; a card stays still. */
  readonly variant?: "card" | "hero";
}

const drawn = new WeakMap<Graph, Sketch>();
const pending = new WeakMap<Graph, Promise<Sketch>>();
let sketchWorker: Worker | null | undefined;
let nextJob = 0;
const waiting = new Map<number, { resolve: (sketch: Sketch) => void; reject: (error: Error) => void }>();

function worker(): Worker | null {
  if (sketchWorker !== undefined) return sketchWorker;
  if (typeof Worker !== "function") return (sketchWorker = null);
  try {
    sketchWorker = new Worker(new URL("./sketchWorker.ts", import.meta.url), { type: "module" });
  } catch {
    return (sketchWorker = null);
  }
  sketchWorker.onmessage = ({ data }: MessageEvent<{ id: number; sketch?: Sketch; error?: string }>) => {
    const job = waiting.get(data.id);
    waiting.delete(data.id);
    if (data.sketch !== undefined) job?.resolve(data.sketch);
    else job?.reject(new Error(data.error ?? "No sketch"));
  };
  return sketchWorker;
}

/** The sketch for a graph: from this visit's cache, the worker, or the page as a last resort. */
function requestSketch(graph: Graph): Promise<Sketch> {
  const known = pending.get(graph);
  if (known !== undefined) return known;
  const target = worker();
  const promise = (target === null
    ? Promise.resolve().then(() => drawSketch(graph))
    : new Promise<Sketch>((resolve, reject) => {
        const id = nextJob++;
        waiting.set(id, { resolve, reject });
        target.postMessage({ id, graph });
      }).catch(() => drawSketch(graph))
  ).then((sketch) => {
    drawn.set(graph, sketch);
    return sketch;
  });
  pending.set(graph, promise);
  return promise;
}

/** The sketch for this graph, asked for once its card is near the screen. */
function useSketch(graph: Graph, host: RefObject<SVGSVGElement | null>): Sketch | undefined {
  const [sketch, setSketch] = useState(() => drawn.get(graph));
  useEffect(() => {
    const cached = drawn.get(graph);
    if (cached !== undefined) {
      setSketch(cached);
      return;
    }
    let live = true;
    const ask = () => void requestSketch(graph).then((next) => { if (live) setSketch(next); });
    const element = host.current;
    if (element === null || typeof IntersectionObserver !== "function") {
      ask();
      return () => { live = false; };
    }
    const observer = new IntersectionObserver((entries) => {
      if (entries.some((entry) => entry.isIntersecting)) {
        observer.disconnect();
        ask();
      }
    }, { rootMargin: "200px" });
    observer.observe(element);
    return () => {
      live = false;
      observer.disconnect();
    };
  }, [graph, host]);
  return sketch;
}

export const SystemSketch = memo(function SystemSketch({ graph, variant = "card" }: SystemSketchProps) {
  const hero = variant === "hero";
  const host = useRef<SVGSVGElement>(null);
  const sketch = useSketch(graph, host);

  const className = hero ? "atlas-sketch atlas-sketch--hero" : "atlas-sketch";
  if (!hero) {
    return (
      <svg ref={host} className={className} viewBox={sketch?.box} preserveAspectRatio="xMidYMid meet" aria-hidden="true">
        {sketch === undefined ? null : <path className="atlas-sketch__line" d={sketch.wires} vectorEffect="non-scaling-stroke" />}
        {sketch?.boxes.map((box) => (
          <path key={box.family} className="atlas-sketch__node" d={box.d} style={{ fill: `var(--color-family-${box.family})` }} />
        ))}
      </svg>
    );
  }
  return (
    <svg ref={host} className={className} viewBox={sketch?.box} preserveAspectRatio="xMidYMid meet" aria-hidden="true">
      {sketch?.lines.map((line, index) => (
        <line
          key={line.id}
          className="atlas-sketch__line"
          x1={line.x1}
          y1={line.y1}
          x2={line.x2}
          y2={line.y2}
          pathLength={1}
          style={{ "--sketch-order": index } as CSSProperties}
        />
      ))}
      {sketch?.points.map((point, index) => (
        <rect
          key={point.id}
          className="atlas-sketch__node"
          x={point.x}
          y={point.y}
          width={NODE_WIDTH}
          height={NODE_HEIGHT}
          rx={18}
          style={{ fill: `var(--color-family-${familyOf(point.kind)})`, "--sketch-order": index } as CSSProperties}
        />
      ))}
    </svg>
  );
});

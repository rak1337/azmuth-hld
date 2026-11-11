/**
 * A small map of a real system.
 *
 * Drawn from the same graph and the same layout the canvas uses, so the picture on the card is the picture
 * the visitor is about to open and not an illustration of it.
 */

import { memo, useMemo, type CSSProperties } from "react";
import type { Graph } from "@azmuth-hld/contracts";

import { layeredLayout, NODE_HEIGHT, NODE_WIDTH } from "../graph/layout";
import { familyOf } from "../graph/families";

export interface SystemSketchProps {
  readonly graph: Graph;
  /** The hero draws itself in once, wire by wire; a card stays still. */
  readonly variant?: "card" | "hero";
}

export const SystemSketch = memo(function SystemSketch({ graph, variant = "card" }: SystemSketchProps) {
  const hero = variant === "hero";
  const sketch = useMemo(() => {
    const layout = layeredLayout(graph.nodes, graph.edges);
    const points = graph.nodes.flatMap((node) => {
      const point = layout[node.id];
      return point === undefined ? [] : [{ id: node.id, kind: node.kind, x: point.x, y: point.y }];
    });
    const minX = Math.min(...points.map((point) => point.x));
    const minY = Math.min(...points.map((point) => point.y));
    const maxX = Math.max(...points.map((point) => point.x + NODE_WIDTH));
    const maxY = Math.max(...points.map((point) => point.y + NODE_HEIGHT));
    const byId = new Map(points.map((point) => [point.id, point]));
    const lines = graph.edges.flatMap((edge) => {
      const from = byId.get(edge.source);
      const to = byId.get(edge.target);
      return from === undefined || to === undefined
        ? []
        : [{ id: edge.id, x1: from.x + NODE_WIDTH, y1: from.y + NODE_HEIGHT / 2, x2: to.x, y2: to.y + NODE_HEIGHT / 2 }];
    });
    return { points, lines, box: `${minX - 24} ${minY - 24} ${maxX - minX + 48} ${maxY - minY + 48}` };
  }, [graph]);

  return (
    <svg className={hero ? "atlas-sketch atlas-sketch--hero" : "atlas-sketch"} viewBox={sketch.box} preserveAspectRatio="xMidYMid meet" aria-hidden="true">
      {sketch.lines.map((line, index) => (
        <line
          key={line.id}
          className="atlas-sketch__line"
          x1={line.x1}
          y1={line.y1}
          x2={line.x2}
          y2={line.y2}
          {...(hero ? { pathLength: 1, style: { "--sketch-order": index } as CSSProperties } : { vectorEffect: "non-scaling-stroke" })}
        />
      ))}
      {sketch.points.map((point, index) => (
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

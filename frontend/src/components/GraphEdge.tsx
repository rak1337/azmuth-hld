import { useState } from "react";
/** Quiet relationship paths; labels appear only on the wire being inspected. */

import { BaseEdge, EdgeLabelRenderer, getSmoothStepPath, Position, useStore, type Edge, type EdgeProps } from "@xyflow/react";

import { orthogonalPath, orthogonalPoints, routeLabelPoint, type EdgeRoute } from "../graph/layout";

/** What a workbench edge carries: the geometry the route needs, and the relationship as text. */
export interface GraphEdgeRoute extends Record<string, unknown> {
  readonly route: EdgeRoute;
  readonly label: string;
  readonly focused?: boolean;
  /** Design keeps labels local to the inspected wire; Simulate retains focused-route labels. */
  readonly quietLabels?: boolean;
  /** Selection-only reading cue; pointer hover can reveal a quiet relationship. */
  readonly contextMuted?: boolean;
  /** Whether the edge is off the followed request's path, and is drawn at 4%. */
  readonly dimmed?: boolean;
}

/** Round drawing corners without changing the engine's shared orthogonal route. */
function drawingPath(points: readonly { x: number; y: number }[]): string {
  points = points.filter((point, index) => index === 0 || point.x !== points[index - 1]!.x || point.y !== points[index - 1]!.y);
  const first = points[0];
  if (first === undefined) return "";
  let path = `M ${first.x} ${first.y}`;
  for (let index = 1; index < points.length - 1; index += 1) {
    const before = points[index - 1]!, at = points[index]!, after = points[index + 1]!;
    const incoming = Math.hypot(at.x - before.x, at.y - before.y);
    const outgoing = Math.hypot(after.x - at.x, after.y - at.y);
    const radius = Math.min(10, incoming / 2, outgoing / 2);
    if (radius === 0) continue;
    const enter = { x: at.x - (at.x - before.x) * radius / incoming, y: at.y - (at.y - before.y) * radius / incoming };
    const leave = { x: at.x + (after.x - at.x) * radius / outgoing, y: at.y + (after.y - at.y) * radius / outgoing };
    path += ` L ${enter.x} ${enter.y} Q ${at.x} ${at.y} ${leave.x} ${leave.y}`;
  }
  const last = points[points.length - 1]!;
  return `${path} L ${last.x} ${last.y}`;
}

/** One relationship edge. */
export function GraphEdge({
  id,
  source,
  target,
  sourceX,
  sourceY,
  targetX,
  targetY,
  data,
  selected,
}: EdgeProps<Edge<GraphEdgeRoute>>) {
  const [hovered, setHovered] = useState(false);
  const dragging = useStore(state => state.nodeLookup.get(source)?.dragging === true || state.nodeLookup.get(target)?.dragging === true);
  const visible = selected || data?.focused === true || hovered;
  const showLabel = selected || hovered || (data?.quietLabels !== true && data?.focused === true);
  const route: EdgeRoute = data?.route ?? { usesChannel: false, channelY: sourceY, stub: 0 };
  const points = orthogonalPoints({ x: sourceX, y: sourceY }, { x: targetX, y: targetY }, route);
  const live = data?.quietLabels === true && dragging ? getSmoothStepPath({ sourceX, sourceY, targetX, targetY,
    sourcePosition: Position.Right, targetPosition: Position.Left, borderRadius: 10, offset: 24 }) : null;
  const path = live?.[0] ?? (data?.quietLabels === true ? drawingPath(points) : orthogonalPath(points));
  const label = live === null ? routeLabelPoint(points) : { x: live[1], y: live[2] };

  return (
    <g
      className="graph-edge__content"
      data-context-muted={data?.contextMuted === true && !hovered ? "true" : undefined}
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
    >
      {data?.quietLabels === true ? <path className="graph-edge__halo" d={path} aria-hidden="true" /> : null}
      <BaseEdge
        id={id}
        path={path}
        className="graph-edge__path"
        data-selected={visible ? "true" : undefined}
        data-dimmed={data?.dimmed === true ? "true" : undefined}
        markerEnd="url(#azmuth-hld-arrow)"
      />
      {showLabel ? <EdgeLabelRenderer>
        <div
          className="graph-edge__label"
          data-selected={visible ? "true" : undefined}
          data-dimmed={data?.dimmed === true ? "true" : undefined}
          data-relationship={data?.label ?? ""}
          style={{ transform: `translate(-50%, -50%) translate(${String(label.x)}px, ${String(label.y)}px)` }}
        >
          {data?.label ?? ""}
        </div>
      </EdgeLabelRenderer> : null}
    </g>
  );
}

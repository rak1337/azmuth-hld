/**
 * The relationship edge.
 *
 * The relationship is always rendered as text on the edge, because a system graph whose relationships
 * are only implied by a line is not readable.
 *
 * The path is orthogonal and is built by `graph/layout.ts`, the same function the layout's no-crossing
 * test asserts against: it leaves the source's right side, enters the target's left side, and crosses
 * any tier it spans inside a channel between two card rows. The arrow head is drawn with
 * `context-stroke`, so it takes the path's token colour instead of a colour literal in TSX.
 *
 * The label sits on the longest segment of that path, offset a few pixels clear of the line, so it can
 * never float unattached in the canvas.
 */

import { BaseEdge, EdgeLabelRenderer, type Edge, type EdgeProps } from "@xyflow/react";

import { orthogonalPath, orthogonalPoints, routeLabelPoint, type EdgeRoute } from "../graph/layout";

/** What a workbench edge carries: the geometry the route needs, and the relationship as text. */
export interface GraphEdgeRoute extends Record<string, unknown> {
  readonly route: EdgeRoute;
  readonly label: string;
  /** Whether the edge is off the followed request's path, and is drawn at 4%. */
  readonly dimmed?: boolean;
}

/** One relationship edge. */
export function GraphEdge({
  id,
  sourceX,
  sourceY,
  targetX,
  targetY,
  data,
  selected,
}: EdgeProps<Edge<GraphEdgeRoute>>) {
  const route: EdgeRoute = data?.route ?? { usesChannel: false, channelY: sourceY, stub: 0 };
  const points = orthogonalPoints({ x: sourceX, y: sourceY }, { x: targetX, y: targetY }, route);
  const path = orthogonalPath(points);
  const label = routeLabelPoint(points);

  return (
    <>
      <BaseEdge
        id={id}
        path={path}
        className="graph-edge__path"
        data-selected={selected ? "true" : undefined}
        data-dimmed={data?.dimmed === true ? "true" : undefined}
        markerEnd="url(#azmuth-hld-arrow)"
      />
      <EdgeLabelRenderer>
        <div
          className="graph-edge__label"
          data-selected={selected ? "true" : undefined}
          data-dimmed={data?.dimmed === true ? "true" : undefined}
          data-relationship={data?.label ?? ""}
          style={{ transform: `translate(-50%, -50%) translate(${String(label.x)}px, ${String(label.y)}px)` }}
        >
          {data?.label ?? ""}
        </div>
      </EdgeLabelRenderer>
    </>
  );
}

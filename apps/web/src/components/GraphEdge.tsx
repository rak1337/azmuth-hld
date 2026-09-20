/**
 * The relationship edge.
 *
 * The relationship is always rendered as text on the edge, because a system graph whose relationships
 * are only implied by a line is not readable. The arrow head is drawn with `context-stroke`, so it takes
 * the path's token colour instead of a colour literal in TSX.
 */

import { BaseEdge, EdgeLabelRenderer, getSmoothStepPath, type EdgeProps } from "@xyflow/react";

/** One relationship edge. */
export function GraphEdge({
  id,
  sourceX,
  sourceY,
  targetX,
  targetY,
  sourcePosition,
  targetPosition,
  label,
  selected,
}: EdgeProps) {
  const [path, labelX, labelY] = getSmoothStepPath({
    sourceX,
    sourceY,
    sourcePosition,
    targetX,
    targetY,
    targetPosition,
    borderRadius: 12,
  });

  return (
    <>
      <BaseEdge
        id={id}
        path={path}
        className="graph-edge__path"
        data-selected={selected ? "true" : undefined}
        markerEnd="url(#azmuth-hld-arrow)"
      />
      <EdgeLabelRenderer>
        <div
          className="graph-edge__label"
          data-selected={selected ? "true" : undefined}
          style={{ transform: `translate(-50%, -50%) translate(${String(labelX)}px, ${String(labelY)}px)` }}
        >
          {label}
        </div>
      </EdgeLabelRenderer>
    </>
  );
}

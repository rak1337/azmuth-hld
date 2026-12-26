import { useReactFlow } from "@xyflow/react";
import { useEffect, useRef } from "react";

import type { NodeId } from "@azmuth-hld/contracts";

import { NODE_HEIGHT, NODE_WIDTH } from "../../graph/layout";
import type { Point } from "../../graph/model";

/**
 * Moves the view to a station, once per change.
 *
 * The camera follows the *hop*, not the frame: this effect depends on the station the playhead is
 * dwelling at, so a React state change happens when the followed request moves on and never per frame.
 */
export function CameraFollow({ stationId, layout }: { readonly stationId: string | null; readonly layout: Readonly<Record<NodeId, Point>> }) {
  const instance = useReactFlow();
  const lastRef = useRef<string | null>(null);
  useEffect(() => {
    if (stationId === null) {
      lastRef.current = null;
      return;
    }
    if (lastRef.current === stationId) {
      return;
    }
    const at = layout[stationId];
    if (at === undefined) {
      return;
    }
    lastRef.current = stationId;
    void instance.setCenter(at.x + NODE_WIDTH / 2, at.y + NODE_HEIGHT / 2, { zoom: 1, duration: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? 0 : 150 });
  }, [instance, layout, stationId]);
  return null;
}

import { useMemo, type RefObject } from "react";

import type { NodeId } from "@azmuth-hld/contracts";

import type { Point } from "../../graph/model";
import { recentHandoffs } from "../../sim/frame";
import { useSimulation, useSimulationFrame } from "../../sim/SimulationProvider";
import { TrafficCanvas } from "../../sim/TrafficCanvas";
import type { CanvasTraffic } from "../Canvas";

/** Wall-clock milliseconds a reported handoff stays visible as a pulse along its wire. */
const HANDOFF_PULSE_MS = 700;

/**
 * The particle overlay at the playhead.
 *
 * This is the canvas's only subscriber to the frame. It re-renders on every animation frame while a run
 * plays, and the canvas around it, which owns the React Flow instance, does not.
 */
export function LiveTraffic({
  traffic,
  layout,
  hopRoutes,
  hostRef,
}: {
  readonly traffic: CanvasTraffic;
  readonly layout: Readonly<Record<NodeId, Point>>;
  readonly hopRoutes: ReadonlyMap<string, readonly Point[]>;
  readonly hostRef: RefObject<HTMLElement | null>;
}) {
  const { frameIndex, state } = useSimulation();
  const { frame, position } = useSimulationFrame();
  // A handoff stays visible for this long on screen, whatever the playback speed, so the wires read as busy.
  const handoffWindowMs = HANDOFF_PULSE_MS * state.speed;
  const handoffs = useMemo(
    () => (frameIndex === null || traffic.reducedMotion ? [] : recentHandoffs(frameIndex, position, handoffWindowMs)),
    [frameIndex, traffic.reducedMotion, position, handoffWindowMs],
  );
  return (
    <TrafficCanvas
      frame={frame}
      layout={layout}
      hopRoutes={hopRoutes}
      hostRef={hostRef}
      reducedMotion={traffic.reducedMotion}
      selectedStationId={traffic.selectedStationId}
      pressure={traffic.pressure}
      pathStationIds={traffic.pathStationIds}
      followedRequest={traffic.followedRequest}
      followStationId={traffic.followStationId}
      handoffs={handoffs}
    />
  );
}

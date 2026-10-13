import type { FrameStation } from "./frame";

/** Instantaneous queued pressure is distinct from a whole-run utilisation figure. */
export function liveBand(station: FrameStation): "idle" | "busy" | "saturated" | "unknown" {
  if (station.lowerBound && station.stateSequence < 0) return "unknown";
  if (station.servers === 0) {
    return "idle";
  }
  if (station.busyServers >= station.servers && station.queueDepth > 0) {
    return "saturated";
  }
  if (station.busyServers > 0 || station.queueDepth > 0) {
    return "busy";
  }
  return "idle";
}

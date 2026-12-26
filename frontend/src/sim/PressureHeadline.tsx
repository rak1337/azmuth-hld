/** Show playhead state separately from aggregate utilisation and capacity trials. */

import { Badge, Icon } from "@azmuth-hld/ui";

import { useSimulation, useSimulationFrame } from "./SimulationProvider";
import { pressureConstraint } from "./pressure";
import { sweepLeavesOut } from "./runInputs";

/** The sentence, and the evidence under it. Renders nothing when there is no run to be constrained. */
export function PressureHeadline() {
  const { report, frameIndex, capacity, capacityPhase, runSweep, state, settings } = useSimulation();
  const { frame } = useSimulationFrame();
  const leftOut = settings.workloads?.length ? null : sweepLeavesOut(settings);
  const constraint = pressureConstraint({
    report,
    index: frameIndex,
    capacity,
    position: frame?.position ?? 0,
  });

  if (constraint === null) {
    return (
      <div className="pressure" data-testid="pressure">
        <p className="pressure__headline pressure__headline--none">
          No station reports capacity in this run, so the engine names no bottleneck. A pass-through
          component has no servers and therefore no utilisation.
        </p>
      </div>
    );
  }

  return (
    <div className="pressure" data-testid="pressure" data-station={constraint.stationId}>
      <p className="pressure__headline" data-testid="pressure-headline">
        {constraint.headline}
      </p>
      <ul className="pressure__evidence" data-testid="pressure-evidence">
        {constraint.evidence.map((entry) => (
          <li key={entry.id} className="pressure__line" data-testid={`pressure-${entry.id}`}>
            <Icon name={entry.projection ? "info" : "check"} size={13} />
            <span>{entry.text}</span>
            {entry.source === "projection" ? (
              <Badge tone="warn">projection</Badge>
            ) : entry.source === "reported" ? (
              <Badge tone="ok">reported</Badge>
            ) : (
              <Badge tone="neutral">unavailable</Badge>
            )}
          </li>
        ))}
      </ul>
      <p className="pressure__source ui-tabular" data-testid="pressure-source">
        {constraint.source === "capacity"
          ? `from the capacity response: the binding station is ${constraint.stationId}${constraint.thresholdPermille === null ? "" : ` at the ${String(constraint.thresholdPermille)} ‰ threshold this sweep declared`}`
          : "no capacity response yet, so the name is this run's own most-utilised station"}
        {capacityPhase === "running" ? " · sweeping the load now" : ""}
        {capacityPhase === "unreachable" || capacityPhase === "refused" ? " · the sweep did not answer" : ""}
        <button
          type="button"
          className="pressure__sweep"
          data-testid="pressure-sweep"
          disabled={capacityPhase === "running" || state.phase !== "completed"}
          onClick={runSweep}
        >
          {capacityPhase === "running" ? "Sweeping…" : "Sweep the load"}
        </button>
      </p>
      {leftOut === null ? null : <p className="pressure__source" data-testid="sweep-leaves-out">{leftOut}</p>}
    </div>
  );
}

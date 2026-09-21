/**
 * The Pressure headline.
 *
 * One sentence in the largest type on the screen names the single binding constraint, and three one-line
 * pieces of evidence sit under it. Nothing is a table, nothing is a panel, and the third line — what would
 * not help — is the one the user asked for and no other tool here answers.
 *
 * Everything is derived by `sim/pressure.ts` from the capacity response and the trace; this component only
 * decides how it reads. A projection is labelled a projection in the words, not by a colour, so the
 * distinction survives a greyscale screenshot.
 */

import { Badge, Icon } from "@azmuth-hld/ui";

import { useSimulation } from "./SimulationProvider";
import { pressureConstraint } from "./pressure";

/** The sentence, and the evidence under it. Renders nothing when there is no run to be constrained. */
export function PressureHeadline() {
  const { report, frameIndex, frame, capacity, capacityPhase, runSweep, state } = useSimulation();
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
              <Badge tone="neutral">not modelled</Badge>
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
    </div>
  );
}

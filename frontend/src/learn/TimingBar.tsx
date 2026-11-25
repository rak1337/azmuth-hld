/**
 * Where a finished request's time went, on average, as one ruler over the stage: a bar split by phase in
 * proportion to the time each took, the total beside it, and a key with every phase's milliseconds. A
 * phase with no time still gets its key entry, so "0 ms waiting" is said rather than hidden.
 */

import { count } from "../atlas/stressRun";
import { PHASES, type Reading } from "./reading";

const ms = (value: number) => `${count(Math.round(value))} ms`;

export function TimingBar({ reading }: { readonly reading: Reading | null }) {
  const phases = reading?.phases ?? null;
  const total = phases === null ? 0 : phases.network + phases.waiting + phases.working;
  return (
    <section className="learn-timing" aria-label="Where an average finished request's time goes" data-testid="learn-timing">
      <p className="learn-timing__head">
        <span>Average request</span>
        <b data-testid="learn-timing-total">{phases === null ? "nothing finished" : ms(total)}</b>
      </p>
      <span className="learn-timing__bar" aria-hidden="true">
        {phases !== null && total > 0
          ? PHASES.map((phase) =>
              phases[phase.id] > 0 ? (
                <span key={phase.id} data-phase={phase.id} style={{ width: `${String((phases[phase.id] / total) * 100)}%` }} />
              ) : null,
            )
          : null}
      </span>
      <dl className="learn-timing__key">
        {PHASES.map((phase) => (
          <div key={phase.id} data-phase={phase.id} title={phase.hint}>
            <dt>
              <span className="learn-timing__swatch" aria-hidden="true" />
              {phase.label}
            </dt>
            <dd data-testid={`learn-timing-${phase.id}`}>{phases === null ? "–" : ms(phases[phase.id])}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}

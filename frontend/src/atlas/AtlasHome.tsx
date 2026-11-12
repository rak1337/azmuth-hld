/**
 * The front door: what a visitor sees before there is anything on the canvas.
 *
 * It answers "what is this" by doing it: the hero is a live stress test on a reference system, and the
 * questions below open systems through the same validated path as any other document, so nothing here can
 * load something the engine would refuse.
 */

import { memo, type CSSProperties } from "react";

import { Icon } from "@azmuth-hld/ui";

import { JOURNEYS, type AtlasSystem, type Journey } from "./journeys";
import { StressTest } from "./StressTest";

export interface AtlasHomeProps {
  readonly onJourney: (journey: Journey) => void;
  readonly onOpenSystem: (system: AtlasSystem) => void;
  readonly onAddComponents: () => void;
  readonly onBrowseExamples: () => void;
  readonly onOpenSaved: () => void;
}

/** Memoised: the workbench re-renders on every bar and drawer change, and the front door depends on none of it. */
export const AtlasHome = memo(function AtlasHome({ onJourney, onOpenSystem, onAddComponents, onBrowseExamples, onOpenSaved }: AtlasHomeProps) {
  return (
    <div className="atlas" data-testid="atlas-home">
      <section className="atlas__hero" aria-labelledby="first-run-title">
        <div className="atlas__hero-copy">
          <p className="atlas__eyebrow">A system design workbench</p>
          <h2 id="first-run-title" className="first-run__title atlas__title">Pick a system and see what breaks first.</h2>
          <p className="first-run__body atlas__lede">
            Turn up the traffic. The simulation engine runs right here in your browser and shows which part gives
            way, and why.
          </p>
        </div>
        <StressTest onOpenRun={onJourney} onEditSystem={onOpenSystem} />
      </section>

      <section className="atlas__section" aria-labelledby="atlas-journeys">
        <h3 id="atlas-journeys" className="atlas__heading">Or start with a question</h3>
        <ol className="atlas__journeys">
          {JOURNEYS.map((journey, index) => (
            <li key={journey.id} style={{ "--atlas-order": index } as CSSProperties}>
              <button type="button" className="atlas-journey" data-testid={`journey-${journey.id}`} onClick={() => onJourney(journey)}>
                <span className="atlas-journey__number ui-tabular" aria-hidden="true">{String(index + 1).padStart(2, "0")}</span>
                <span className="atlas-journey__text">
                  <strong>{journey.question}</strong>
                  <span>{journey.detail}</span>
                </span>
                <small>{journey.system.label}<Icon name="chevronRight" size={14} /></small>
              </button>
            </li>
          ))}
        </ol>
      </section>

      <section className="atlas__section atlas__own" aria-labelledby="atlas-own">
        <h3 id="atlas-own" className="atlas__heading">Or start your own</h3>
        <div className="first-run__actions atlas__actions">
          <button type="button" className="start-choice" onClick={onAddComponents}>
            <Icon name="plus" size={16} />
            <span><strong>Add components</strong></span>
          </button>
          <button type="button" className="start-choice" onClick={onOpenSaved}>
            <Icon name="folder" size={16} />
            <span><strong>Open saved system</strong></span>
          </button>
          <button type="button" className="start-choice" data-testid="load-example" onClick={onBrowseExamples}>
            <Icon name="list" size={16} />
            <span><strong>Examples list</strong></span>
          </button>
        </div>
      </section>
    </div>
  );
});

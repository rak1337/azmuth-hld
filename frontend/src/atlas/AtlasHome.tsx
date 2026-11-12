/**
 * The front door: what a visitor sees before there is anything on the canvas.
 *
 * It answers "what is this and what can I do here" with things to do. Every card opens a real system
 * through the same validated path as any other document, so nothing here can load something the engine
 * would refuse.
 */

import { memo, type CSSProperties } from "react";

import { Icon } from "@azmuth-hld/ui";

import { SystemSketch } from "./SystemSketch";
import { ATLAS_SYSTEMS, JOURNEYS, type AtlasSystem, type Journey } from "./journeys";

export interface AtlasHomeProps {
  readonly onJourney: (journey: Journey) => void;
  readonly onOpenSystem: (system: AtlasSystem) => void;
  readonly onAddComponents: () => void;
  readonly onBrowseExamples: () => void;
  readonly onOpenSaved: () => void;
}

/** A large reference system for the hero, so the first thing drawn has some depth to wander into. */
const HERO_SYSTEM: AtlasSystem | undefined = ATLAS_SYSTEMS.find((system) => system.label === "LLM chat product") ?? ATLAS_SYSTEMS[0];

/** Memoised: the workbench re-renders on every bar and drawer change, and the front door depends on none of it. */
export const AtlasHome = memo(function AtlasHome({ onJourney, onOpenSystem, onAddComponents, onBrowseExamples, onOpenSaved }: AtlasHomeProps) {
  return (
    <div className="atlas" data-testid="atlas-home">
      <section className="atlas__hero" aria-labelledby="first-run-title">
        <div className="atlas__hero-copy">
          <p className="atlas__eyebrow">A system design workbench</p>
          <h2 id="first-run-title" className="first-run__title atlas__title">Pick a system and see what breaks first.</h2>
          <p className="first-run__body atlas__lede">
            Azmuth lets you draw how software fits together, send it traffic and watch what happens. It runs entirely
            in your browser. Results come from a teaching model built on the assumptions you can see and change.
          </p>
          <ol className="atlas__steps" aria-label="How it works">
            <li>Draw the parts</li>
            <li>Send it traffic</li>
            <li>Watch where it bends</li>
          </ol>
        </div>
        {HERO_SYSTEM === undefined ? null : (
          <figure className="atlas__hero-art">
            <SystemSketch graph={HERO_SYSTEM.graph} variant="hero" />
            <figcaption className="atlas__hero-caption">{`${HERO_SYSTEM.label}, drawn from its graph`}</figcaption>
          </figure>
        )}
      </section>

      <section className="atlas__section" aria-labelledby="atlas-journeys">
        <h3 id="atlas-journeys" className="atlas__heading">Start with a question</h3>
        <ul className="atlas__journeys">
          {JOURNEYS.map((journey, index) => (
            <li key={journey.id} style={{ "--atlas-order": index } as CSSProperties}>
              <button type="button" className="atlas-journey" data-testid={`journey-${journey.id}`} onClick={() => onJourney(journey)}>
                <strong>{journey.question}</strong>
                <span>{journey.detail}</span>
                <small>{journey.system.label}<Icon name="chevronRight" size={14} /></small>
              </button>
            </li>
          ))}
        </ul>
      </section>

      <section className="atlas__section" aria-labelledby="atlas-systems">
        <h3 id="atlas-systems" className="atlas__heading">Or wander through a system</h3>
        <ul className="atlas__systems">
          {ATLAS_SYSTEMS.map((system, index) => (
            <li key={system.id} style={{ "--atlas-order": index + JOURNEYS.length } as CSSProperties}>
              <button type="button" className="atlas-system" data-testid={`atlas-${system.id}`} onClick={() => onOpenSystem(system)}>
                <SystemSketch graph={system.graph} />
                <strong>{system.label}</strong>
                <span>{system.blurb}</span>
                <small>{system.lookFor}</small>
              </button>
            </li>
          ))}
        </ul>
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

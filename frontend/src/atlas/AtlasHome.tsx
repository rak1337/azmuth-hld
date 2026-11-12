/**
 * The front door: what a visitor sees before there is anything on the canvas.
 *
 * It answers "what is this" by doing it: the page is a napkin with a live stress test of a reference system
 * sketched on it, and the questions below open systems through the same validated path as any other
 * document, so nothing here can load something the engine would refuse.
 *
 * The napkin is the one surface that is not dark-only. Its paper is chosen in Appearance (System, Light or
 * Dark) and follows the device while that is left on System.
 */

import "@fontsource-variable/caveat";

import { memo, useEffect, useState, type CSSProperties } from "react";

import { Icon } from "@azmuth-hld/ui";

import { APPEARANCE_EVENT, readAppearance, type Appearance, type PaperId } from "../theme";

import { JOURNEYS, type AtlasSystem, type Journey } from "./journeys";
import { StressTest } from "./StressTest";

type Paper = "light" | "dark";

function systemPaper(): Paper {
  return typeof window.matchMedia === "function" && window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
}

/** The paper chosen in Appearance, or the system's while that is set to follow the device; both kept current. */
function usePaper(): Paper {
  const [chosen, setChosen] = useState<PaperId>(() => readAppearance().paper);
  const [system, setSystem] = useState<Paper>(systemPaper);
  useEffect(() => {
    const onAppearance = (event: Event) => { setChosen((event as CustomEvent<Appearance>).detail.paper); };
    window.addEventListener(APPEARANCE_EVENT, onAppearance);
    if (typeof window.matchMedia !== "function") return () => { window.removeEventListener(APPEARANCE_EVENT, onAppearance); };
    const query = window.matchMedia("(prefers-color-scheme: dark)");
    const follow = () => { setSystem(query.matches ? "dark" : "light"); };
    query.addEventListener("change", follow);
    return () => {
      window.removeEventListener(APPEARANCE_EVENT, onAppearance);
      query.removeEventListener("change", follow);
    };
  }, []);
  return chosen === "system" ? system : chosen;
}

export interface AtlasHomeProps {
  readonly onJourney: (journey: Journey) => void;
  readonly onOpenSystem: (system: AtlasSystem) => void;
  readonly onAddComponents: () => void;
  readonly onBrowseExamples: () => void;
  readonly onOpenSaved: () => void;
}

/** Memoised: the workbench re-renders on every bar and drawer change, and the front door depends on none of it. */
export const AtlasHome = memo(function AtlasHome({ onJourney, onOpenSystem, onAddComponents, onBrowseExamples, onOpenSaved }: AtlasHomeProps) {
  const paper = usePaper();
  return (
    <div className="napkin" data-paper={paper} data-testid="atlas-home">
      <div className="napkin__page">
        <div className="napkin__coffee" aria-hidden="true" />
        <header className="napkin__top">
          <p className="napkin__eyebrow">sketch a system, then stress it</p>
        </header>

        <StressTest onOpenRun={onJourney} onEditSystem={onOpenSystem} />

        <section className="napkin__section" aria-labelledby="atlas-journeys">
          <h3 id="atlas-journeys" className="napkin__heading">or start with a question…</h3>
          <ol className="napkin__journeys">
            {JOURNEYS.map((journey, index) => (
              <li key={journey.id} style={{ "--atlas-order": index } as CSSProperties}>
                <button type="button" className="napkin-journey" data-testid={`journey-${journey.id}`} onClick={() => { onJourney(journey); }}>
                  <span className="napkin-journey__number" aria-hidden="true">{index + 1}.</span>
                  <span className="napkin-journey__text">
                    <strong>{journey.question}</strong>
                    <span>{journey.detail}</span>
                    <small>{journey.system.label} →</small>
                  </span>
                </button>
              </li>
            ))}
          </ol>
        </section>

        <section className="napkin__section" aria-labelledby="atlas-own">
          <h3 id="atlas-own" className="napkin__heading">…or start your own</h3>
          <div className="first-run__actions napkin__actions">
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
    </div>
  );
});

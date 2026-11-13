/**
 * The front door: what a visitor sees before there is anything on the canvas.
 *
 * It answers "what is this" by doing it: a system written in a few lines is drawn as a small sky and
 * stress-tested live as it is typed, with the engine's own requests flying through it. The examples fill the
 * console with real reference systems, and the questions below open systems through the same validated path
 * as any other document, so nothing here can load something the engine would refuse.
 *
 * It wears the active palette like the rest of the workbench: every colour, face and backdrop is a token.
 */

import { memo, useCallback, useEffect, useMemo, useState, type CSSProperties } from "react";

import { Icon } from "@azmuth-hld/ui";

import { notationFor, parseNotation } from "../graph/notation";

import { ATLAS_SYSTEMS, JOURNEYS, type AtlasSystem, type Journey } from "./journeys";
import { NotationPad, type PadExample } from "./NotationPad";
import { StressTest } from "./StressTest";

/** Long enough that a word being typed is not drawn letter by letter, short enough to feel live. */
const SETTLE_MS = 320;

/** Each reference system as the pad writes it, worked out once. */
const EXAMPLES: readonly (PadExample & { readonly system: AtlasSystem; readonly text: string })[] = ATLAS_SYSTEMS.map((system) => ({
  id: system.id,
  label: system.label.replace(/ example$/, ""),
  system,
  text: notationFor(system.graph),
}));
const FIRST_EXAMPLE = EXAMPLES[0] as (typeof EXAMPLES)[number];

/** A short, stable name for a piece of text, so the same sketch is the same run. */
function textKey(text: string): string {
  let hash = 5381;
  for (let index = 0; index < text.length; index += 1) hash = (hash * 33) ^ text.charCodeAt(index);
  return (hash >>> 0).toString(36);
}

/** The value, once it has stopped changing for `ms`. */
function useSettled<T>(value: T, ms: number): T {
  const [settled, setSettled] = useState(value);
  useEffect(() => {
    if (Object.is(value, settled)) return;
    const timer = window.setTimeout(() => { setSettled(value); }, ms);
    return () => { window.clearTimeout(timer); };
  }, [ms, settled, value]);
  return settled;
}

/**
 * What is written on the pad, as a system the stress test can run. Text that still matches an example word
 * for word is that example, so its full configuration (not only what notation can say) is kept.
 */
function useWrittenSystem(text: string) {
  const settled = useSettled(text, SETTLE_MS);
  return useMemo(() => {
    const example = EXAMPLES.find((candidate) => candidate.text === settled);
    if (example !== undefined) return { system: example.system, problems: [] };
    const { graph, problems } = parseNotation(settled);
    const system: AtlasSystem = { id: `written-${textKey(settled)}`, label: "Your sketch", blurb: "", lookFor: "", graph };
    return { system, problems };
  }, [settled]);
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
  const [text, setText] = useState(FIRST_EXAMPLE.text);
  const { system, problems } = useWrittenSystem(text);
  const pickExample = useCallback((id: string) => {
    const picked = EXAMPLES.find((candidate) => candidate.id === id);
    if (picked !== undefined) setText(picked.text);
  }, []);
  const activeExample = EXAMPLES.find((candidate) => candidate.text === text)?.id ?? null;
  return (
    <div className="atlas" data-testid="atlas-home">
      <StressTest
        system={system}
        onOpenRun={onJourney}
        onEditSystem={onOpenSystem}
        pad={
          <NotationPad
            text={text}
            onChange={setText}
            examples={EXAMPLES}
            activeExample={activeExample}
            onPickExample={pickExample}
            problems={problems}
          />
        }
      />

      <section className="atlas__section" aria-labelledby="atlas-journeys">
        <h3 id="atlas-journeys" className="atlas__heading">Or start with a question</h3>
        <ol className="missions">
          {JOURNEYS.map((journey, index) => (
            <li key={journey.id} style={{ "--atlas-order": index } as CSSProperties}>
              <button type="button" className="mission" data-testid={`journey-${journey.id}`} onClick={() => { onJourney(journey); }}>
                <span className="mission__number ui-tabular" aria-hidden="true">{String(index + 1).padStart(2, "0")}</span>
                <strong className="mission__question">{journey.question}</strong>
                <span className="mission__detail">{journey.detail}</span>
                <small className="mission__system">{journey.system.label} <Icon name="chevronRight" size={12} /></small>
              </button>
            </li>
          ))}
        </ol>
      </section>

      <section className="atlas__section atlas__section--own" aria-labelledby="atlas-own">
        <h3 id="atlas-own" className="atlas__heading">Or start your own</h3>
        <div className="atlas__actions">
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

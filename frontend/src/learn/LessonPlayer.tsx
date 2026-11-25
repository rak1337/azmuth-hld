/**
 * One lesson: the step's system on the isometric stage, the run's timing above it, and the step's
 * reading below it at full width. Every figure on screen is read from the engine run for the step's scenario.
 */

import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";

import { count, inSentence, limitWhy, percent, totals } from "../atlas/stressRun";
import { hrefFor, navigate, switchPlace } from "../app/route";
import { setLabHandoff } from "../app/handoff";
import { Icon } from "./icons";
import { lessonsIn, nextLesson } from "./lessons";
import { Markup } from "./Markup";
import { markSeen, useProgress } from "./progress";
import type { Reading } from "./reading";
import { Stage } from "./stage/Stage";
import { createPlayback, usePlaying } from "./stage/playback";
import { TimingBar } from "./TimingBar";
import { CALLOUT_LABELS, STEP_TAG_LABELS, TRACKS, type Callout, type Lesson, type Scenario, type Step } from "./types";
import { useLessonRun } from "./useLessonRun";
import { diffReadings } from "./whatChanged";

const ms = (value: number) => `${count(Math.round(value))} ms`;

function isTyping(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  if (target.isContentEditable) return true;
  const tag = target.tagName;
  return tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT";
}

/** What the run says, in two sentences: the headline and why. */
function narrate(reading: Reading, durationMs: number): { readonly headline: string; readonly detail: string[] } {
  const { diagnosis, handoff } = reading;
  const detail: string[] = [];
  let headline: string;
  if (diagnosis.limit !== null) {
    headline = `The ${inSentence(diagnosis.limit.name)} can't keep up.`;
    detail.push(limitWhy(diagnosis.limit, durationMs));
  } else if (diagnosis.busiest !== null && diagnosis.busiest.permille > 0) {
    headline = "Every part keeps up.";
    detail.push(`The busiest part, the ${inSentence(diagnosis.busiest.name)}, was busy ${String(percent(diagnosis.busiest.permille))}% of the run.`);
  } else {
    headline = "Every part keeps up.";
  }
  if (handoff !== null && handoff.ackP95Ms !== null) {
    const behind = handoff.inSystem > 0 ? `, and ${count(handoff.inSystem)} were still queued or running when the run ended` : "";
    detail.push(`Users were answered within ${ms(handoff.ackP95Ms)}, as soon as the queue took their job. ${count(handoff.completed)} of ${count(handoff.accepted)} background jobs finished${behind}.`);
  }
  detail.push(totals(diagnosis));
  return { headline, detail };
}

export function LessonPlayer({ lesson, stepIndex }: { readonly lesson: Lesson; readonly stepIndex: number }) {
  const last = lesson.steps.length - 1;
  const index = Math.min(Math.max(0, stepIndex), last);
  const step = lesson.steps[index] as Step;
  const trackIndex = TRACKS.findIndex((entry) => entry.id === lesson.track);
  const track = TRACKS[trackIndex];
  const siblings = lessonsIn(lesson.track);
  const lessonNumber = siblings.findIndex((entry) => entry.id === lesson.id) + 1;
  const following = nextLesson(lesson.id);

  useEffect(() => {
    if (stepIndex !== index) navigate({ kind: "lesson", lessonId: lesson.id, step: index }, { replace: true });
  }, [stepIndex, index, lesson.id]);

  const [choices, setChoices] = useState<Readonly<Record<string, number>>>({});
  const choice = step.control ? (choices[step.id] ?? step.control.initial) : null;
  const scenario = useMemo<Scenario>(() => (step.control && choice !== null ? step.control.vary(choice) : step.scenario), [step, choice]);
  const moved = step.control !== undefined && choice !== step.control.initial;
  const baseline = useMemo<Scenario | null>(() => {
    if (step.control && moved) return step.control.vary(step.control.initial);
    return lesson.steps[index - 1]?.scenario ?? null;
  }, [step, moved, lesson.steps, index]);
  const prefetch = useMemo<Scenario[]>(() => {
    const around: Scenario[] = [];
    const next = lesson.steps[index + 1];
    if (next) around.push(next.scenario);
    if (step.control) for (const option of step.control.options) around.push(step.control.vary(option.value));
    // On the last step, the next chapter's opening run is ready before "Next chapter" is pressed.
    const opening = index === last ? following?.steps[0] : undefined;
    if (opening) around.push(opening.scenario);
    return around;
  }, [lesson.steps, index, step, last, following]);

  const { run, pending } = useLessonRun(scenario, prefetch);
  const { run: baseRun } = useLessonRun(baseline);

  const [playback] = useState(createPlayback);
  const playing = usePlaying(playback);
  useEffect(() => {
    if (run?.kind === "ran") playback.load(run.built.settings.durationMs);
  }, [run, playback]);

  useEffect(() => {
    markSeen(lesson.id, step.id, index);
  }, [lesson.id, step.id, index]);
  const progress = useProgress();
  const seen = progress.seen[lesson.id] ?? [];

  // A new step only fades its reading in where it stands: the page keeps its place, and the step buttons
  // stay put so focus never leaves the one just pressed.
  const guideRef = useRef<HTMLElement>(null);
  // Within a chapter the reading never gets shorter, so a shorter step cannot pull the page up under the reader.
  const tallest = useRef(0);
  useLayoutEffect(() => {
    const guide = guideRef.current;
    if (!guide || guide.offsetHeight <= tallest.current) return;
    tallest.current = guide.offsetHeight;
    guide.style.minHeight = `${String(tallest.current)}px`;
  });
  const shownStep = useRef(index);
  useEffect(() => {
    if (shownStep.current === index) return;
    shownStep.current = index;
    const guide = guideRef.current;
    if (!guide || typeof guide.animate !== "function" || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    for (const part of guide.children) {
      if (part.classList.contains("learn-guide__foot")) continue;
      part.animate([{ opacity: 0, transform: "translateY(4px)" }, { opacity: 1, transform: "none" }], { duration: 220, easing: "ease-out" });
    }
  }, [index]);

  const go = (target: number) => {
    if (target < 0 || target > last) return;
    navigate({ kind: "lesson", lessonId: lesson.id, step: target }, { replace: true });
  };

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.defaultPrevented || event.metaKey || event.ctrlKey || event.altKey || isTyping(event.target)) return;
      if (event.key === "ArrowRight") {
        if (index < last) navigate({ kind: "lesson", lessonId: lesson.id, step: index + 1 }, { replace: true });
      } else if (event.key === "ArrowLeft") {
        if (index > 0) navigate({ kind: "lesson", lessonId: lesson.id, step: index - 1 }, { replace: true });
      } else if (event.key === "r" || event.key === "R") {
        playback.restart();
      } else if (event.key === " " && !(event.target instanceof HTMLButtonElement || event.target instanceof HTMLAnchorElement)) {
        event.preventDefault();
        playback.toggle();
      } else {
        return;
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [index, last, lesson.id, playback]);

  const reading = run?.kind === "ran" ? run.reading : null;
  const story = run?.kind === "ran" ? narrate(run.reading, run.built.settings.durationMs) : null;
  const changes = useMemo(() => {
    if (run?.kind !== "ran" || baseRun?.kind !== "ran") return null;
    return diffReadings({ reading: baseRun.reading, graph: baseRun.built.graph }, { reading: run.reading, graph: run.built.graph });
  }, [run, baseRun]);

  const openInLab = () => {
    if (run?.kind !== "ran") return;
    setLabHandoff({ graph: run.built.graph, label: lesson.title, settings: run.built.settings, ...(step.focus ? { focus: step.focus } : {}) });
    switchPlace(hrefFor({ kind: "lab" }));
  };

  const controlIndex = step.control ? Math.max(0, step.control.options.findIndex((option) => option.value === choice)) : 0;
  const setControl = (position: number) => {
    const option = step.control?.options[position];
    if (option) setChoices((now) => ({ ...now, [step.id]: option.value }));
  };

  return (
    <div className="learn-player" data-testid="lesson-player">
      <div className="learn-sheet learn-player__sheet">
        <p className="learn-crumb">
          {String(trackIndex + 1).padStart(2, "0")}. {track?.title ?? "Chapter"} <span aria-hidden="true">/</span> Chapter {lessonNumber} of {siblings.length}
        </p>
        <header className="learn-title">
          <div>
            <h1>{lesson.title}</h1>
            <p>{lesson.summary}</p>
          </div>
          <p className="learn-pills">
            <span className="learn-pill" data-tone="apricot">
              <Icon name="clock" size={11} />
              {lesson.minutes} min
            </span>
            <span className="learn-pill" data-tone="sea">{lesson.level}</span>
            <span className="learn-pill" data-tone="heather">{lesson.steps.length} steps</span>
          </p>
        </header>

        <figure className="learn-stage-card" data-pending={pending ? "true" : undefined}>
          <TimingBar reading={reading} />
          <span className="learn-tools">
            <button type="button" className="learn-tool" onClick={() => playback.restart()} aria-keyshortcuts="R">
              <Icon name="replay" size={12} strokeWidth={2.4} />
              Replay
            </button>
            <button type="button" className="learn-tool" onClick={() => playback.toggle()} aria-keyshortcuts="Space" data-testid="learn-play">
              <Icon name={playing ? "pause" : "play"} size={12} strokeWidth={2.4} />
              {playing ? "Pause" : "Play"}
            </button>
          </span>
          <div className="learn-stage-card__canvas">
            {run?.kind === "ran" ? (
              <Stage
                graph={run.built.graph}
                report={run.reading.report}
                limitId={run.reading.diagnosis.limit?.id ?? null}
                {...(step.focus ? { focus: step.focus } : {})}
                playback={playback}
                summary={`${run.built.graph.nodes.map((node) => node.label).join(", ")}. ${story?.headline ?? ""}`}
              />
            ) : run?.kind === "failed" ? (
              <p className="learn-stage-error" role="alert">
                This step could not run: {run.message}
              </p>
            ) : (
              <p className="learn-stage-wait">Running the engine…</p>
            )}
          </div>
          <figcaption className="learn-stage-foot">
            <ul className="learn-legend" aria-label="Legend">
              <li><span className="learn-legend__dot" aria-hidden="true" />request</li>
              <li><span className="learn-legend__tick" aria-hidden="true" />waiting in a queue</li>
              <li><span className="learn-legend__hatch" aria-hidden="true" />can't keep up</li>
            </ul>
            {reading ? (
              <dl className="learn-stats" data-testid="learn-stats">
                <div>
                  <dt>Finished</dt>
                  <dd>
                    {count(reading.finished)}<small>/{count(reading.arrivals)}</small>
                  </dd>
                </div>
                <div>
                  <dt>Typical</dt>
                  <dd>{reading.p50Ms === null ? "–" : ms(reading.p50Ms)}</dd>
                </div>
                <div>
                  <dt>Slowest 5%</dt>
                  <dd data-testid="learn-p95">{reading.p95Ms === null ? "–" : ms(reading.p95Ms)}</dd>
                </div>
                {reading.handoff?.ackP95Ms != null ? (
                  <div>
                    <dt>Answered</dt>
                    <dd>{ms(reading.handoff.ackP95Ms)}</dd>
                  </div>
                ) : (
                  <div>
                    <dt>Turned away</dt>
                    <dd>{count(reading.rejected)}</dd>
                  </div>
                )}
              </dl>
            ) : null}
          </figcaption>
        </figure>

        <nav className="learn-timeline" aria-label="Steps in this chapter">
          <p className="learn-timeline__head">
            <span>In this chapter</span>
            <span>
              Step {index + 1} of {lesson.steps.length}
            </span>
          </p>
          <ol>
            {lesson.steps.map((entry, position) => (
              <li key={entry.id} data-state={position === index ? "current" : seen.includes(entry.id) ? "seen" : undefined}>
                <button
                  type="button"
                  onClick={() => go(position)}
                  aria-current={position === index ? "step" : undefined}
                  data-testid={`learn-rail-${String(position + 1)}`}
                >
                  <span className="learn-timeline__dot">
                    {seen.includes(entry.id) && position !== index ? <Icon name="check" size={11} strokeWidth={3} /> : position + 1}
                  </span>
                  <span className="learn-timeline__label">{entry.label}</span>
                </button>
              </li>
            ))}
          </ol>
        </nav>

        <div className="learn-reading">
          <article ref={guideRef} className="learn-guide" data-tag={step.tag} aria-labelledby="learn-step-title" data-testid="learn-step">
            <p className="learn-guide__meta">
              <span>
                Step {index + 1} / {lesson.steps.length}
              </span>
              <span className="learn-tag" data-tag={step.tag}>
                {STEP_TAG_LABELS[step.tag]}
              </span>
            </p>
            <h2 id="learn-step-title">{step.title}</h2>
            {step.body.map((paragraph) => (
              <p key={paragraph} className="learn-guide__body">
                <Markup text={paragraph} />
              </p>
            ))}

            {step.control ? (
              <div className="learn-try" data-testid="learn-try">
                <label htmlFor={`try-${step.id}`} className="learn-try__label">
                  {step.control.label}
                  <output htmlFor={`try-${step.id}`}>{step.control.options[controlIndex]?.label}</output>
                </label>
                <input
                  id={`try-${step.id}`}
                  type="range"
                  min={0}
                  max={step.control.options.length - 1}
                  step={1}
                  value={controlIndex}
                  aria-valuetext={step.control.options[controlIndex]?.label}
                  onChange={(event) => setControl(Number(event.currentTarget.value))}
                  data-testid="learn-try-slider"
                />
                <span className="learn-try__stops" aria-hidden="true">
                  {step.control.options.map((option, position) => (
                    <button key={option.value} type="button" tabIndex={-1} data-on={position === controlIndex ? "true" : undefined} onClick={() => setControl(position)}>
                      {option.label}
                    </button>
                  ))}
                </span>
              </div>
            ) : null}

            <div className="learn-verdict" aria-live="polite" data-testid="learn-narration" data-limit={reading?.diagnosis.limit ? "true" : undefined}>
              {story ? (
                <>
                  <p className="learn-verdict__head">
                    <Icon name={reading?.diagnosis.limit ? "warn" : "check"} size={13} strokeWidth={2.4} />
                    {story.headline}
                  </p>
                  {story.detail.map((line) => (
                    <p key={line}>{line}</p>
                  ))}
                </>
              ) : run?.kind === "failed" ? null : (
                <p>Running…</p>
              )}
            </div>

            {step.callouts?.map((callout) => (
              <aside key={callout.text} className="learn-callout" data-tone={callout.tone}>
                <p className="learn-callout__label">
                  <Icon name={CALLOUT_ICONS[callout.tone]} size={13} />
                  {CALLOUT_LABELS[callout.tone]}
                </p>
                <p>
                  <Markup text={callout.text} />
                </p>
              </aside>
            ))}

            {changes && changes.length > 0 ? (
              <section className="learn-changes" aria-label="What changed" data-testid="learn-changes">
                <p className="learn-eyebrow">{moved ? "What changed from the start" : "What changed"}</p>
                <ul>
                  {changes.map((change) => (
                    <li key={change.id} data-direction={change.direction}>
                      <span className="learn-changes__mark" aria-hidden="true" />
                      <span>{change.text}</span>
                    </li>
                  ))}
                </ul>
              </section>
            ) : null}

            <div className="learn-guide__foot">
              <nav className="learn-guide__nav" aria-label="Steps">
                <button type="button" className="learn-btn" data-variant="ghost" onClick={() => go(index - 1)} disabled={index === 0} data-testid="learn-back">
                  <Icon name="arrow-left" />
                  Back
                </button>
                {index < last ? (
                  <button type="button" className="learn-btn" data-variant="pop" onClick={() => go(index + 1)} data-testid="learn-next">
                    <span className="learn-btn__label">Next: {lesson.steps[index + 1]?.label}</span>
                    <Icon name="arrow-right" />
                  </button>
                ) : following ? (
                  <a className="learn-btn" data-variant="pop" href={`#/learn/${following.id}/1`} data-testid="learn-next-lesson">
                    Next chapter
                    <Icon name="arrow-right" />
                  </a>
                ) : (
                  <a className="learn-btn" data-variant="pop" href="#/learn">
                    Back to the course
                  </a>
                )}
              </nav>
              <button type="button" className="learn-lab-link" onClick={openInLab} disabled={run?.kind !== "ran"} data-testid="learn-open-lab">
                <Icon name="external" size={12} />
                Open this system in the Lab
              </button>
              <p className="learn-keys" aria-hidden="true">
                <kbd>←</kbd>
                <kbd>→</kbd> step · <kbd>R</kbd> replay · <kbd>Space</kbd> pause
              </p>
            </div>
          </article>

          <section className="learn-goals" aria-labelledby="learn-goals-title">
            <h2 id="learn-goals-title" className="learn-eyebrow">
              You'll learn
            </h2>
            <ul>
              {lesson.objectives.map((objective) => {
                const done = lesson.steps.some((entry) => entry.teaches?.includes(objective.id) && seen.includes(entry.id));
                return (
                  <li key={objective.id} data-done={done ? "true" : undefined}>
                    <span className="learn-check" aria-hidden="true">
                      {done ? <Icon name="check" size={10} strokeWidth={3.2} /> : null}
                    </span>
                    <span>{objective.text}</span>
                    {done ? <span className="learn-visually-hidden"> (covered)</span> : null}
                  </li>
                );
              })}
            </ul>
          </section>
        </div>
      </div>
    </div>
  );
}

const CALLOUT_ICONS: Readonly<Record<Callout["tone"], "bulb" | "info" | "warn">> = { key: "bulb", good: "info", warn: "warn" };

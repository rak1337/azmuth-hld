/** Every lesson by track, with how far the learner got in each. */

import { useMemo } from "react";

import { hrefFor } from "../app/route";
import { Icon } from "./icons";
import { LESSONS, lessonById, lessonsIn } from "./lessons";
import { useProgress } from "./progress";
import { scenarioGraph } from "./scenario";
import { StagePreview } from "./stage/Stage";
import { TRACKS, type Lesson } from "./types";

/** The system a lesson ends on: what the learner will have built by its last step. */
function finalGraph(lesson: Lesson) {
  const last = lesson.steps.at(-1);
  if (last === undefined) return null;
  try {
    return scenarioGraph(last.scenario);
  } catch {
    return null;
  }
}

export function CourseMap() {
  const progress = useProgress();
  const resume = progress.last === null ? undefined : lessonById(progress.last.lessonId);
  const first = LESSONS[0];
  const start = resume !== undefined && progress.last !== null
    ? { label: `Continue: ${resume.title}`, href: hrefFor({ kind: "lesson", lessonId: resume.id, step: Math.min(progress.last.step, resume.steps.length - 1) }) }
    : first === undefined ? null : { label: "Start chapter one", href: hrefFor({ kind: "lesson", lessonId: first.id, step: 0 }) };
  const steps = LESSONS.reduce((sum, lesson) => sum + lesson.steps.length, 0);
  return (
    <div className="learn-sheet learn-map" data-testid="course-map">
      <p className="learn-crumb">Field guide</p>
      <header className="learn-title">
        <div>
          <h1>Learn how systems stay fast under load</h1>
          <p>
            Short chapters that run a real engine at every step. Change a system mid-chapter and the numbers you see are
            the ones it measures, not ones written down in advance.
          </p>
        </div>
        <p className="learn-pills">
          <span className="learn-pill" data-tone="apricot">{LESSONS.length} chapters</span>
          <span className="learn-pill" data-tone="sea">{TRACKS.length} tracks</span>
          <span className="learn-pill" data-tone="heather">{steps} steps</span>
        </p>
      </header>
      {start ? (
        <p className="learn-map__start">
          <a className="learn-btn" data-variant="pop" href={start.href} data-testid="course-start">
            {start.label}
            <Icon name="arrow-right" />
          </a>
        </p>
      ) : null}
      {TRACKS.map((track, trackIndex) => (
        <section key={track.id} className="learn-track" aria-labelledby={`track-${track.id}`}>
          <header className="learn-track__head">
            <span className="learn-track__number" data-track={track.id} aria-hidden="true">
              {String(trackIndex + 1).padStart(2, "0")}
            </span>
            <h2 id={`track-${track.id}`}>{track.title}</h2>
            <p>{track.blurb}</p>
          </header>
          <ol className="learn-cards">
            {lessonsIn(track.id).map((lesson, lessonIndex) => {
              const seen = progress.seen[lesson.id]?.length ?? 0;
              const done = seen >= lesson.steps.length;
              return (
                <li key={lesson.id}>
                  <a className="learn-card" href={hrefFor({ kind: "lesson", lessonId: lesson.id, step: 0 })} data-testid={`lesson-card-${lesson.id}`} data-done={done ? "true" : undefined}>
                    <span className="learn-card__top">
                      <span className="learn-card__number">Chapter {lessonIndex + 1}</span>
                      <span className="learn-pill" data-tone="plain">
                        <Icon name="clock" size={11} />
                        {lesson.minutes} min
                      </span>
                    </span>
                    <LessonPlate lesson={lesson} />
                    <span className="learn-card__title">{lesson.title}</span>
                    <span className="learn-card__summary">{lesson.summary}</span>
                    <span className="learn-card__progress" aria-label={`${String(seen)} of ${String(lesson.steps.length)} steps seen`}>
                      <span className="learn-card__ticks" aria-hidden="true">
                        {lesson.steps.map((step, index) => (
                          <span key={step.id} data-seen={index < seen ? "true" : undefined} />
                        ))}
                      </span>
                      <span className="learn-card__state">{done ? "Done" : seen > 0 ? "In progress" : `${String(lesson.steps.length)} steps`}</span>
                    </span>
                  </a>
                </li>
              );
            })}
          </ol>
        </section>
      ))}
      <section className="learn-callout learn-map__lab" data-tone="key">
        <p className="learn-callout__label">
          <Icon name="flask" size={13} />
          Then build your own
        </p>
        <p>The Lab is the full workbench: draw any system, run it, and replay where it slowed down.</p>
        <a className="learn-btn" data-variant="ghost" href={hrefFor({ kind: "lab" })}>
          Open the Lab
        </a>
      </section>
    </div>
  );
}

function LessonPlate({ lesson }: { readonly lesson: Lesson }) {
  const graph = useMemo(() => finalGraph(lesson), [lesson]);
  if (graph === null) return null;
  return (
    <span className="learn-card__plate">
      <StagePreview graph={graph} />
    </span>
  );
}

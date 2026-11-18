/**
 * The course outline as a route: each track is a leg, each lesson a stop on one line down the side.
 * Stops you have finished are filled in; the one you are on is ringed. Progress sits at the foot.
 */

import { hrefFor } from "../app/route";
import { Icon } from "./icons";
import { LESSONS, lessonsIn } from "./lessons";
import { useProgress } from "./progress";
import { TRACKS } from "./types";

export function CourseSidebar({ current }: { readonly current: string | null }) {
  const progress = useProgress();
  const doneIn = (ids: readonly { readonly id: string; readonly steps: readonly unknown[] }[]) =>
    ids.filter((lesson) => (progress.seen[lesson.id]?.length ?? 0) >= lesson.steps.length).length;
  const done = doneIn(LESSONS);
  return (
    <nav className="learn-side" aria-label="Field guide">
      <a className="learn-side__head" href={hrefFor({ kind: "learn" })}>
        <span>Field guide</span>
        <small>{LESSONS.length} chapters</small>
      </a>
      <div className="learn-side__tree">
        {TRACKS.map((track, trackIndex) => {
          const lessons = lessonsIn(track.id);
          return (
            <section key={track.id} className="learn-leg" data-track={track.id} aria-labelledby={`leg-${track.id}`}>
              <p className="learn-leg__title" id={`leg-${track.id}`}>
                <span className="learn-route__number">{String(trackIndex + 1).padStart(2, "0")}</span>
                <span className="learn-leg__name">{track.title}</span>
                <small>
                  {doneIn(lessons)}/{lessons.length}
                </small>
              </p>
              <ol className="learn-route">
                {lessons.map((lesson) => {
                  const seen = progress.seen[lesson.id]?.length ?? 0;
                  const finished = seen >= lesson.steps.length;
                  return (
                    <li key={lesson.id}>
                      <a
                        href={hrefFor({ kind: "lesson", lessonId: lesson.id, step: 0 })}
                        aria-current={lesson.id === current ? "page" : undefined}
                        data-done={finished ? "true" : undefined}
                      >
                        <span className="learn-route__stop" aria-hidden="true">
                          {finished ? <Icon name="check" size={8} strokeWidth={3.4} /> : null}
                        </span>
                        <span>{lesson.title}</span>
                        {finished ? <span className="learn-visually-hidden"> (done)</span> : null}
                      </a>
                    </li>
                  );
                })}
              </ol>
            </section>
          );
        })}
      </div>
      <div className="learn-progress" aria-label={`${String(done)} of ${String(LESSONS.length)} chapters done`}>
        <p>
          <span>Progress</span>
          <b>
            {done} / {LESSONS.length}
          </b>
        </p>
        <span className="learn-progress__bar" aria-hidden="true">
          <span style={{ width: `${String((done / Math.max(1, LESSONS.length)) * 100)}%` }} />
        </span>
      </div>
    </nav>
  );
}

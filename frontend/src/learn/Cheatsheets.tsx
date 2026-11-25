/**
 * One page per chapter: the rules of thumb it teaches, and the numbers its runs showed.
 *
 * The rules are the chapter's own "Key idea" and "Watch out" notes. Every number is an engine run of the
 * chapter's steps (the same cached runs the chapter uses), so a sheet can never disagree with its chapter.
 * A "Try it" step is run at each of its settings, which turns the slider into a small table to remember.
 */

import { Fragment, useEffect, useMemo, useState } from "react";

import { count } from "../atlas/stressRun";
import { hrefFor } from "../app/route";
import { Icon } from "./icons";
import { LESSONS, lessonById, lessonsIn } from "./lessons";
import { Markup } from "./Markup";
import type { Reading } from "./reading";
import { TRACKS, type Lesson, type Scenario } from "./types";
import { runScenario } from "./useLessonRun";

const ms = (value: number | null) => (value === null ? "–" : `${count(Math.round(value))} ms`);

/** A row of the numbers table: a step, or one setting of a "Try it" step. */
export interface SheetRow {
  readonly key: string;
  readonly label: string;
  /** Set for a "Try it" setting: the control it is a setting of. */
  readonly under?: string;
  readonly scenario: Scenario;
}

/** The rows a chapter's sheet runs, in reading order. Recaps repeat an earlier system, so they are left out. */
export function sheetRows(lesson: Lesson): readonly SheetRow[] {
  const rows: SheetRow[] = [];
  for (const step of lesson.steps) {
    if (step.tag === "recap") continue;
    if (step.control === undefined) {
      rows.push({ key: step.id, label: step.label, scenario: step.scenario });
      continue;
    }
    for (const option of step.control.options) {
      rows.push({ key: `${step.id}:${String(option.value)}`, label: option.label, under: step.control.label, scenario: step.control.vary(option.value) });
    }
  }
  return rows;
}

/** The chapter's notes, grouped: what to remember, and what to watch for. */
export function sheetRules(lesson: Lesson): { readonly keys: readonly string[]; readonly warnings: readonly string[] } {
  const keys: string[] = [];
  const warnings: string[] = [];
  for (const step of lesson.steps) {
    for (const callout of step.callouts ?? []) {
      if (callout.tone === "warn") warnings.push(callout.text);
      else if (callout.tone === "key") keys.push(callout.text);
    }
  }
  return { keys, warnings };
}

type Cell = { readonly kind: "ran"; readonly reading: Reading } | { readonly kind: "failed"; readonly message: string };

/**
 * Every sheet on the page shares one queue, so the engine runs one row at a time. The local API sheds
 * work it cannot take with a 503, and eight sheets starting at once would trip it. A failed run is not
 * kept in the lesson cache, so a row that still fails is tried again after a short wait.
 */
let queue: Promise<unknown> = Promise.resolve();
const ATTEMPTS = 3;

function queuedRun(scenario: Scenario, live: () => boolean): Promise<Cell | null> {
  const next = queue.then(async (): Promise<Cell | null> => {
    let message = "";
    for (let attempt = 1; attempt <= ATTEMPTS; attempt++) {
      if (!live()) return null;
      const run = await runScenario(scenario);
      if (run.kind === "ran") return { kind: "ran", reading: run.reading };
      message = run.message;
      if (attempt < ATTEMPTS) await new Promise((resolve) => setTimeout(resolve, 250 * attempt));
    }
    return { kind: "failed", message };
  });
  queue = next.catch(() => undefined);
  return next;
}

function useSheetRuns(rows: readonly SheetRow[]): ReadonlyMap<string, Cell> {
  const [cells, setCells] = useState<ReadonlyMap<string, Cell>>(new Map());
  useEffect(() => {
    let live = true;
    // In reading order, so the top of the sheet fills first.
    void (async () => {
      for (const row of rows) {
        const cell = await queuedRun(row.scenario, () => live);
        if (!live || cell === null) return;
        setCells((previous) => new Map(previous).set(row.key, cell));
      }
    })();
    return () => {
      live = false;
    };
  }, [rows]);
  return cells;
}

function ChapterSheet({ lesson, number }: { readonly lesson: Lesson; readonly number: number }) {
  const rows = useMemo(() => sheetRows(lesson), [lesson]);
  const rules = useMemo(() => sheetRules(lesson), [lesson]);
  const cells = useSheetRuns(rows);
  const done = rows.filter((row) => cells.has(row.key)).length;
  return (
    <article className="learn-cheat" id={`sheet-${lesson.id}`} data-testid={`sheet-${lesson.id}`} aria-labelledby={`sheet-title-${lesson.id}`}>
      <header className="learn-cheat__head">
        <span className="learn-card__number">Chapter {number}</span>
        <h2 id={`sheet-title-${lesson.id}`}>{lesson.title}</h2>
        <p>{lesson.summary}</p>
      </header>
      {rules.keys.length > 0 ? (
        <section className="learn-cheat__rules" aria-label="Rules of thumb">
          <h3>Remember</h3>
          <ul>
            {rules.keys.map((text) => (
              <li key={text}>
                <Markup text={text} />
              </li>
            ))}
          </ul>
        </section>
      ) : null}
      {rules.warnings.length > 0 ? (
        <section className="learn-cheat__rules" data-tone="warn" aria-label="Watch out">
          <h3>Watch out</h3>
          <ul>
            {rules.warnings.map((text) => (
              <li key={text}>
                <Markup text={text} />
              </li>
            ))}
          </ul>
        </section>
      ) : null}
      <section className="learn-cheat__runs" aria-label="What the runs showed">
        <h3>
          What the runs showed
          {done < rows.length ? <small aria-live="polite"> · running {done + 1} of {rows.length}</small> : null}
        </h3>
        <div className="learn-cheat__scroll">
          <table className="learn-cheat__table">
            <thead>
              <tr>
                <th scope="col">Step</th>
                <th scope="col">Finished</th>
                <th scope="col">Typical</th>
                <th scope="col">Slowest 5%</th>
                <th scope="col">Turned away</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row, index) => {
                const cell = cells.get(row.key);
                const opensGroup = row.under !== undefined && rows[index - 1]?.under !== row.under;
                return (
                  <Fragment key={row.key}>
                  {opensGroup ? (
                    <tr className="learn-cheat__group">
                      <th scope="colgroup" colSpan={5}>Try it · {row.under}</th>
                    </tr>
                  ) : null}
                  <tr data-under={row.under === undefined ? undefined : "true"}>
                    <th scope="row">{row.label}</th>
                    {cell === undefined ? (
                      <td colSpan={4} className="learn-cheat__wait">…</td>
                    ) : cell.kind === "failed" ? (
                      <td colSpan={4} className="learn-cheat__wait">The engine couldn't run this: {cell.message}</td>
                    ) : (
                      <>
                        <td>
                          {count(cell.reading.finished)}
                          <small>/{count(cell.reading.arrivals)}</small>
                        </td>
                        <td>{ms(cell.reading.p50Ms)}</td>
                        <td>{ms(cell.reading.p95Ms)}</td>
                        <td>{count(cell.reading.rejected)}</td>
                      </>
                    )}
                  </tr>
                  </Fragment>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>
      <p className="learn-cheat__foot">
        <a className="learn-btn" data-variant="ghost" href={hrefFor({ kind: "lesson", lessonId: lesson.id, step: 0 })}>
          Open the chapter
          <Icon name="arrow-right" />
        </a>
      </p>
    </article>
  );
}

export function Cheatsheets({ focus }: { readonly focus: string | null }) {
  const chosen = focus === null ? undefined : lessonById(focus);
  useEffect(() => {
    if (chosen === undefined) return;
    document.getElementById(`sheet-${chosen.id}`)?.scrollIntoView({ block: "start" });
  }, [chosen]);
  return (
    <div className="learn-sheet learn-cheats" data-testid="cheatsheets">
      <p className="learn-crumb">Field guide · Cheatsheets</p>
      <header className="learn-title">
        <div>
          <h1>Cheatsheets</h1>
          <p>
            Each chapter on one page: the rules worth remembering, and the numbers its steps produced. The numbers are
            engine runs made as you open this page, the same runs the chapter shows.
          </p>
        </div>
        <nav className="learn-pills" aria-label="Jump to a chapter">
          {LESSONS.map((lesson) => (
            <a key={lesson.id} className="learn-pill" data-tone="plain" href={hrefFor({ kind: "sheets", lessonId: lesson.id })}>
              {lesson.title}
            </a>
          ))}
        </nav>
      </header>
      {TRACKS.map((track) =>
        lessonsIn(track.id).map((lesson, index) => <ChapterSheet key={lesson.id} lesson={lesson} number={index + 1} />),
      )}
    </div>
  );
}

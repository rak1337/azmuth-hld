/**
 * The course: a slim top bar with the way to the Lab, the course outline on the left, and either the
 * course map, the cheatsheets or one lesson beside it. On a desktop the page never scrolls; each column scrolls itself.
 */

import { BrandMark } from "../components/Bar";
import { AppearanceMenu } from "../components/AppearanceMenu";
import { useEffect } from "react";

import { PlaceTabs } from "../app/PlaceTabs";
import { hrefFor, rememberLearnPlace, type Route } from "../app/route";
import { Cheatsheets } from "./Cheatsheets";
import { CourseMap } from "./CourseMap";
import { CourseSidebar } from "./CourseSidebar";
import { LessonPlayer } from "./LessonPlayer";
import { lessonById } from "./lessons";
import "./learn.css";

export function LearnApp({ route }: { readonly route: Exclude<Route, { kind: "lab" }> }) {
  const lesson = route.kind === "lesson" ? lessonById(route.lessonId) : undefined;
  const place = hrefFor(route);
  useEffect(() => {
    rememberLearnPlace(place);
  }, [place]);
  return (
    <div className="learn" data-testid="learn-app">
      <a className="learn-skip" href="#learn-main" onClick={(event) => {
        event.preventDefault();
        document.getElementById("learn-main")?.focus();
      }}>
        Skip to the chapter
      </a>
      <header className="learn-top">
        <a className="learn-brand" href={hrefFor({ kind: "learn" })} aria-label="Azmuth course home">
          <BrandMark />
          <span className="wordmark-name">Azmuth</span>
        </a>
        <PlaceTabs current="learn" />
        <div className="learn-top__end">
          <a className="learn-top__link" href={hrefFor({ kind: "sheets", lessonId: lesson?.id ?? null })} aria-current={route.kind === "sheets" ? "page" : undefined} data-testid="open-cheatsheets">
            Cheatsheets
          </a>
          <AppearanceMenu />
        </div>
      </header>
      <div className="learn-body" data-view={route.kind === "lesson" && lesson !== undefined ? "lesson" : "map"}>
        <CourseSidebar current={lesson?.id ?? null} />
        <main id="learn-main" tabIndex={-1} className="learn-main">
          {route.kind === "learn" ? (
            <CourseMap />
          ) : route.kind === "sheets" ? (
            <Cheatsheets focus={route.lessonId} />
          ) : lesson === undefined ? (
            <section className="learn-sheet learn-missing">
              <h1>That chapter isn't here</h1>
              <p>It may have been renamed. The course outline has every lesson.</p>
              <a className="learn-btn" data-variant="pop" href={hrefFor({ kind: "learn" })}>
                Back to the course
              </a>
            </section>
          ) : (
            <LessonPlayer key={lesson.id} lesson={lesson} stepIndex={route.step} />
          )}
        </main>
      </div>
    </div>
  );
}

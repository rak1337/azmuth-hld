/**
 * The app's two places, read from the URL hash: the course (`#/learn`, `#/learn/<lesson>/<step>`) and the
 * Lab (everything else, including a bare URL and a shared `#d=` document link, which the Lab reads itself).
 *
 * The hash keeps the app a static bundle with no server routes, and no router dependency is needed for
 * three shapes of address.
 */

import { useEffect, useState } from "react";
import { flushSync } from "react-dom";

export type Route =
  | { readonly kind: "learn" }
  | { readonly kind: "lesson"; readonly lessonId: string; readonly step: number }
  /** The cheatsheets (`#/learn/sheets`), optionally opened at one chapter's sheet. */
  | { readonly kind: "sheets"; readonly lessonId: string | null }
  | { readonly kind: "lab" };

/** The address segment for the cheatsheets. No lesson may take this id. */
export const SHEETS = "sheets";

/**
 * Reads a hash such as `#/learn/one-request/3`. Steps in the address count from 1;
 * `#/learn/sheets[/<lesson>]` is the cheatsheets.
 */
export function parseRoute(hash: string): Route {
  const path = hash.replace(/^#/, "");
  if (!path.startsWith("/learn")) return { kind: "lab" };
  const [, , lessonId, rawStep] = path.split("/");
  if (path !== "/learn" && !path.startsWith("/learn/")) return { kind: "lab" };
  if (lessonId === undefined || lessonId === "") return { kind: "learn" };
  if (lessonId === SHEETS) return { kind: "sheets", lessonId: rawStep === undefined || rawStep === "" ? null : decodeURIComponent(rawStep) };
  const parsed = rawStep === undefined ? 1 : Number.parseInt(rawStep, 10);
  const step = Number.isFinite(parsed) && parsed >= 1 ? parsed - 1 : 0;
  return { kind: "lesson", lessonId: decodeURIComponent(lessonId), step };
}

/** The hash for a route, the inverse of {@link parseRoute}. */
export function hrefFor(route: Route): string {
  switch (route.kind) {
    case "learn":
      return "#/learn";
    case "lesson":
      return `#/learn/${encodeURIComponent(route.lessonId)}/${String(route.step + 1)}`;
    case "sheets":
      return route.lessonId === null ? `#/learn/${SHEETS}` : `#/learn/${SHEETS}/${encodeURIComponent(route.lessonId)}`;
    case "lab":
      return "#/lab";
  }
}

/** Moves to a route. `replace` swaps the history entry, for step changes that should not pile up. */
export function navigate(route: Route, options: { readonly replace?: boolean } = {}): void {
  const href = hrefFor(route);
  if (window.location.hash === href) return;
  if (options.replace === true) {
    window.history.replaceState(null, "", href);
    window.dispatchEvent(new HashChangeEvent("hashchange"));
  } else {
    window.location.hash = href;
  }
}

const LEARN_PLACE_KEY = "azmuth:learn-place";
let learnPlace: string | null = null;

/** Notes where the reader is in Learn, so the Learn tab brings them back there from the Lab. */
export function rememberLearnPlace(href: string): void {
  if (parseRoute(href).kind === "lab") return;
  learnPlace = href;
  try {
    window.sessionStorage.setItem(LEARN_PLACE_KEY, learnPlace);
  } catch {
    // Storage can be blocked; the place is still kept for this page.
  }
}

/** The Learn tab's address: the chapter step last open, or the field guide's start. */
export function learnHref(): string {
  if (learnPlace === null) {
    try {
      learnPlace = window.sessionStorage.getItem(LEARN_PLACE_KEY);
    } catch {
      learnPlace = null;
    }
  }
  return learnPlace !== null && parseRoute(learnPlace).kind !== "lab" ? learnPlace : hrefFor({ kind: "learn" });
}

/** The current route, following back, forward and typed addresses. */
/**
 * Moves between Learn and the Lab as one app: where the browser can, the page cross-fades under a top bar
 * that holds still. The route change is applied inside the transition so the new place is drawn before
 * the fade starts. Without View Transitions, or with reduced motion asked for, it is a plain hash change.
 */
export function switchPlace(href: string): void {
  if (window.location.hash === href) return;
  const reduced = typeof window.matchMedia === "function" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  if (typeof document.startViewTransition !== "function" || reduced) {
    window.location.hash = href;
    return;
  }
  document.startViewTransition(() => {
    flushSync(() => {
      window.history.pushState(null, "", href);
      window.dispatchEvent(new HashChangeEvent("hashchange"));
    });
  });
}

export function useRoute(): Route {
  const [hash, setHash] = useState(() => window.location.hash);
  useEffect(() => {
    const follow = () => {
      setHash(window.location.hash);
    };
    window.addEventListener("hashchange", follow);
    return () => {
      window.removeEventListener("hashchange", follow);
    };
  }, []);
  return parseRoute(hash);
}

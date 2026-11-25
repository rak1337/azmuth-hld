/**
 * The Learn / Lab switch. Both places draw this same pair of tabs in the same spot of the same bar, so
 * moving between them reads as one app with two rooms rather than two apps.
 */

import { Icon } from "@azmuth-hld/ui";

import type { MouseEvent } from "react";

import { hrefFor, learnHref, switchPlace } from "./route";
import "./places.css";

/** A plain click switches in place; a modified click (new tab, new window) is left to the browser. */
function follow(event: MouseEvent<HTMLAnchorElement>): void {
  if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
  event.preventDefault();
  switchPlace(event.currentTarget.getAttribute("href") ?? "");
}

export function PlaceTabs({ current }: { readonly current: "learn" | "lab" }) {
  return (
    <nav className="places" aria-label="Places">
      <a
        className="places__tab"
        href={learnHref()}
        aria-current={current === "learn" ? "page" : undefined}
        data-testid={current === "lab" ? "bar-learn" : "tab-learn"}
        onClick={follow}
      >
        <Icon name="book" size={14} />
        Learn
      </a>
      <a
        className="places__tab"
        href={hrefFor({ kind: "lab" })}
        aria-current={current === "lab" ? "page" : undefined}
        data-testid="tab-lab"
        onClick={follow}
      >
        <Icon name="flask" size={14} />
        Lab
      </a>
    </nav>
  );
}

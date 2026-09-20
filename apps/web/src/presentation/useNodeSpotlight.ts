/**
 * The spotlight: dimming everything but the component being presented.
 *
 * This is imperative on purpose, and the reason is the one UI-003 recorded as a HIGH finding. React Flow
 * re-uses a node's internal state — including the measurement it took with its resize observer — only while
 * the node object it is handed is the same object it handed out. A new object is adopted as a new node whose
 * `measured` is rebuilt from the user node, and React Flow renders the card with `visibility: hidden` until
 * it measures again. Setting the spotlight through the node list would therefore rebuild every card object
 * once per step, and every card would blink out for a frame on every step.
 *
 * So the spotlight is a pair of data attributes on the elements React Flow already renders: one on the host
 * that turns the mode on, and one per node and per edge. React never re-renders a node for it, no measurement
 * is invalidated, and the dimming is a CSS transition on `opacity` and `filter` only.
 *
 * Both cues are static as well as animated, as DESIGN_STANDARD requires: the dimmed cards are dimmed *and*
 * the active card carries a ring, and the presentation card names the component in words.
 */

import { useEffect, type RefObject } from "react";

/** Node id of the component being presented, or `null` when presentation mode is off. */
export function useNodeSpotlight(
  hostRef: RefObject<HTMLElement | null>,
  activeId: string | null,
  relatedEdgeIds: ReadonlySet<string>,
): void {
  useEffect(() => {
    const host = hostRef.current;
    if (host === null) {
      return;
    }

    const nodes = host.querySelectorAll<HTMLElement>(".react-flow__node");
    const edges = host.querySelectorAll<HTMLElement>(".react-flow__edge");

    if (activeId === null) {
      host.removeAttribute("data-presentation");
      for (const element of nodes) {
        delete element.dataset.spotlight;
      }
      for (const element of edges) {
        delete element.dataset.spotlight;
      }
      return;
    }

    host.dataset.presentation = "on";
    for (const element of nodes) {
      element.dataset.spotlight = element.dataset.id === activeId ? "active" : "dimmed";
    }
    for (const element of edges) {
      element.dataset.spotlight =
        element.dataset.id !== undefined && relatedEdgeIds.has(element.dataset.id) ? "related" : "dimmed";
    }
  }, [hostRef, activeId, relatedEdgeIds]);
}

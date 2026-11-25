/**
 * Component presentation: the graph, walked one component at a time.
 *
 * UI-005's Trace ribbon is the request-level version of this pattern — one request's life, to scale in
 * time. This is the component-level version: one component, with everything else dimmed, and a card that
 * says what the component is, what it declares, what it is connected to, and what the run reports about it.
 *
 * The two modes are distinct and so are their keys. Trace lives on the transport: the playhead, `r` for the
 * next rejection and `s` for the next saturation, which UI-005 owns. **Presentation is on `w`** — UI-005 had
 * already claimed `p` for the Pressure lens, so the walk took the next free letter rather than shadowing a
 * documented key.
 *
 * While presenting, the arrow keys walk components rather than stepping the playhead, and that is a
 * deliberate trade the card states in words: a walk has to be walkable by the keys a reader reaches for. The
 * transport is untouched underneath, the playhead does not move, and stepping resumes on exit.
 *
 * Three rules the card keeps:
 *
 * - **Nothing is invented.** The declared configuration is the document's, read generically so keys this
 *   editor's own forms do not offer are still shown. The figures are the run's, rendered by the same
 *   `ComponentInterior` the canvas draws, so the card and the canvas cannot disagree. With no run loaded it
 *   says so rather than showing a zero.
 * - **Provider is a neutral label.** Technology names — `postgres`, `kafka`, `oauth2` — are text. No vendor
 *   asset is used, requested or implied, and nothing here reads as licensed branding.
 * - **Reduced motion keeps the meaning.** The dimming and the ring are still there with motion collapsed;
 *   the walk is the same and nothing is available only while something moves.
 */

import { useEffect, useLayoutEffect, useMemo, useRef, type CSSProperties } from "react";

import type { Graph, NodeId } from "@azmuth-hld/contracts";
import { Badge, Button, Icon } from "@azmuth-hld/ui";

import { NODE_KIND_ICONS, kindColorVar, kindSoftVar } from "../graph/families";
import { NODE_HEIGHT } from "../graph/layout";
import { NODE_KIND_LABELS, type Point } from "../graph/model";
import { ComponentInterior } from "../sim/ComponentInterior";
import { stationMetrics, stationSeries } from "../sim/frame";
import { useSimulation, useSimulationFrame } from "../sim/SimulationProvider";
import { nextStepIndex, previousStepIndex, walkSteps } from "./walk";

/**
 * Above this many components the jump control is a position rather than a list of names, so a document at
 * the contract's node limit cannot turn one card into five thousand DOM options.
 */
export const JUMP_LIST_LIMIT = 250;

/** Props for presentation mode. */
export interface PresentationModeProps {
  readonly document: Graph;
  readonly layout: Readonly<Record<NodeId, Point>>;
  /** Index of the component on show. */
  readonly stepIndex: number;
  readonly onStepIndexChange: (index: number) => void;
  readonly onExit: () => void;
}

/** The presentation overlay: a card for one component, with a walk control. */
export function PresentationMode({
  document,
  layout,
  stepIndex,
  onStepIndexChange,
  onExit,
}: PresentationModeProps) {
  const steps = useMemo(() => walkSteps(document, layout), [document, layout]);
  const total = steps.length;
  const index = total === 0 ? 0 : Math.min(Math.max(0, stepIndex), total - 1);
  const step = steps[index];
  const stepIndexById = useMemo(() => new Map(steps.map((item, at) => [item.node.id, at])), [steps]);

  const panelRef = useRef<HTMLElement | null>(null);
  const { report } = useSimulation();
  const { frame } = useSimulationFrame();
  // Reserve the focused card's actual screen height above the reading panel.
  // A viewport-height cap alone ignores the simulation chrome and can cover the card.
  useLayoutEffect(() => {
    const panel = panelRef.current;
    const canvas = panel?.closest(".app")?.querySelector<HTMLElement>('[data-testid="canvas-surface"]');
    if (panel === null || canvas === null || canvas === undefined) return;
    const reserveCard = () => {
      const card = step === undefined ? null : canvas.querySelector<HTMLElement>(`.react-flow__node[data-id="${CSS.escape(step.node.id)}"]`);
      const cardHeight = Math.max(NODE_HEIGHT, card?.getBoundingClientRect().height ?? NODE_HEIGHT);
      const available = panel.getBoundingClientRect().bottom - canvas.getBoundingClientRect().top - cardHeight - 24;
      panel.style.maxHeight = `${Math.max(100, Math.min(window.innerHeight * 0.45, available))}px`;
    };
    reserveCard();
    const observer = new ResizeObserver(reserveCard);
    observer.observe(canvas);
    return () => observer.disconnect();
  }, [step]);
  const nodeId = step?.node.id;
  const metrics = useMemo(() => report === null || nodeId === undefined ? null : stationMetrics(report, nodeId), [report, nodeId]);
  const series = useMemo(() => report === null || nodeId === undefined ? null : stationSeries(report, nodeId), [report, nodeId]);
  const closeRef = useRef<HTMLButtonElement | null>(null);
  const titleRef = useRef<HTMLHeadingElement | null>(null);
  const linkJumpRef = useRef(false);
  // Focus moves to the card's own Exit control on entry, so a keyboard user is inside the mode they opened.
  useEffect(() => {
    closeRef.current?.focus();
  }, []);
  useEffect(() => {
    if (linkJumpRef.current) {
      titleRef.current?.focus();
      linkJumpRef.current = false;
    }
  }, [index]);
  const openLinkedComponent = (id: NodeId): void => {
    const next = stepIndexById.get(id);
    if (next === undefined) return;
    linkJumpRef.current = true;
    onStepIndexChange(next);
  };

  // Arrow keys walk. Registered in the capture phase so the workbench's playback keys do not also fire: the
  // playhead must not move while a reader is walking components.
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent): void => {
      // A modal above the walk owns Escape and navigation until it closes.
      if (window.document.querySelector('[role="dialog"][aria-modal="true"]') !== null) return;
      const target = event.target;
      const typing =
        target instanceof HTMLElement &&
        (target.tagName === "INPUT" || target.tagName === "SELECT" || target.tagName === "TEXTAREA");
      if (typing) {
        return;
      }
      // A focused details scroller owns native scrolling keys, not walk navigation.
      if (target instanceof HTMLElement && target.classList.contains("present__body")
        && ["Home", "End", "PageUp", "PageDown", " "].includes(event.key)) {
        event.stopPropagation();
        return;
      }
      const walk = (next: number): void => {
        event.preventDefault();
        event.stopPropagation();
        onStepIndexChange(next);
      };
      switch (event.key) {
        case "ArrowRight":
        case "PageDown":
        case " ":
          walk(nextStepIndex(index, total));
          return;
        case "ArrowLeft":
        case "PageUp":
          walk(previousStepIndex(index, total));
          return;
        case "Home":
          walk(0);
          return;
        case "End":
          walk(total - 1);
          return;
        case "w":
        case "W":
        case "Escape":
          // Escape leaves, exactly as the card's own key hint says. Claimed in the capture phase so the
          // workbench's Escape, which clears the selection, does not also run.
          event.preventDefault();
          event.stopPropagation();
          onExit();
          return;
        default:
          return;
      }
    };
    window.addEventListener("keydown", onKeyDown, true);
    return () => {
      window.removeEventListener("keydown", onKeyDown, true);
    };
  }, [index, total, onExit, onStepIndexChange]);

  if (step === undefined) {
    return (
      <section ref={panelRef} className="present" aria-label="Component presentation">
        <div className="present__empty">
          <p className="present__empty-title">Nothing to present</p>
          <p className="present__note">
            This document declares no components, so there is no walk to take.
          </p>
          <Button icon="close" onClick={onExit}>
            Leave presentation
          </Button>
        </div>
      </section>
    );
  }

  const { node, familyLabel, kindCaption, incoming, outgoing, configuration } = step;
  const station = frame?.stations.find((candidate) => candidate.id === node.id) ?? null;

  const accent = {
    "--present-accent": `var(${kindColorVar(node.kind)})`,
    "--present-accent-soft": `var(${kindSoftVar(node.kind)})`,
  } as CSSProperties;

  return (
    <section ref={panelRef} className="present" aria-label="Component presentation" aria-live="polite" style={accent}>
      <header className="present__head">
        <span className="present__icon">
          <Icon name={NODE_KIND_ICONS[node.kind]} size={18} strokeWidth={2} />
        </span>
        <div className="present__ident">
          <p className="present__ordinal">{`${String(step.ordinal)} of ${String(total)}`}</p>
          <h2 className="present__title" ref={titleRef} tabIndex={-1}>{node.label}</h2>
          <p className="present__kind">{`${familyLabel} · ${kindCaption}`}</p>
        </div>
        <button ref={closeRef} type="button" className="present__exit" onClick={onExit}>
          Exit
        </button>
      </header>

      <div className="present__body" role="region" aria-label="Component details" tabIndex={0}>
        <div className="present__column">
          <h3 className="present__label">Declared</h3>
          {configuration.length === 0 ? (
            <p className="present__note">The document declares no configuration for this component.</p>
          ) : (
            <dl className="present__figures">
              {configuration.map((entry) => (
                <div className="present__figure" key={entry.key}>
                  <dt>{entry.key}</dt>
                  <dd>{entry.value}</dd>
                </div>
              ))}
            </dl>
          )}
          <h3 className="present__label">Reported</h3>
          {frame === null ? (
            <p className="present__note">
              No run yet, so nothing inside this component is reported. Run the model to see its figures.
            </p>
          ) : (
            <ComponentInterior
              kind={node.kind}
              station={station}
              metrics={metrics}
              series={series}
              positionMs={frame.position}
            />
          )}
        </div>

        <div className="present__column">
          <h3 className="present__label">{`Arrives from (${String(incoming.length)})`}</h3>
          {incoming.length === 0 ? (
            <p className="present__note">Nothing in this document calls it: it is an entry point.</p>
          ) : (
            <ul className="present__links">
              {incoming.map((link) => (
                <li key={link.edgeId}>
                  <button type="button" className="present__link" disabled={!stepIndexById.has(link.otherId)}
                    aria-label={`Open ${link.otherLabel}`} onClick={() => openLinkedComponent(link.otherId)}>
                    <span className="present__relation">{link.relationship}</span>
                    <span className="present__other">{link.otherLabel}</span>
                    <Icon name="chevronRight" size={14} />
                  </button>
                </li>
              ))}
            </ul>
          )}
          <h3 className="present__label">{`Leaves for (${String(outgoing.length)})`}</h3>
          {outgoing.length === 0 ? (
            <p className="present__note">Nothing in this document depends on it: it is a leaf.</p>
          ) : (
            <ul className="present__links">
              {outgoing.map((link) => (
                <li key={link.edgeId}>
                  <button type="button" className="present__link" disabled={!stepIndexById.has(link.otherId)}
                    aria-label={`Open ${link.otherLabel}`} onClick={() => openLinkedComponent(link.otherId)}>
                    <span className="present__relation">{link.relationship}</span>
                    <span className="present__other">{link.otherLabel}</span>
                    <Icon name="chevronRight" size={14} />
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>

      <footer className="present__foot">
        <div className="present__controls">
          <Button
            icon="skipBack"
            onClick={() => onStepIndexChange(previousStepIndex(index, total))}
            data-testid="present-previous"
          >
            Previous
          </Button>
          <Button
            icon="skipForward"
            onClick={() => onStepIndexChange(nextStepIndex(index, total))}
            data-testid="present-next"
          >
            Next
          </Button>
        </div>
        {/*
          * A list of names while the list is short enough to be one, and a position when it is not. A
          * five-thousand-component document is inside the contract's limits, and five thousand `<option>`
          * elements is a long task on the main thread every time the card re-renders — a panel that stalls
          * the walk it exists to drive.
          */}
        <label className="present__jump">
          <span className="present__label">{`Component (${String(index + 1)} of ${String(total)})`}</span>
          {total <= JUMP_LIST_LIMIT ? (
            <select
              value={String(index)}
              onChange={(event) => onStepIndexChange(Number(event.target.value))}
              data-testid="present-jump"
            >
              {steps.map((option, position) => (
                <option key={option.node.id} value={String(position)}>
                  {`${String(position + 1)}. ${option.node.label} — ${NODE_KIND_LABELS[option.node.kind]}`}
                </option>
              ))}
            </select>
          ) : (
            <input
              type="number"
              min={1}
              max={total}
              value={index + 1}
              onChange={(event) => {
                const requested = Number.parseInt(event.target.value, 10);
                if (Number.isFinite(requested)) {
                  onStepIndexChange(Math.min(Math.max(1, requested), total) - 1);
                }
              }}
              data-testid="present-jump"
            />
          )}
        </label>
        <p className="present__keys">
          <Icon name="keyboard" size={13} />
          <span>← → walk components · Esc leaves · the playhead does not move</span>
        </p>
        {frame === null ? null : (
          <Badge tone="accent" dot title="The figures beside this card come from the loaded run">
            from the run
          </Badge>
        )}
      </footer>
    </section>
  );
}

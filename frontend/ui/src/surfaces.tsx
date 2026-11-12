import { useEffect, useRef, type ReactNode } from "react";

import { Icon, type IconName } from "./icons";
import { IconButton } from "./controls";

/** Tone of a badge. */
export type BadgeTone = "neutral" | "accent" | "ok" | "warn" | "error";

/** Props for a badge. */
export interface BadgeProps {
  readonly children: ReactNode;
  readonly tone?: BadgeTone;
  /** Adds a status dot. The text is always present, so colour is never the only cue. */
  readonly dot?: boolean;
  readonly title?: string;
}

/** A small labelled pill for counts, kinds and states. */
export function Badge({ children, tone = "neutral", dot = false, title }: BadgeProps) {
  return (
    <span className={["ui-badge", tone === "neutral" ? "" : `ui-badge--${tone}`].filter(Boolean).join(" ")} title={title}>
      {dot ? <span className="ui-badge__dot" aria-hidden="true" /> : null}
      {children}
    </span>
  );
}

/** Props for an empty state. */
export interface EmptyStateProps {
  readonly icon: IconName;
  readonly title: string;
  readonly body?: string;
  /**
   * What happens next, in order.
   *
   * A first-run state is the one screen with nothing to look at, so it carries the product's own promise in
   * words rather than a decorative illustration: what the reader gets that a drawing tool does not.
   */
  readonly steps?: readonly string[];
  readonly actions?: ReactNode;
}

/** The one way this product says "there is nothing here yet", with a way out of it. */
export function EmptyState({ icon, title, body, steps, actions }: EmptyStateProps) {
  return (
    <div className="ui-empty">
      <div className="ui-empty__icon">
        {/* 2 beside the semibold title, per DESIGN_STANDARD's stroke-matches-text rule. */}
        <Icon name={icon} size={22} strokeWidth={2} />
      </div>
      <p className="ui-empty__title">{title}</p>
      {body === undefined ? null : <p className="ui-empty__body">{body}</p>}
      {steps === undefined ? null : (
        <ol className="ui-empty__steps">
          {steps.map((step, index) => (
            <li key={step}>
              <span className="ui-empty__step-number ui-tabular">{String(index + 1)}</span>
              <span>{step}</span>
            </li>
          ))}
        </ol>
      )}
      {actions === undefined ? null : <div className="ui-empty__actions">{actions}</div>}
    </div>
  );
}

/** Props for the drawer. */
export interface DrawerProps {
  readonly open: boolean;
  readonly title: string;
  readonly onClose: () => void;
  readonly children: ReactNode;
}

/**
 * A right-hand overlay. It unmounts when closed, so its contents never reach the product DOM or the
 * accessibility tree while it is shut; Escape closes it and focus returns to whatever opened it.
 */
export function Drawer({ open, title, onClose, children }: DrawerProps) {
  const panelRef = useRef<HTMLDivElement | null>(null);
  const restoreRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    if (!open) {
      return;
    }
    restoreRef.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    panelRef.current?.focus();
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        onClose();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      restoreRef.current?.focus();
    };
  }, [open, onClose]);

  if (!open) {
    return null;
  }

  return (
    <div className="ui-drawer" role="dialog" aria-modal="true" aria-label={title}>
      <button className="ui-drawer__scrim" aria-label="Close" onClick={onClose} />
      <div className="ui-drawer__panel" ref={panelRef} tabIndex={-1}>
        <header className="ui-panel__header">
          <h2 className="ui-panel__title">
            <Icon name="sliders" size={14} />
            {title}
          </h2>
          <IconButton icon="close" label="Close" onClick={onClose} />
        </header>
        <div className="ui-panel__body ui-scroll">{children}</div>
      </div>
    </div>
  );
}

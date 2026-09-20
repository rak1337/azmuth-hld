import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";

import { Icon, type IconName } from "./icons";
import { IconButton } from "./controls";

/** Props for a card. Padding is 8 so an inset child at radius 8 is concentric with the 16 radius. */
export interface CardProps {
  readonly children: ReactNode;
  readonly className?: string;
  /** Removes padding where the card holds a full-bleed list. */
  readonly flush?: boolean;
}

/** A raised surface. Depth comes from a shadow; borders stay for structure and state only. */
export function Card({ children, className, flush = false }: CardProps) {
  return (
    <div className={["ui-card", flush ? "ui-card--flush" : "", className ?? ""].filter(Boolean).join(" ")}>
      {children}
    </div>
  );
}

/** Props for a rail panel with a title and an optional header action. */
export interface PanelProps {
  readonly title: string;
  readonly icon?: IconName;
  readonly action?: ReactNode;
  readonly children: ReactNode;
  readonly className?: string;
  readonly headingId?: string;
}

/** A titled panel that owns its own scrolling body. */
export function Panel({ title, icon, action, children, className, headingId }: PanelProps) {
  return (
    <section
      className={["ui-panel", className ?? ""].filter(Boolean).join(" ")}
      aria-labelledby={headingId}
    >
      <header className="ui-panel__header">
        <h2 className="ui-panel__title" id={headingId}>
          {icon === undefined ? null : <Icon name={icon} size={14} strokeWidth={2} />}
          {title}
        </h2>
        {action}
      </header>
      <div className="ui-panel__body ui-scroll">{children}</div>
    </section>
  );
}

/** Props for a toolbar row. */
export interface ToolbarProps {
  readonly children: ReactNode;
  readonly className?: string;
  readonly label: string;
}

/** A horizontal control bar. Group with `ToolbarGroup` and separate with `ToolbarSeparator`. */
export function Toolbar({ children, className, label }: ToolbarProps) {
  return (
    <div className={["ui-toolbar", className ?? ""].filter(Boolean).join(" ")} role="toolbar" aria-label={label}>
      {children}
    </div>
  );
}

/** A group of related controls inside a toolbar. */
export function ToolbarGroup({ children }: { readonly children: ReactNode }) {
  return <div className="ui-toolbar__group">{children}</div>;
}

/** A hairline divider between toolbar groups or list sections. */
export function ToolbarSeparator() {
  return <span className="ui-toolbar__separator" aria-hidden="true" />;
}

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

/** Props for a split pane. */
export interface SplitPaneProps {
  readonly primary: ReactNode;
  readonly secondary: ReactNode;
  readonly secondaryWidth: number;
  readonly minSecondaryWidth: number;
  readonly maxSecondaryWidth: number;
  readonly onSecondaryWidthChange: (width: number) => void;
  readonly secondaryLabel: string;
}

/**
 * A horizontal split with a divider that can be dragged and moved with the arrow keys, so the width is
 * reachable without a pointer. The maximum width is capped by the caller to keep the primary surface
 * dominant.
 */
export function SplitPane({
  primary,
  secondary,
  secondaryWidth,
  minSecondaryWidth,
  maxSecondaryWidth,
  onSecondaryWidthChange,
  secondaryLabel,
}: SplitPaneProps) {
  const draggingRef = useRef(false);
  const [dragging, setDragging] = useState(false);

  const clamp = useCallback(
    (value: number) => Math.min(maxSecondaryWidth, Math.max(minSecondaryWidth, value)),
    [maxSecondaryWidth, minSecondaryWidth],
  );

  useEffect(() => {
    if (!dragging) {
      return;
    }
    const onMove = (event: PointerEvent) => {
      if (!draggingRef.current) {
        return;
      }
      onSecondaryWidthChange(clamp(window.innerWidth - event.clientX));
    };
    const onUp = () => {
      draggingRef.current = false;
      setDragging(false);
    };
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
    return () => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
    };
  }, [dragging, clamp, onSecondaryWidthChange]);

  return (
    <div className="ui-split">
      <div className="ui-split__primary">{primary}</div>
      <div
        className="ui-split__divider"
        role="separator"
        aria-orientation="vertical"
        aria-label={secondaryLabel}
        aria-valuenow={Math.round(secondaryWidth)}
        aria-valuemin={minSecondaryWidth}
        aria-valuemax={maxSecondaryWidth}
        tabIndex={0}
        onPointerDown={() => {
          draggingRef.current = true;
          setDragging(true);
        }}
        onKeyDown={(event) => {
          if (event.key === "ArrowLeft") {
            event.preventDefault();
            onSecondaryWidthChange(clamp(secondaryWidth + 16));
          }
          if (event.key === "ArrowRight") {
            event.preventDefault();
            onSecondaryWidthChange(clamp(secondaryWidth - 16));
          }
        }}
      />
      <div className="ui-split__secondary" style={{ width: secondaryWidth }}>
        {secondary}
      </div>
    </div>
  );
}

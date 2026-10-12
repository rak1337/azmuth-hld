import { useEffect, useRef, useState, type ReactNode } from "react";

import { Button, IconButton } from "./controls";
import { Icon, type IconName } from "./icons";

/** Tone of a toast. */
export type ToastTone = "info" | "ok" | "warn" | "error";

/** One toast. */
export interface Toast {
  readonly id: string;
  readonly tone: ToastTone;
  readonly title: string;
  readonly message?: string;
  /** An action the user can take in response, such as accepting an unverified document. */
  readonly action?: { readonly label: string; readonly run: () => void };
  /** Errors and warnings stay until dismissed; informational toasts expire. */
  readonly persistent?: boolean;
}

const TONE_ICON: Record<ToastTone, IconName> = {
  info: "info",
  ok: "check",
  warn: "alert",
  error: "alert",
};

const AUTO_DISMISS_MS = 6000;

function ToastRow({ toast, onDismiss }: { readonly toast: Toast; readonly onDismiss: (id: string) => void }) {
  const [leaving, setLeaving] = useState(false);
  const timerRef = useRef<number | null>(null);

  useEffect(() => {
    if (toast.persistent === true) {
      return;
    }
    timerRef.current = window.setTimeout(() => setLeaving(true), AUTO_DISMISS_MS);
    return () => {
      if (timerRef.current !== null) {
        window.clearTimeout(timerRef.current);
      }
    };
  }, [toast.persistent]);

  return (
    <div
      className={`ui-toast ui-toast--${toast.tone}`}
      data-leaving={leaving ? "true" : undefined}
      role={toast.tone === "error" ? "alert" : "status"}
      onAnimationEnd={() => {
        if (leaving) {
          onDismiss(toast.id);
        }
      }}
    >
      <span className="ui-toast__icon">
        <Icon name={TONE_ICON[toast.tone]} size={16} />
      </span>
      <div className="ui-toast__body">
        <p className="ui-toast__title">{toast.title}</p>
        {toast.message === undefined ? null : <p className="ui-toast__message">{toast.message}</p>}
        {toast.action === undefined ? null : (
          <div className="ui-toast__actions">
            <Button
              size="sm"
              variant="primary"
              onClick={() => {
                toast.action?.run();
                onDismiss(toast.id);
              }}
            >
              {toast.action.label}
            </Button>
          </div>
        )}
      </div>
      <IconButton icon="close" label="Dismiss" onClick={() => onDismiss(toast.id)} />
    </div>
  );
}

/** Props for the toast viewport. */
export interface ToastViewportProps {
  readonly toasts: readonly Toast[];
  readonly onDismiss: (id: string) => void;
}

/** The stack of live notices. It replaces the permanent audit region the previous surface used. */
export function ToastViewport({ toasts, onDismiss }: ToastViewportProps) {
  if (toasts.length === 0) {
    return null;
  }
  return (
    <div className="ui-toast-viewport" aria-live="polite" aria-label="Notices">
      {toasts.map((toast) => (
        <ToastRow key={toast.id} toast={toast} onDismiss={onDismiss} />
      ))}
    </div>
  );
}

/** Children rendered inside a labelled subsection of a panel body. */
export interface SectionProps {
  readonly title: string;
  readonly children: ReactNode;
}

/** A titled block inside a panel. */
export function Section({ title, children }: SectionProps) {
  return (
    <section style={{ marginBottom: "var(--space-4)" }}>
      <p className="ui-field__label" style={{ marginBottom: "var(--space-2)" }}>
        {title}
      </p>
      <div style={{ display: "flex", flexDirection: "column", gap: "var(--space-2)" }}>{children}</div>
    </section>
  );
}

import { useCallback, useRef, useState } from "react";

import type { Toast } from "./feedback";

/** Imperative toast controller returned by `useToasts`. */
export interface ToastController {
  readonly toasts: readonly Toast[];
  readonly push: (toast: Omit<Toast, "id">) => string;
  readonly dismiss: (id: string) => void;
  readonly clear: () => void;
}

/**
 * Owns the toast list.
 *
 * Ids come from a counter rather than a clock or a random source, so a test can predict them.
 */
export function useToasts(): ToastController {
  const [toasts, setToasts] = useState<readonly Toast[]>([]);
  const counterRef = useRef(0);

  const push = useCallback((toast: Omit<Toast, "id">) => {
    counterRef.current += 1;
    const id = `toast-${String(counterRef.current)}`;
    setToasts((current) => [...current, { ...toast, id }]);
    return id;
  }, []);

  const dismiss = useCallback((id: string) => {
    setToasts((current) => current.filter((toast) => toast.id !== id));
  }, []);

  const clear = useCallback(() => setToasts([]), []);

  return { toasts, push, dismiss, clear };
}

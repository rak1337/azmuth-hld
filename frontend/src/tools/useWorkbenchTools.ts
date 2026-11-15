/**
 * Workbench tools: export, share and component presentation.
 *
 * UI-006 built these as a header cluster. UI-005 removed the header — "one bar is the whole chrome" — so the
 * operations were lifted out of the chrome and into this hook, and the surfaces that own them now are the
 * ones UI-005 put commands on: the command palette carries the four exports, the share link and the present
 * toggle, and the selection overlay carries "present this component" for the thing the reader has selected.
 * `WorkbenchTools.tsx` keeps the cluster itself for the bar, so both paths run one implementation rather
 * than two that can drift.
 *
 * Three behaviours are UI-006's and are unchanged here:
 *
 * - **A share link is a fragment.** It is never sent to a server, so nothing about it leaves the machine
 *   until a person copies it. See `export/share.ts`.
 * - **A document arriving in the fragment is validated before it is applied**, exactly as a stored document
 *   or the built-in example is: the authoritative validator decides, an unreachable validator is not
 *   acceptance, and the user is asked before an unverified document is applied.
 * - **A refusal names itself.** `LabelTooLongError`, `MissingTokensError`, `RasteriseError` and
 *   `ShareLinkError` each carry their own cause, and the notice repeats it rather than saying "export failed".
 *
 * One key could not survive the merge unchanged. UI-006 put presentation on `p`; UI-005 already listens for
 * `p` to select the Pressure lens, in its shortcut sheet and in its own journeys. Presentation keeps a key
 * of its own — `w`, for walking the components — and the sheet lists it, so the sheet still states exactly
 * what the surface handles.
 */

import { useCallback, useEffect, useMemo, useRef, useState } from "react";

import type { Graph, NodeId } from "@azmuth-hld/contracts";
import type { Toast } from "@azmuth-hld/ui";

import {
  EXPORT_LABELS,
  MissingTokensError,
  ShareLinkError,
  canCompress,
  decodeShareValue,
  produceExport,
  readExportPalette,
  savePng,
  saveText,
  shareUrlFor,
  shareValueFromHash,
  type ExportFormat,
} from "../export";
import type { Point } from "../graph/model";
import { walkSteps } from "../presentation/walk";

/** The formats a menu offers, in the order a reader meets them. */
export const EXPORT_ORDER: readonly ExportFormat[] = ["png", "svg", "json", "mermaid"];

/** One line per format, saying what it is for rather than what it is. */
export const EXPORT_NOTES: Record<ExportFormat, string> = {
  png: "A picture of the canvas, at 2x",
  svg: "A picture that stays sharp at any size",
  json: "The document, for another tool; no layout",
  mermaid: "The diagram as text, for another editor",
};

/** The key that walks the graph one component at a time. UI-005's `p` is the Pressure lens. */
export const PRESENT_KEY = "w";

/** A message from a refusal, named. */
export function describeRefusal(error: unknown): string {
  if (error instanceof MissingTokensError || error instanceof ShareLinkError) {
    return error.message;
  }
  if (error instanceof Error) {
    return `${error.name}: ${error.message}`;
  }
  return "the operation failed for an unknown reason";
}

/** Options for the tools hook. */
export interface WorkbenchToolsOptions {
  readonly document: Graph;
  readonly layout: Readonly<Record<NodeId, Point>>;
  /** Applies a document the authoritative validator has accepted. */
  readonly onApply: (graph: Graph, successTitle: string) => Promise<void>;
  readonly onNotify: (toast: Omit<Toast, "id">) => string;
}

/** Everything the surfaces that offer a tool need, so there is one implementation of each. */
export interface WorkbenchToolsController {
  /** How many components the walk has, so a test and a reader can say. */
  readonly walkTotal: number;
  /** Whether presentation mode is on. */
  readonly presenting: boolean;
  /** Which component is on show, or `null` when presentation is off. */
  readonly presentedNodeId: NodeId | null;
  /** Position in the walk, for the card's own control. */
  readonly stepIndex: number;
  readonly setStepIndex: (index: number) => void;
  /** The format being produced, so a trigger can say it is busy. */
  readonly busy: ExportFormat | null;
  /** The last produced file, so the menu can mark it. */
  readonly lastProduced: string | null;
  /** Whether the share link was copied, so the control can say so in words. */
  readonly copied: boolean;
  /** A share link the clipboard refused, for a field the reader can copy instead. */
  readonly shareFallback: string | null;
  readonly dismissShareFallback: () => void;
  readonly exportNow: (format: ExportFormat) => void;
  readonly shareNow: () => void;
  /** Starts the walk, optionally at the component the reader has selected. */
  readonly startPresenting: (nodeId?: NodeId | null) => void;
  readonly closePresenting: () => void;
}

/**
 * Where the share control is. One value rather than a `copied` flag beside a fallback link, so the control
 * can never say "copied" while it also shows the link the clipboard refused.
 */
export type ShareStatus =
  | { readonly kind: "idle" }
  | { readonly kind: "copied" }
  | { readonly kind: "fallback"; readonly url: string };

const COPIED_FOR_MS = 2400;

/** The export, share and presentation operations, and the state each one shows. */
export function useWorkbenchTools({
  document,
  layout,
  onApply,
  onNotify,
}: WorkbenchToolsOptions): WorkbenchToolsController {
  // The element the theme is applied to, which is where the export palette is read from.
  const documentRoot = window.document.documentElement;
  const [busy, setBusy] = useState<ExportFormat | null>(null);
  const [lastProduced, setLastProduced] = useState<string | null>(null);
  const [share, setShare] = useState<ShareStatus>({ kind: "idle" });
  // One timer: a second copy restarts the "copied" window instead of an older timer cutting it short.
  const copiedTimerRef = useRef<number | undefined>(undefined);
  useEffect(() => () => { window.clearTimeout(copiedTimerRef.current); }, []);
  const [presenting, setPresenting] = useState(false);
  const [stepIndex, setStepIndex] = useState(0);

  const steps = useMemo(() => walkSteps(document, layout), [document, layout]);
  const walkTotal = steps.length;

  /**
   * The component on show, derived from the walk rather than stored.
   *
   * A stored id would go stale on the next edit; the walk's own ordinal is what the card prints, so it is
   * the walk that decides which component that ordinal names.
   */
  const presentedNodeId = presenting ? (steps[Math.min(Math.max(0, stepIndex), Math.max(0, walkTotal - 1))]?.node.id ?? null) : null;

  /** Applies a document carried in the address fragment, once per page load. */
  const shareAppliedRef = useRef(false);
  useEffect(() => {
    if (shareAppliedRef.current) {
      return;
    }
    shareAppliedRef.current = true;
    const value = shareValueFromHash(window.location.hash);
    if (value === null) {
      return;
    }
    void (async () => {
      try {
        const graph = await decodeShareValue(value);
        await onApply(graph, "Shared document loaded");
      } catch (error) {
        onNotify({
          tone: "error",
          title: "This share link could not be read",
          message: describeRefusal(error),
          persistent: true,
        });
      }
    })();
  }, [onApply, onNotify]);

  /** Presentation on its own key. UI-005's `p` is the Pressure lens, so this one is `w`. */
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent): void => {
      const target = event.target;
      const typing =
        target instanceof HTMLElement &&
        (target.tagName === "INPUT" ||
          target.tagName === "SELECT" ||
          target.tagName === "TEXTAREA" ||
          target.isContentEditable);
      if (typing || event.metaKey || event.ctrlKey || event.altKey) {
        return;
      }
      if (event.key.toLowerCase() !== PRESENT_KEY) {
        return;
      }
      event.preventDefault();
      setPresenting((open) => !open);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
    };
  }, []);

  const handleExport = useCallback(
    (format: ExportFormat) => {
      void (async () => {
        setBusy(format);
        try {
          const produced = await produceExport({
            format,
            graph: document,
            layout,
            palette: readExportPalette(documentRoot),
          });
          if (produced.blob === undefined) {
            saveText(produced.filename, produced.text ?? "", produced.format === "png" ? "svg" : produced.format);
          } else {
            savePng(produced.filename, produced.blob);
          }
          setLastProduced(produced.filename);
          onNotify({
            tone: "ok",
            title: `${EXPORT_LABELS[format]} exported`,
            message:
              produced.pixelWidth === undefined
                ? produced.filename
                : `${produced.filename} · ${String(produced.pixelWidth)}×${String(produced.pixelHeight)} pixels`,
          });
        } catch (error) {
          onNotify({
            tone: "error",
            title: `${EXPORT_LABELS[format]} export refused`,
            message: describeRefusal(error),
            persistent: true,
          });
        } finally {
          setBusy(null);
        }
      })();
    },
    [document, layout, onNotify],
  );

  const handleShare = useCallback(() => {
    void (async () => {
      try {
        const url = await shareUrlFor(document, window.location.href);
        try {
          await navigator.clipboard.writeText(url);
          window.clearTimeout(copiedTimerRef.current);
          setShare({ kind: "copied" });
          copiedTimerRef.current = window.setTimeout(() => { setShare((now) => (now.kind === "copied" ? { kind: "idle" } : now)); }, COPIED_FOR_MS);
          onNotify({
            tone: "ok",
            title: "Share link copied",
            message: canCompress()
              ? `The document is compressed into the address, which is never sent to a server. ${String(url.length)} characters.`
              : `The document is in the address, which is never sent to a server. ${String(url.length)} characters.`,
          });
        } catch {
          // A browser that refuses the clipboard still gets a link: it is shown, selected, ready to copy.
          window.clearTimeout(copiedTimerRef.current);
          setShare({ kind: "fallback", url });
          onNotify({
            tone: "warn",
            title: "The clipboard was refused",
            message: "The link is shown beside the toolbar instead. It is never sent to a server.",
          });
        }
      } catch (error) {
        onNotify({ tone: "error", title: "This document could not be linked", message: describeRefusal(error), persistent: true });
      }
    })();
  }, [document, onNotify]);

  const dismissShareFallback = useCallback(() => {
    setShare((now) => (now.kind === "fallback" ? { kind: "idle" } : now));
  }, []);

  const startPresenting = useCallback(
    (nodeId: NodeId | null = null) => {
      if (nodeId !== null) {
        const at = walkSteps(document, layout).findIndex((step) => step.node.id === nodeId);
        setStepIndex(at < 0 ? 0 : at);
      } else {
        setStepIndex(0);
      }
      setPresenting(true);
    },
    [document, layout],
  );

  const closePresenting = useCallback(() => {
    setPresenting(false);
  }, []);

  return {
    walkTotal,
    presenting,
    presentedNodeId,
    stepIndex,
    setStepIndex,
    busy,
    lastProduced,
    copied: share.kind === "copied",
    shareFallback: share.kind === "fallback" ? share.url : null,
    dismissShareFallback,
    exportNow: handleExport,
    shareNow: handleShare,
    startPresenting,
    closePresenting,
  };
}

/**
 * The workbench's tools: export, share and presentation.
 *
 * One component rather than three, because they share the properties that are easy to get wrong: each is an
 * operation that can be refused, each has to say which refusal it hit, and each has to leave the surface
 * exactly as it found it. The cluster is the whole of UI-006's chrome, so it stays small, sits in the header
 * beside the theme control, and reduces to three controls.
 *
 * The states each control defines, all of them walked in the browser journey:
 *
 * | Control | States |
 * | --- | --- |
 * | Export trigger | hover, focus-visible, active (pressed), disabled while a file is being produced, busy |
 * | Export item | hover, focus-visible, active, disabled with a stated reason, chosen |
 * | Share | hover, focus-visible, active, copied, and a fallback field when the clipboard is refused |
 * | Present | hover, focus-visible, active, on or off, each with its own label |
 *
 * Three behaviours worth naming:
 *
 * - **A share link is a fragment.** It is never sent to a server, so nothing about it leaves the machine
 *   until a person copies it. See `export/share.ts`.
 * - **A document arriving in the fragment is validated before it is applied**, exactly as a stored document
 *   or the built-in example is: the authoritative validator decides, an unreachable validator is not
 *   acceptance, and the user is asked before an unverified document is applied.
 * - **A refusal names itself.** `LabelTooLongError`, `MissingTokensError`, `RasteriseError` and
 *   `ShareLinkError` each carry their own cause, and the notice repeats it rather than saying "export failed".
 */

import { useCallback, useEffect, useMemo, useRef, useState } from "react";

import type { Graph, NodeId } from "@azmuth-hld/contracts";
import { Button, Icon, IconButton, type Toast } from "@azmuth-hld/ui";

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
import { PresentationMode } from "../presentation/PresentationMode";
import { walkSteps } from "../presentation/walk";

/** The formats a menu offers, in the order a reader meets them. */
const EXPORT_ORDER: readonly ExportFormat[] = ["png", "svg", "json", "mermaid"];

/** One line per format, saying what it is for rather than what it is. */
const EXPORT_NOTES: Record<ExportFormat, string> = {
  png: "A picture of the canvas, at 2x",
  svg: "A picture that stays sharp at any size",
  json: "The document, for another tool; no layout",
  mermaid: "The diagram as text, for another editor",
};

const EXPORT_ICONS: Record<ExportFormat, "image" | "bezier" | "list" | "code"> = {
  png: "image",
  svg: "bezier",
  json: "list",
  mermaid: "code",
};

/** Which formats need a layout to draw. The document formats do not. */
function drawable(format: ExportFormat): boolean {
  return format === "png" || format === "svg";
}

/** Props for the tool cluster. */
export interface WorkbenchToolsProps {
  readonly document: Graph;
  readonly layout: Readonly<Record<NodeId, Point>>;
  /** Applies a document the authoritative validator has accepted. */
  readonly onApply: (graph: Graph, successTitle: string) => Promise<void>;
  readonly onNotify: (toast: Omit<Toast, "id">) => string;
  /** Called with the component on show, or `null` when presentation is off. */
  readonly onPresentNode: (id: NodeId | null) => void;
}

/** A message from a refusal, named. */
function describe(error: unknown): string {
  if (error instanceof MissingTokensError || error instanceof ShareLinkError) {
    return error.message;
  }
  if (error instanceof Error) {
    return `${error.name}: ${error.message}`;
  }
  return "the operation failed for an unknown reason";
}

/** The export, share and presentation controls. */
export function WorkbenchTools({ document, layout, onApply, onNotify, onPresentNode }: WorkbenchToolsProps) {
  // The element the theme is applied to, which is where the export palette is read from.
  const documentRoot = window.document.documentElement;
  const [menuOpen, setMenuOpen] = useState(false);
  const [busy, setBusy] = useState<ExportFormat | null>(null);
  const [lastProduced, setLastProduced] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [shareFallback, setShareFallback] = useState<string | null>(null);
  const [presenting, setPresenting] = useState(false);
  const [stepIndex, setStepIndex] = useState(0);

  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const menuRef = useRef<HTMLDivElement | null>(null);

  const nodeCount = document.nodes.length;
  const total = useMemo(() => walkSteps(document, layout).length, [document, layout]);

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
          message: describe(error),
          persistent: true,
        });
      }
    })();
  }, [onApply, onNotify]);

  // A menu that is open is a menu the keyboard is in, so Escape closes it and the trigger takes focus back.
  useEffect(() => {
    if (!menuOpen) {
      return;
    }
    const onKeyDown = (event: KeyboardEvent): void => {
      if (event.key !== "Escape") {
        return;
      }
      event.stopPropagation();
      setMenuOpen(false);
      triggerRef.current?.focus();
    };
    const onPointerDown = (event: PointerEvent): void => {
      const target = event.target;
      if (target instanceof Node && menuRef.current !== null && !menuRef.current.contains(target)) {
        setMenuOpen(false);
      }
    };
    window.addEventListener("keydown", onKeyDown, true);
    window.addEventListener("pointerdown", onPointerDown);
    return () => {
      window.removeEventListener("keydown", onKeyDown, true);
      window.removeEventListener("pointerdown", onPointerDown);
    };
  }, [menuOpen]);

  /** Presentation on `p`. UI-005 owns the transport keys; this one is claimed here and stated in the packet. */
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent): void => {
      const target = event.target;
      const typing =
        target instanceof HTMLElement &&
        (target.tagName === "INPUT" || target.tagName === "SELECT" || target.tagName === "TEXTAREA" || target.isContentEditable);
      if (typing || event.metaKey || event.ctrlKey || event.altKey) {
        return;
      }
      if (event.key !== "p" && event.key !== "P") {
        return;
      }
      event.preventDefault();
      setPresenting((open) => {
        const next = !open;
        if (!next) {
          onPresentNode(null);
        }
        return next;
      });
    };
    window.addEventListener("keydown", onKeyDown);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [onPresentNode]);

  // The canvas dims everything but this component. Announced upward so the canvas owns its own attributes.
  useEffect(() => {
    if (!presenting) {
      onPresentNode(null);
      return;
    }
    const step = walkSteps(document, layout)[stepIndex];
    onPresentNode(step?.node.id ?? null);
  }, [presenting, stepIndex, document, layout, onPresentNode]);

  const closePresenting = useCallback(() => {
    setPresenting(false);
    onPresentNode(null);
  }, [onPresentNode]);

  const handleExport = useCallback(
    async (format: ExportFormat) => {
      setBusy(format);
      setMenuOpen(false);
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
          message: describe(error),
          persistent: true,
        });
      } finally {
        setBusy(null);
      }
    },
    [document, layout, onNotify],
  );

  const handleShare = useCallback(async () => {
    try {
      const url = await shareUrlFor(document, window.location.href);
      try {
        await navigator.clipboard.writeText(url);
        setShareFallback(null);
        setCopied(true);
        window.setTimeout(() => setCopied(false), 2400);
        onNotify({
          tone: "ok",
          title: "Share link copied",
          message: canCompress()
            ? `The document is compressed into the address, which is never sent to a server. ${String(url.length)} characters.`
            : `The document is in the address, which is never sent to a server. ${String(url.length)} characters.`,
        });
      } catch {
        // A browser that refuses the clipboard still gets a link: it is shown, selected, ready to copy.
        setShareFallback(url);
        onNotify({
          tone: "warn",
          title: "The clipboard was refused",
          message: "The link is shown below the toolbar instead. It is never sent to a server.",
        });
      }
    } catch (error) {
      onNotify({ tone: "error", title: "This document could not be linked", message: describe(error), persistent: true });
    }
  }, [document, onNotify]);

  const busyLabel = busy === null ? null : `${EXPORT_LABELS[busy]}…`;

  return (
    <>
      <div className="tools" data-testid="workbench-tools">
        <div className="tools__menu-host" ref={menuRef}>
          <Button
            ref={triggerRef}
            icon="download"
            aria-haspopup="menu"
            aria-expanded={menuOpen}
            aria-busy={busy !== null}
            onClick={() => setMenuOpen((open) => !open)}
            data-testid="export-trigger"
          >
            {busyLabel ?? "Export"}
          </Button>
          {menuOpen ? (
            <div className="tools__menu" role="menu" aria-label="Export the document" data-testid="export-menu">
              {EXPORT_ORDER.map((format) => {
                const unavailable = drawable(format) && nodeCount === 0;
                return (
                  <button
                    key={format}
                    type="button"
                    role="menuitem"
                    className="tools__item"
                    disabled={unavailable || busy !== null}
                    title={
                      unavailable
                        ? "There is nothing to draw yet: this document declares no components"
                        : EXPORT_NOTES[format]
                    }
                    onClick={() => {
                      void handleExport(format);
                    }}
                    data-testid={`export-${format}`}
                  >
                    <span className="tools__item-icon" aria-hidden="true">
                      <Icon name={EXPORT_ICONS[format]} size={15} strokeWidth={2} />
                    </span>
                    <span className="tools__item-text">
                      <span className="tools__item-name">{EXPORT_LABELS[format]}</span>
                      <span className="tools__item-note">
                        {unavailable ? "Nothing to draw yet" : EXPORT_NOTES[format]}
                      </span>
                    </span>
                    {lastProduced?.endsWith(`.${format === "mermaid" ? "mmd" : format}`) === true ? (
                      <span className="tools__item-done">last</span>
                    ) : null}
                  </button>
                );
              })}
            </div>
          ) : null}
        </div>

        <Button
          icon={copied ? "check" : "share"}
          onClick={() => void handleShare()}
          aria-live="polite"
          data-testid="share-link"
        >
          {copied ? "Copied" : "Share"}
        </Button>

        <Button
          icon="present"
          aria-pressed={presenting}
          onClick={() => {
            if (presenting) {
              closePresenting();
              return;
            }
            setStepIndex(0);
            setPresenting(true);
          }}
          data-testid="present-toggle"
        >
          {presenting ? "Exit presentation" : "Present"}
        </Button>
      </div>

      {shareFallback === null ? null : (
        <div className="tools__share-fallback" data-testid="share-fallback">
          <label className="tools__share-label" htmlFor="share-fallback-field">
            {`Share link (${String(shareFallback.length)} characters, never sent to a server)`}
          </label>
          <input
            id="share-fallback-field"
            className="tools__share-field"
            readOnly
            value={shareFallback}
            onFocus={(event) => event.currentTarget.select()}
            data-testid="share-field"
          />
          <IconButton icon="close" label="Dismiss the share link" onClick={() => setShareFallback(null)} />
        </div>
      )}

      {presenting ? (
        <PresentationMode
          document={document}
          layout={layout}
          stepIndex={stepIndex}
          onStepIndexChange={setStepIndex}
          onExit={closePresenting}
        />
      ) : null}

      {/* The walk's length, readable by a test and by assistive technology, without printing it twice. */}
      <span className="ui-visually-hidden" data-testid="walk-total">{`${String(total)} components`}</span>
    </>
  );
}


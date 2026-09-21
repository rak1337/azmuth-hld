/**
 * The workbench's tools: export, share and presentation.
 *
 * The operations and their state live in `useWorkbenchTools`, because UI-005's surface offers them from more
 * than one place: the command palette carries every command, the selection overlay presents the component
 * the reader has selected, and this is the cluster the bar shows. One implementation, three ways in.
 *
 * The cluster is the whole of UI-006's chrome, so it is small and reduces to three controls.
 *
 * The states each control defines, all of them walked in the browser journey:
 *
 * | Control | States |
 * | --- | --- |
 * | Export trigger | hover, focus-visible, active (pressed), disabled while a file is being produced, busy |
 * | Export item | hover, focus-visible, active, disabled with a stated reason, chosen |
 * | Share | hover, focus-visible, active, copied, and a fallback field when the clipboard is refused |
 * | Present | hover, focus-visible, active, on or off, each with its own label |
 */

import { useEffect, useRef, useState } from "react";

import type { Graph, NodeId } from "@azmuth-hld/contracts";
import { Button, Icon, IconButton } from "@azmuth-hld/ui";

import { EXPORT_LABELS, type ExportFormat } from "../export";
import type { Point } from "../graph/model";
import { PresentationMode } from "../presentation/PresentationMode";
import { EXPORT_NOTES, EXPORT_ORDER, type WorkbenchToolsController } from "./useWorkbenchTools";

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
  /** The controller from `useWorkbenchTools`, so the palette and the cluster share one state. */
  readonly tools: WorkbenchToolsController;
}

/** The export, share and presentation controls. */
export function WorkbenchTools({ document, layout, tools }: WorkbenchToolsProps) {
  const [menuOpen, setMenuOpen] = useState(false);
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const menuRef = useRef<HTMLDivElement | null>(null);

  const nodeCount = document.nodes.length;
  const busyLabel = tools.busy === null ? null : `${EXPORT_LABELS[tools.busy]}…`;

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

  return (
    <>
      <div className="tools" data-testid="workbench-tools">
        <div className="tools__menu-host" ref={menuRef}>
          <Button
            ref={triggerRef}
            icon="download"
            aria-haspopup="menu"
            aria-expanded={menuOpen}
            aria-busy={tools.busy !== null}
            onClick={() => {
              setMenuOpen((open) => !open);
            }}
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
                    disabled={unavailable || tools.busy !== null}
                    title={
                      unavailable
                        ? "There is nothing to draw yet: this document declares no components"
                        : EXPORT_NOTES[format]
                    }
                    onClick={() => {
                      setMenuOpen(false);
                      tools.exportNow(format);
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
                    {tools.lastProduced?.endsWith(`.${format === "mermaid" ? "mmd" : format}`) === true ? (
                      <span className="tools__item-done">last</span>
                    ) : null}
                  </button>
                );
              })}
            </div>
          ) : null}
        </div>

        <Button
          icon={tools.copied ? "check" : "share"}
          onClick={tools.shareNow}
          aria-live="polite"
          data-testid="share-link"
        >
          {tools.copied ? "Copied" : "Share"}
        </Button>

        <Button
          icon="present"
          aria-pressed={tools.presenting}
          onClick={() => {
            if (tools.presenting) {
              tools.closePresenting();
              return;
            }
            tools.startPresenting();
          }}
          data-testid="present-toggle"
        >
          {tools.presenting ? "Exit presentation" : "Present"}
        </Button>
      </div>

      {tools.shareFallback === null ? null : (
        <div className="tools__share-fallback" data-testid="share-fallback">
          <label className="tools__share-label" htmlFor="share-fallback-field">
            {`Share link (${String(tools.shareFallback.length)} characters, never sent to a server)`}
          </label>
          <input
            id="share-fallback-field"
            className="tools__share-field"
            readOnly
            value={tools.shareFallback}
            onFocus={(event) => event.currentTarget.select()}
            data-testid="share-field"
          />
          <IconButton icon="close" label="Dismiss the share link" onClick={tools.dismissShareFallback} />
        </div>
      )}

      {tools.presenting ? (
        <PresentationMode
          document={document}
          layout={layout}
          stepIndex={tools.stepIndex}
          onStepIndexChange={tools.setStepIndex}
          onExit={tools.closePresenting}
        />
      ) : null}

      {/*
        * The walk's length, readable by a test and by assistive technology. Worded so it does not repeat the
        * status bar's own "N components" figure verbatim: two identical strings on one page make an exact
        * text query ambiguous, which is a defect in the surface rather than in the query.
        */}
      <span className="ui-visually-hidden" data-testid="walk-total">{`Walk: ${String(tools.walkTotal)} components`}</span>
    </>
  );
}

import { useEffect, useLayoutEffect, useRef, type MutableRefObject, type RefObject } from "react";

import type { NodeId } from "@azmuth-hld/contracts";
import { Icon } from "@azmuth-hld/ui";

import type { Selection } from "../../graph/model";
import type { AlignCommand } from "../Canvas";
import type { CanvasMenu } from "./popover";

/**
 * The right-click menu on the pane or on a component.
 *
 * It stays inside the canvas as the canvas resizes, takes focus when it opens, moves focus with the
 * arrow keys and closes on Escape, Tab or a pointer press outside it.
 */
export function CanvasContextMenu({
  menu,
  hostRef,
  selectedIdsRef,
  onClose,
  onSelect,
  onDeleteSelection,
  onAddComponent,
  onTidy,
  onResetLayout,
  onFit,
  onAlign,
}: {
  readonly menu: CanvasMenu;
  readonly hostRef: RefObject<HTMLDivElement | null>;
  /** The multi-selection at the time the menu renders; the align items act on it. */
  readonly selectedIdsRef: MutableRefObject<readonly NodeId[]>;
  /** Closes the menu. Stable, so opening the menu does not re-run its effects. */
  readonly onClose: () => void;
  readonly onSelect: (selection: Selection | null) => void;
  readonly onDeleteSelection?: ((selection: Selection) => void) | undefined;
  readonly onAddComponent: (at: CanvasMenu) => void;
  readonly onTidy?: (() => void) | undefined;
  readonly onResetLayout?: (() => void) | undefined;
  readonly onFit: () => void;
  readonly onAlign?: ((command: AlignCommand, ids: readonly NodeId[]) => void) | undefined;
}) {
  const menuRef = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    if (menuRef.current === null || hostRef.current === null) return;
    const element = menuRef.current;
    const clamp = () => {
      const host = hostRef.current?.getBoundingClientRect();
      if (host === undefined) return;
      const box = element.getBoundingClientRect();
      const x = Math.max(8, Math.min(menu.x, host.width - box.width - 8));
      const y = Math.max(8, Math.min(menu.y, host.height - box.height - 8));
      element.style.transform = `translate(${x - menu.x}px, ${y - menu.y}px)`;
    };
    clamp();
    const observer = new ResizeObserver(clamp);
    observer.observe(hostRef.current); observer.observe(element);
    return () => observer.disconnect();
  }, [hostRef, menu]);
  useEffect(() => {
    menuRef.current?.querySelector<HTMLButtonElement>('[role="menuitem"]')?.focus();
    const dismiss = (event: PointerEvent) => { if (event.target instanceof Element && !menuRef.current?.contains(event.target)) onClose(); };
    document.addEventListener("pointerdown", dismiss);
    return () => document.removeEventListener("pointerdown", dismiss);
  }, [menu, onClose]);
  return (
    <div
      ref={menuRef}
      className="canvas-menu"
      role="menu"
      aria-label={menu.kind === "node" ? "Component actions" : "Canvas actions"}
      onKeyDown={event => {
        event.stopPropagation();
        if (event.key === "Escape") { event.preventDefault(); onClose(); hostRef.current?.focus({ preventScroll: true }); }
        if (event.key === "Tab") onClose();
        const items = [...event.currentTarget.querySelectorAll<HTMLButtonElement>('[role="menuitem"]:not(:disabled)')];
        const index = items.indexOf(document.activeElement as HTMLButtonElement);
        if (["ArrowDown", "ArrowUp", "Home", "End"].includes(event.key) && items.length > 0) {
          event.preventDefault();
          const next = event.key === "Home" ? 0 : event.key === "End" ? items.length - 1 : (index + (event.key === "ArrowDown" ? 1 : -1) + items.length) % items.length;
          items[next]?.focus();
        }
      }}
      data-testid="canvas-menu"
      style={{ left: `${String(menu.x)}px`, top: `${String(menu.y)}px` }}
    >
      {menu.kind === "node" ? (
        <>
          <button
            type="button"
            role="menuitem"
            data-testid="canvas-menu-centre"
            onClick={() => {
              onSelect({ kind: "node", id: menu.id });
              onClose();
            }}
          >
            <Icon name="cursor" size={13} /> Select component
          </button>
          <button
            type="button"
            role="menuitem"
            data-testid="canvas-menu-delete"
            onClick={() => {
              onDeleteSelection?.({ kind: "node", id: menu.id });
              onClose();
            }}
          >
            <Icon name="trash" size={13} /> Delete component
          </button>
        </>
      ) : (
        <>
          <button
            type="button"
            role="menuitem"
            data-testid="canvas-menu-add"
            onClick={() => {
              onAddComponent(menu);
              onClose();
            }}
          >
            <Icon name="plus" size={13} /> Add a component…
          </button>
          <button
            type="button"
            role="menuitem"
            data-testid="canvas-menu-tidy"
            onClick={() => {
              onTidy?.();
              onClose();
            }}
          >
            <Icon name="tidy" size={13} /> Tidy up
          </button>
          <button
            type="button"
            role="menuitem"
            data-testid="canvas-menu-reset"
            onClick={() => {
              onResetLayout?.();
              onClose();
            }}
          >
            <Icon name="grid" size={13} /> Reset layout
          </button>
          <button
            type="button"
            role="menuitem"
            data-testid="canvas-menu-fit"
            onClick={() => {
              onFit();
              onClose();
            }}
          >
            <Icon name="search" size={13} /> Fit the view
          </button>
          {selectedIdsRef.current.length < 2
            ? null
            : (
                <>
                  <span className="canvas-menu__label">{`Align ${String(selectedIdsRef.current.length)} selected`}</span>
                  {(["left", "right", "top", "bottom", "distribute-x", "distribute-y"] as const).map((command) => (
                    <button
                      key={command}
                      type="button"
                      role="menuitem"
                      data-testid={`canvas-menu-align-${command}`}
                      onClick={() => {
                        onAlign?.(command, selectedIdsRef.current);
                        onClose();
                      }}
                    >
                      <Icon name="grid" size={13} /> {command.replace("-", " ")}
                    </button>
                  ))}
                </>
              )}
        </>
      )}
    </div>
  );
}

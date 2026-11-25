/** The canvas's popovers: only one of the quick-add, the context menu and the wire chooser shows at a time. */
import type { NodeId } from "@azmuth-hld/contracts";

import type { Point } from "../../graph/model";

export interface QuickAddAt { readonly x: number; readonly y: number; readonly point: Point; readonly source?: NodeId; readonly reverse?: boolean }
export type CanvasMenu =
  | { readonly kind: "pane"; readonly x: number; readonly y: number }
  | { readonly kind: "node"; readonly x: number; readonly y: number; readonly id: NodeId };
export interface WirePickerAt { readonly ids: readonly string[]; readonly x: number; readonly y: number; readonly restoreId: string }
export type CanvasPopover =
  | { readonly kind: "quick-add"; readonly at: QuickAddAt }
  | { readonly kind: "menu"; readonly at: CanvasMenu }
  | { readonly kind: "wires"; readonly at: WirePickerAt };

/** Opens `kind` in place of whatever is open, or closes it only while it is still the one showing. */
export function popoverUpdate(kind: CanvasPopover["kind"], at: CanvasPopover["at"] | null) {
  return (current: CanvasPopover | null): CanvasPopover | null => {
    if (at !== null) return { kind, at } as CanvasPopover;
    return current?.kind === kind ? null : current;
  };
}

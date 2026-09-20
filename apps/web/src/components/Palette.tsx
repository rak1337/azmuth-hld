/**
 * The kind palette.
 *
 * All seven kinds are always visible, so an empty document has an obvious way to get started and the
 * surface never needs a wall of instructional text.
 */

import type { NodeKind } from "@azmuth-hld/contracts";
import { Icon } from "@azmuth-hld/ui";

import { NODE_KINDS, NODE_KIND_COLOR_VAR, NODE_KIND_ICONS, NODE_KIND_LABELS } from "../graph/model";

/** Props for the palette. */
export interface PaletteProps {
  readonly onAdd: (kind: NodeKind) => void;
}

/** A grid of the seven node kinds. Adding one places it at the centre of the current view. */
export function Palette({ onAdd }: PaletteProps) {
  return (
    <div className="palette" role="group" aria-label="Add a component">
      {NODE_KINDS.map((kind) => (
        <button
          key={kind}
          type="button"
          className="palette__item"
          style={{ ["--node-accent" as string]: `var(${NODE_KIND_COLOR_VAR[kind]})` }}
          onClick={() => onAdd(kind)}
        >
          <Icon name={NODE_KIND_ICONS[kind]} size={15} />
          <span>{NODE_KIND_LABELS[kind]}</span>
        </button>
      ))}
    </div>
  );
}

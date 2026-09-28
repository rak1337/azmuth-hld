/**
 * The status bar.
 *
 * It reports counts, what is selected and whether the document has been checked, in figures rather than
 * sentences. Nothing here is developer prose.
 */

import type { Graph } from "@azmuth-hld/contracts";
import { Badge, Icon } from "@azmuth-hld/ui";

import type { Selection } from "../graph/model";

/** Outcome of the last validation attempt. */
export type ValidationState =
  | { readonly kind: "unchecked" }
  | { readonly kind: "checking" }
  | { readonly kind: "valid" }
  | { readonly kind: "invalid"; readonly errors: number }
  | { readonly kind: "unreachable" };

/** Props for the status bar. */
export interface StatusBarProps {
  readonly document: Graph;
  readonly selection: Selection | null;
  readonly validation: ValidationState;
}

/** Counts, selection and validation state for the current document. */
export function StatusBar({ document, selection, validation }: StatusBarProps) {
  return (
    <div className="statusbar">
      <div className="statusbar__group">
        <span className="statusbar__figure ui-tabular">{`${String(document.nodes.length)} components`}</span>
        <span className="statusbar__figure ui-tabular">{`${String(document.edges.length)} relationships`}</span>
        <span className="statusbar__figure ui-tabular">{document.graph_id}</span>
      </div>
      <div className="statusbar__group">
        {selection === null ? (
          <span className="statusbar__figure">Nothing selected</span>
        ) : (
          <Badge tone="accent">{`Selected ${selection.kind} ${selection.id}`}</Badge>
        )}
        {validation.kind === "valid" ? (
          <Badge tone="ok" dot>
            Checked by the validator
          </Badge>
        ) : validation.kind === "invalid" ? (
          <Badge tone="error" dot>
            {`${String(validation.errors)} validation error(s)`}
          </Badge>
        ) : validation.kind === "unreachable" ? (
          <Badge tone="warn" dot>
            Validation unavailable, not checked
          </Badge>
        ) : validation.kind === "checking" ? (
          <Badge tone="neutral" dot>
            Checking
          </Badge>
        ) : (
          <Badge tone="neutral" dot>
            Not checked yet
          </Badge>
        )}
      </div>
      <div className="statusbar__group">
        <span className="statusbar__hint">
          <Icon name="keyboard" size={13} />
          Delete removes · ⌘Z undoes · Esc deselects
        </span>
      </div>
    </div>
  );
}

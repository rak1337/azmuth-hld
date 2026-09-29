/**
 * The template picker.
 *
 * The empty canvas is where a first-time visitor decides whether this tool is worth their time, and an
 * empty rectangle is a bad answer: the competing drawing tools ship a gallery, so the workbench opens on
 * a real architecture instead. One click loads a 24- or 25-component system that the repository's own
 * checks already validate.
 *
 * Nothing is loaded until the authoritative validator accepts it: the picker calls the same
 * `applyValidated` path the built-in example uses, so an unreachable validator is never silent
 * acceptance and the reader is asked before anything is applied.
 */

import type { Graph } from "@azmuth-hld/contracts";

import { ARCHITECTURE_TEMPLATES } from "../graph/architectures";

/** Props for the template list. */
export interface TemplateListProps {
  /** Applies a template, after the authoritative validator has accepted it. */
  readonly onOpen: (graph: Graph, label: string) => void;
}

/** The six reference architectures, as buttons with their own counts. */
export function TemplateList({ onOpen }: TemplateListProps) {
  return (
    <ul className="templates__list" data-testid="template-list">
      {ARCHITECTURE_TEMPLATES.map((template, index) => (
        <li key={template.id}>
          <button
            type="button"
            className="templates__item"
            data-testid={`template-${template.id}`}
            title={template.note}
            onClick={() => {
              onOpen(template.graph, template.label);
            }}
          >
            <span className="templates__name"><span className="templates__index ui-tabular" aria-hidden="true">{String(index + 1).padStart(2, "0")}</span><span className="templates__label">{template.label}</span></span>
            <span className="templates__figures ui-tabular">
              {`${String(template.components)} components · ${String(template.relationships)} relationships`}
            </span>
          </button>
        </li>
      ))}
    </ul>
  );
}

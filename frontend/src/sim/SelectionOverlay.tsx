/**
 * The selection overlay.
 *
 * The design replaces the fixed inspector rail with a card anchored to the thing that is selected, and
 * this is its shell. It appears on selection and leaves when the selection is cleared, which is what makes
 * five permanent regions two.
 *
 * The content is the same content the rail held — the editor's fields, the run's interior for the station,
 * the drill-down and the levers — plus the named design checks the component fails, which are shown beside
 * the fields that would fix them rather than in a separate panel.
 */

import { useState, type ReactNode } from "react";

import { Icon } from "@azmuth-hld/ui";

/** Props for the shell. */
export interface SelectionOverlayProps {
  readonly title: string;
  readonly subtitle: string;
  /** Named design checks for the selection, each naming the rule it implements. */
  readonly checks?: readonly string[];
  /**
   * Presents the selected component, when the selection is a component.
   *
   * UI-006's presentation mode was a header control; UI-005 removed the header and this overlay is where a
   * component's own actions live, so "present this one" belongs here rather than in permanent chrome.
   */
  readonly onPresent?: () => void;
  readonly onClose: () => void;
  readonly children: ReactNode;
}

/** The floating card beside the selected component or relationship. */
export function SelectionOverlay({ title, subtitle, checks = [], onPresent, onClose, children }: SelectionOverlayProps) {
  const [expanded, setExpanded] = useState(false);
  return (
    <aside className={`selection-panel${expanded ? " selection-panel--expanded" : ""}`} data-testid="selection-overlay" aria-label={`Selection: ${title}`}>
      <header className="selection-panel__head">
        <div className="selection-panel__titles">
          <p className="selection-panel__title" data-testid="selection-title">
            {title}
          </p>
          <p className="selection-panel__subtitle">{subtitle}</p>
        </div>
        {onPresent === undefined ? null : (
          <button
            type="button"
            className="selection-panel__present"
            data-testid="selection-present"
            title="Walk the graph one component at a time, starting here"
            onClick={onPresent}
          >
            <Icon name="present" size={14} /> Present
          </button>
        )}
        <button type="button" className="selection-panel__close" data-testid="selection-close" aria-label="Clear the selection" onClick={onClose}>
          <Icon name="close" size={14} />
        </button>
      </header>
      <button
        type="button"
        className="selection-panel__expand"
        aria-expanded={expanded}
        aria-controls="selection-panel-body"
        onClick={() => setExpanded((value) => !value)}
      >
        {expanded ? "Show less" : "Expand details"}
      </button>
      {checks.length === 0 ? null : (
        <ul className="selection-panel__checks" data-testid="selection-checks">
          {checks.map((check) => (
            <li key={check}>
              <Icon name="alert" size={13} />
              <span>{check}</span>
            </li>
          ))}
        </ul>
      )}
      <div id="selection-panel-body" className="selection-panel__body ui-scroll" data-testid="inspector-scroll">
        {children}
      </div>
    </aside>
  );
}

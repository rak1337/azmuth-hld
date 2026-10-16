/**
 * The component palette and the relationship picker.
 *
 * Thirty-four kinds do not fit a rail, so they are grouped by the family that decides their tier and
 * their interior, and a filter narrows them. Every entry is rendered as icon, family hue and caption,
 * so a WAF, a vector store and a training job are not the same card with a different word on it.
 *
 * The list itself is the contract's. `NODE_KINDS` is re-exported from the generated contracts package
 * and `FAMILY_MEMBERS` is computed from it, so the palette cannot offer fewer kinds than the contract
 * declares — which is exactly how it came to offer seven of thirty-four.
 *
 * The relationship list is the contract's fifteen, each annotated with how many kind pairs the
 * generated matrix permits. When a component is selected, the count is taken from that component's own
 * kind, and a relationship the matrix forbids from it is disabled with the reason stated. Selecting one
 * chooses the relationship the next drawn connection uses; it is view state and never enters a document.
 */

import { useMemo, useState } from "react";

import type { NodeKind, Relationship } from "@azmuth-hld/contracts";
import { Icon } from "@azmuth-hld/ui";

import {
  familyColorValue,
  familyOf,
  FAMILY_ICON,
  FAMILY_LABELS,
  FAMILY_MEMBERS,
  FAMILY_NOTES,
  NODE_FAMILIES,
  NODE_KIND_ICONS,
} from "../graph/families";
import { NODE_KINDS, NODE_KIND_CAPTIONS, NODE_KIND_LABELS, RELATIONSHIPS, relationshipLabel } from "../graph/model";
import { permittedPairCount, permittedTargetsFor } from "../graph/matrix";

/** Props for the palette. */
export interface PaletteProps {
  readonly onAdd: (kind: NodeKind) => void;
  /**
   * The filter, controlled from outside when the palette is the body of the command palette.
   *
   * The command palette has one search box for commands, components and relationships; leaving the
   * palette's own box in place would put two filters in one dialog. Undefined keeps the palette
   * self-contained, which is how its own tests drive it.
   */
  readonly filter?: string;
  readonly onFilter?: (filter: string) => void;
  /** Whether to render the palette's own filter input. */
  readonly showFilter?: boolean;
  /** Kind of the component the inspector has selected, or `null` when nothing is selected. */
  readonly selectedKind: NodeKind | null;
  /** The relationship the next drawn connection will use, or `null` to infer it from the matrix. */
  readonly pendingRelationship: Relationship | null;
  readonly onPickRelationship: (relationship: Relationship | null) => void;
}

/** One component entry. */
function KindButton({ kind, onAdd }: { readonly kind: NodeKind; readonly onAdd: (kind: NodeKind) => void }) {
  const family = familyOf(kind);
  return (
    <button
      type="button"
      className="palette__item"
      data-testid={`palette-kind-${kind}`}
      data-kind={kind}
      data-family={family}
      style={{ ["--node-accent" as string]: familyColorValue(family) }}
      title={`${NODE_KIND_LABELS[kind]} — ${FAMILY_LABELS[family]} family. ${FAMILY_NOTES[family]}.`}
      onClick={() => onAdd(kind)}
    >
      <Icon name={NODE_KIND_ICONS[kind]} size={15} />
      <span className="palette__caption">{NODE_KIND_LABELS[kind]}</span>
    </button>
  );
}

/** A grid of the thirty-four kinds, grouped by family, with a filter. Adding one places it at the centre of the view. */
export function Palette({
  onAdd,
  selectedKind,
  pendingRelationship,
  onPickRelationship,
  filter: controlledFilter,
  onFilter,
  showFilter = true,
}: PaletteProps) {
  const [ownFilter, setOwnFilter] = useState("");
  const filter = controlledFilter ?? ownFilter;
  const setFilter = (next: string): void => {
    setOwnFilter(next);
    onFilter?.(next);
  };

  const needle = filter.trim().toLowerCase();
  const groups = useMemo(
    () =>
      NODE_FAMILIES.map((family) => ({
        family,
        kinds: FAMILY_MEMBERS[family].filter(
          (kind) =>
            needle.length === 0 ||
            kind.includes(needle) ||
            NODE_KIND_LABELS[kind].toLowerCase().includes(needle) ||
            NODE_KIND_CAPTIONS[kind].toLowerCase().includes(needle),
        ),
      })).filter((group) => group.kinds.length > 0),
    [needle],
  );
  const shown = groups.reduce((total, group) => total + group.kinds.length, 0);

  return (
    <div className="palette">
      {showFilter ? (
      <label className="palette__filter">
        <span className="ui-visually-hidden">Filter components</span>
        <Icon name="search" size={13} />
        <input
          type="search"
          className="palette__filter-input"
          placeholder={`Filter ${String(NODE_KINDS.length)} components`}
          value={filter}
          data-testid="palette-filter"
          onChange={(event) => {
            setFilter(event.target.value);
          }}
        />
      </label>
      ) : null}

      <div className="palette__groups" data-testid="palette-groups">
        {groups.length === 0 ? (
          <p className="palette__empty" data-testid="palette-empty">
            {`No component matches “${filter.trim()}”. Clear the filter to see all ${String(NODE_KINDS.length)}.`}
          </p>
        ) : null}
        {groups.map((group) => (
          <section className="palette__group" key={group.family} data-testid={`palette-family-${group.family}`}>
            <h3 className="palette__group-head">
              <Icon name={FAMILY_ICON[group.family]} size={12} />
              <span className="palette__group-label">{FAMILY_LABELS[group.family]}</span>
              <span className="palette__group-count ui-tabular">{group.kinds.length}</span>
            </h3>
            <div className="palette__grid">
              {group.kinds.map((kind) => (
                <KindButton key={kind} kind={kind} onAdd={onAdd} />
              ))}
            </div>
          </section>
        ))}
      </div>

      <p className="palette__count ui-tabular" data-testid="palette-count">
        {`${String(shown)} of ${String(NODE_KINDS.length)} components shown`}
      </p>

      <section className="palette__relationships" aria-label="Relationship to use for the next connection">
        <h3 className="palette__group-head">
          <Icon name="link" size={12} />
          <span className="palette__group-label">Relationships</span>
          <span className="palette__group-count ui-tabular">{RELATIONSHIPS.length}</span>
        </h3>
        <p className="palette__note">
          {selectedKind === null
            ? "Select a component to see which relationships the matrix permits from it."
            : `Permitted from ${NODE_KIND_LABELS[selectedKind]}; the count is the number of target kinds the matrix allows.`}
        </p>
        <div className="palette__relationships-grid" data-testid="palette-relationships">
          <button
            type="button"
            className="palette__relationship"
            data-testid="palette-relationship-auto"
            aria-pressed={pendingRelationship === null}
            onClick={() => {
              onPickRelationship(null);
            }}
          >
            <span className="palette__relationship-label">Infer from matrix</span>
            <span className="palette__relationship-count ui-tabular">auto</span>
          </button>
          {RELATIONSHIPS.map((relationship) => {
            const permitted =
              selectedKind === null ? permittedPairCount(relationship) : permittedTargetsFor(selectedKind, relationship);
            const disabled = selectedKind !== null && permitted === 0;
            const pressed = pendingRelationship === relationship;
            return (
              <button
                key={relationship}
                type="button"
                className="palette__relationship"
                data-testid={`palette-relationship-${relationship}`}
                aria-pressed={pressed}
                disabled={disabled}
                title={
                  selectedKind === null
                    ? `${String(permittedPairCount(relationship))} permitted kind pairs in the generated matrix`
                    : disabled
                      ? `The matrix does not permit “${relationshipLabel(relationship)}” for ${NODE_KIND_LABELS[selectedKind]}`
                      : `${String(permitted)} target kinds permitted from ${NODE_KIND_LABELS[selectedKind]}`
                }
                onClick={() => {
                  onPickRelationship(pressed ? null : relationship);
                }}
              >
                <span className="palette__relationship-label">{relationshipLabel(relationship)}</span>
                <span className="palette__relationship-count ui-tabular">{permitted}</span>
              </button>
            );
          })}
        </div>
      </section>
    </div>
  );
}

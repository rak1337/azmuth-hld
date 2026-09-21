/**
 * The command palette.
 *
 * This is what replaced the permanent palette rail, and it is the only way into the component
 * vocabulary. It opens with `/`, with space, or with the button in the bar; it is one search box over
 * three kinds of thing:
 *
 * - **Commands** — the document actions that used to be toolbar buttons and the lens switches.
 * - **Components** — the components already in the document, which is where the system tree went.
 * - **The contract's vocabulary** — all 34 kinds in eight families and the 15 relationships, rendered by
 *   the palette exactly as UI-004 built it, with the generated matrix deciding what is permitted.
 *
 * Nothing in the document is reachable only here: every command is also a button somewhere, and the
 * palette is a faster path rather than the only one.
 */

import { useEffect, useMemo, useRef, useState } from "react";

import type { NodeKind, Relationship } from "@azmuth-hld/contracts";

import { Icon } from "@azmuth-hld/ui";

import { familyOf, FAMILY_LABELS, NODE_KIND_ICONS } from "../graph/families";
import { NODE_KIND_LABELS } from "../graph/model";
import { Palette } from "./Palette";

/** One command the palette can run. */
export interface PaletteCommand {
  readonly id: string;
  readonly label: string;
  /** A short line saying what it does, and the key if it has one. */
  readonly hint: string;
  readonly disabled?: boolean;
  readonly run: () => void;
}

/** One component already in the document. */
export interface PaletteStation {
  readonly id: string;
  readonly label: string;
  readonly kind: NodeKind;
}

/** Props for the command palette. */
export interface CommandPaletteProps {
  readonly open: boolean;
  readonly onClose: () => void;
  readonly onAdd: (kind: NodeKind) => void;
  readonly selectedKind: NodeKind | null;
  readonly pendingRelationship: Relationship | null;
  readonly onPickRelationship: (relationship: Relationship | null) => void;
  readonly commands: readonly PaletteCommand[];
  readonly stations: readonly PaletteStation[];
  readonly onSelectStation: (id: string) => void;
}

/** The palette: commands, components already in the document, and the contract's vocabulary. */
export function CommandPalette({
  open,
  onClose,
  onAdd,
  selectedKind,
  pendingRelationship,
  onPickRelationship,
  commands,
  stations,
  onSelectStation,
}: CommandPaletteProps) {
  const [query, setQuery] = useState("");
  const inputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!open) {
      setQuery("");
      return;
    }
    // Focus on open so a keyboard user is typing immediately. Not an autofocus attribute: the dialog is
    // rendered on demand and the focus has to land after it exists.
    window.requestAnimationFrame(() => inputRef.current?.focus());
  }, [open]);

  const needle = query.trim().toLowerCase();
  const shownCommands = useMemo(
    () =>
      commands.filter(
        (command) =>
          needle.length === 0 ||
          command.label.toLowerCase().includes(needle) ||
          command.hint.toLowerCase().includes(needle) ||
          command.id.includes(needle),
      ),
    [commands, needle],
  );
  const shownStations = useMemo(
    () =>
      stations.filter(
        (station) =>
          needle.length === 0 ||
          station.label.toLowerCase().includes(needle) ||
          station.id.toLowerCase().includes(needle) ||
          station.kind.includes(needle),
      ),
    [needle, stations],
  );

  if (!open) {
    return null;
  }

  return (
    <div className="palette-modal" data-testid="command-palette" role="dialog" aria-modal="true" aria-label="Commands">
      <button type="button" className="palette-modal__scrim" aria-label="Close the command palette" onClick={onClose} />
      <div className="palette-modal__panel">
        <label className="palette-modal__search">
          <Icon name="search" size={15} />
          <input
            ref={inputRef}
            type="search"
            className="palette-modal__input"
            placeholder="Search commands, components and the contract's vocabulary"
            value={query}
            data-testid="palette-filter"
            onChange={(event) => {
              setQuery(event.target.value);
            }}
            onKeyDown={(event) => {
              if (event.key === "Escape") {
                event.stopPropagation();
                onClose();
              }
            }}
          />
          <span className="palette-modal__keys ui-tabular">/ or space</span>
        </label>

        <div className="palette-modal__body ui-scroll">
          <section className="palette-modal__section" aria-label="Commands">
            <h3 className="palette-modal__head">
              <Icon name="keyboard" size={12} /> Commands
              <span className="palette-modal__count ui-tabular">{shownCommands.length}</span>
            </h3>
            {shownCommands.length === 0 ? (
              <p className="palette-modal__empty">No command matches that.</p>
            ) : (
              <ul className="palette-modal__commands">
                {shownCommands.map((command) => (
                  <li key={command.id}>
                    <button
                      type="button"
                      className="palette-modal__command"
                      data-testid={`command-${command.id}`}
                      disabled={command.disabled === true}
                      onClick={() => {
                        command.run();
                        onClose();
                      }}
                    >
                      <span className="palette-modal__command-label">{command.label}</span>
                      <span className="palette-modal__command-hint">{command.hint}</span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </section>

          {stations.length === 0 ? null : (
            <section className="palette-modal__section" aria-label="Components in this document">
              <h3 className="palette-modal__head">
                <Icon name="list" size={12} /> In this document
                <span className="palette-modal__count ui-tabular">{shownStations.length}</span>
              </h3>
              {shownStations.length === 0 ? (
                <p className="palette-modal__empty">No component matches that.</p>
              ) : (
                <ul className="palette-modal__stations" data-testid="palette-stations">
                  {shownStations.map((station) => (
                    <li key={station.id}>
                      <button
                        type="button"
                        className="palette-modal__station"
                        data-testid={`palette-station-${station.id}`}
                        onClick={() => {
                          onSelectStation(station.id);
                          onClose();
                        }}
                      >
                        <Icon name={NODE_KIND_ICONS[station.kind]} size={14} />
                        <span className="palette-modal__station-label">{station.label}</span>
                        <span className="palette-modal__station-kind ui-tabular">
                          {`${FAMILY_LABELS[familyOf(station.kind)]} · ${NODE_KIND_LABELS[station.kind]}`}
                        </span>
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          )}

          <section className="palette-modal__section" aria-label="Insert a component">
            <h3 className="palette-modal__head">
              <Icon name="plus" size={12} /> Insert a component
            </h3>
            <Palette
              onAdd={(kind) => {
                onAdd(kind);
                onClose();
              }}
              selectedKind={selectedKind}
              pendingRelationship={pendingRelationship}
              onPickRelationship={onPickRelationship}
              filter={query}
              onFilter={setQuery}
              showFilter={false}
            />
          </section>
        </div>
      </div>
    </div>
  );
}

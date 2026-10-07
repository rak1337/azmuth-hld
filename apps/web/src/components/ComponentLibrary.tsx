/** Searchable, always available System Graph vocabulary. The contract owns the kinds. */
import { useEffect, useMemo, useRef, useState, type CSSProperties } from "react";

import type { NodeKind } from "@azmuth-hld/contracts";
import { Icon } from "@azmuth-hld/ui";

import {
  FAMILY_LABELS, FAMILY_MEMBERS, NODE_FAMILIES, NODE_KIND_ICONS, kindColorVar, kindSoftVar,
} from "../graph/families";
import { NODE_KIND_LABELS } from "../graph/model";

export interface ComponentLibraryProps {
  readonly open: boolean;
  readonly onClose: () => void;
  readonly onAdd: (kind: NodeKind) => void;
}

export function ComponentLibrary({ open, onClose, onAdd }: ComponentLibraryProps) {
  const [query, setQuery] = useState("");
  const searchRef = useRef<HTMLInputElement>(null);
  useEffect(() => { if (open) { setQuery(""); searchRef.current?.focus(); } }, [open]);
  const needle = query.trim().toLowerCase();
  const groups = useMemo(() => NODE_FAMILIES.map((family) => ({
    family,
    members: FAMILY_MEMBERS[family].filter((kind) =>
      needle.length === 0 || NODE_KIND_LABELS[kind].toLowerCase().includes(needle) || kind.includes(needle),
    ),
  })).filter(({ members }) => members.length > 0), [needle]);

  return (
    <aside className="component-library" id="component-library" hidden={!open} data-open={open ? "true" : "false"} onKeyDown={(event) => { if (event.key === "Escape") { event.preventDefault(); event.stopPropagation(); onClose(); } }} aria-label="Component library" data-testid="component-library">
      <div className="component-library__head">
        <div>
          <h2>Components</h2>
          <p>Build your architecture</p>
        </div>
        <button type="button" className="component-library__close" onClick={onClose} aria-label="Close component library"><Icon name="close" size={16} /></button>
      </div>
      <label className="component-library__search">
        <Icon name="search" size={16} />
        <span className="ui-visually-hidden">Search components</span>
        <input ref={searchRef} type="search" value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search 34 components" data-testid="library-search" />
      </label>
      <div className="component-library__list ui-scroll">
        {groups.length === 0 ? <p className="component-library__empty">No component matches that search.</p> : groups.map(({ family, members }) => (
          <section key={family} className="component-library__group" aria-label={FAMILY_LABELS[family]}>
            <h3>{FAMILY_LABELS[family]}</h3>
            {members.map((kind) => {
              const style = { "--library-accent": `var(${kindColorVar(kind)})`, "--library-accent-soft": `var(${kindSoftVar(kind)})` } as CSSProperties;
              return <button key={kind} type="button" className="component-library__item" style={style} draggable onDragStart={(event) => { event.dataTransfer.setData("application/azmuth-component", kind); event.dataTransfer.effectAllowed = "copy"; }} onClick={() => onAdd(kind)} data-testid={`library-add-${kind}`}>
                <span className="component-library__icon"><Icon name={NODE_KIND_ICONS[kind]} size={17} strokeWidth={1.5} /></span>
                <span>{NODE_KIND_LABELS[kind]}</span>
                <Icon name="plus" size={13} />
              </button>;
            })}
          </section>
        ))}
      </div>
      <div className="component-library__foot">Drag onto the canvas, or click to add.</div>
    </aside>
  );
}

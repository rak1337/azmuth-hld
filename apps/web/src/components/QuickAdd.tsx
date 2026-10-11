import { useEffect, useId, useRef, useState } from "react";
import type { NodeKind } from "@azmuth-hld/contracts";
import { Icon } from "@azmuth-hld/ui";
import { FAMILY_MEMBERS, NODE_FAMILIES, NODE_KIND_ICONS } from "../graph/families";
import { ESSENTIAL_COMPONENTS } from "../graph/componentCatalog";
import { NODE_KIND_LABELS } from "../graph/model";

const kinds = [...ESSENTIAL_COMPONENTS, ...NODE_FAMILIES.flatMap(family => FAMILY_MEMBERS[family]).filter(kind => !ESSENTIAL_COMPONENTS.includes(kind))];

/** A transient picker at the drawing point; naming and configuration stay optional. */
export function QuickAdd({ x, y, sourceName, reverse, allowed, onAdd, onClose }: {
  readonly x: number; readonly y: number; readonly reverse?: boolean; readonly sourceName?: string; readonly allowed?: (kind: NodeKind) => boolean;
  readonly onAdd: (kind: NodeKind) => void; readonly onClose: () => void;
}) {
  const listId = useId();
  const [query, setQuery] = useState("");
  const [active, setActive] = useState(0);
  const root = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const needle = query.trim().toLowerCase().replaceAll("_", " ");
  const matches = kinds.filter(kind => (allowed?.(kind) ?? true) && (NODE_KIND_LABELS[kind].toLowerCase().includes(needle) || kind.replaceAll("_", " ").includes(needle)));
  useEffect(() => { input.current?.focus(); }, []);
  useEffect(() => {
    const dismiss = (event: PointerEvent) => { if (event.target instanceof Element && !root.current?.contains(event.target)) onClose(); };
    document.addEventListener("pointerdown", dismiss);
    return () => document.removeEventListener("pointerdown", dismiss);
  }, [onClose]);
  useEffect(() => { root.current?.querySelector('[aria-selected="true"]')?.scrollIntoView({ block: "nearest" }); }, [active]);
  return <div ref={root} className="quick-add nodrag nopan" role="dialog" aria-describedby={sourceName === undefined ? undefined : `${listId}-context`} aria-label="Add component here" style={{ left: x, top: y }} onKeyDown={event => {
    event.stopPropagation();
    if (event.key === "Escape") { event.preventDefault(); onClose(); }
    if (event.key === "ArrowDown") { event.preventDefault(); setActive(value => Math.max(0, Math.min(matches.length - 1, value + 1))); }
    if (event.key === "ArrowUp") { event.preventDefault(); setActive(value => Math.max(0, value - 1)); }
    if (event.key === "Enter" && (event.target === input.current || (event.target instanceof Element && event.target.getAttribute("role") === "option")) && matches[active] !== undefined) { event.preventDefault(); onAdd(matches[active]); }
  }}>
    {sourceName === undefined ? null : <div id={`${listId}-context`} className="quick-add__source">{reverse ? "Connect to " : "Connect from "}<strong>{sourceName}</strong></div>}
    <div className="quick-add__search"><Icon name="search" size={15} /><input ref={input} role="combobox" aria-expanded="true" aria-controls={listId} aria-activedescendant={matches[active] === undefined ? undefined : `${listId}-${matches[active]}`} aria-describedby={`${listId}-count`} aria-label="Search components here" placeholder="Find a component…" value={query} onChange={event => { setQuery(event.target.value); setActive(0); }} /><button type="button" aria-label="Close quick add" onClick={onClose}>×</button></div>
    <div className="quick-add__list" id={listId} role="listbox" aria-label="Components to add">{matches.map((kind, index) => <button type="button" tabIndex={-1} id={`${listId}-${kind}`} role="option" aria-selected={index === active} key={kind} onPointerMove={() => setActive(index)} onClick={() => onAdd(kind)}><Icon name={NODE_KIND_ICONS[kind]} size={18} /><span>{NODE_KIND_LABELS[kind]}</span><span className="quick-add__enter">↵</span></button>)}{matches.length === 0 ? <p>No matching components</p> : null}</div>
    <span id={`${listId}-count`} className="ui-visually-hidden" role="status">{matches.length} {sourceName === undefined ? "components" : "compatible components"} available</span>
    <div className="quick-add__hint">↑ ↓ choose <span>↵ add</span><span>esc close</span></div>
  </div>;
}

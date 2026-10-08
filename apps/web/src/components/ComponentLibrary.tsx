/** Searchable, always available System Graph vocabulary. The contract owns the kinds. */
import { useEffect, useMemo, useRef, useState, type CSSProperties } from "react";

import { TemplateList } from "./TemplatePicker";
import type { Graph, NodeKind } from "@azmuth-hld/contracts";
import { Icon } from "@azmuth-hld/ui";

import {
  FAMILY_LABELS, FAMILY_MEMBERS, NODE_FAMILIES, NODE_KIND_ICONS, kindColorVar, kindSoftVar, type NodeFamily,
} from "../graph/families";
import { NODE_KIND_LABELS } from "../graph/model";

export interface ComponentLibraryProps {
  readonly open: boolean;
  readonly focusRequest?: number;
  readonly onClose: () => void;
  readonly onAdd: (kind: NodeKind) => void;
  readonly onOpenTemplate?: (graph: Graph, label: string) => void;
}

const ESSENTIALS: readonly NodeKind[] = ["web_client", "load_balancer", "api_gateway", "service", "database", "cache", "queue", "object_storage"];

export function ComponentLibrary({ open, focusRequest = 0, onClose, onAdd, onOpenTemplate }: ComponentLibraryProps) {
  const [query, setQuery] = useState("");
  const [tab, setTab] = useState<"parts" | "templates">("parts");
  const [category, setCategory] = useState<NodeFamily | "essentials">("essentials");
  const searchRef = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (!open) return;
    setTab("parts"); setQuery("");
    const frame = requestAnimationFrame(() => searchRef.current?.focus());
    return () => cancelAnimationFrame(frame);
  }, [open, focusRequest]);
  const needle = query.trim().toLowerCase();
  const groups = useMemo(() => NODE_FAMILIES.map((family) => ({
    family,
    members: FAMILY_MEMBERS[family].filter((kind) =>
      needle.length > 0 ? NODE_KIND_LABELS[kind].toLowerCase().includes(needle) || kind.includes(needle) : category === "essentials" ? ESSENTIALS.includes(kind) : family === category,
    ),
  })).filter(({ members }) => members.length > 0), [needle, category]);

  return (
    <aside className="component-library" id="component-library" hidden={!open} data-open={open ? "true" : "false"} onKeyDown={(event) => { if (event.key === "Escape") { event.preventDefault(); event.stopPropagation(); onClose(); } }} aria-label="Component library" data-testid="component-library">
      <div className="component-library__head">
        <div>
          <h2>{tab === "parts" ? "Components" : "Templates"}</h2>
          <p>{tab === "parts" ? "Click to add. Drag to place." : "Start with a complete flow."}</p>
        </div>
        <button type="button" className="component-library__close" onClick={onClose} aria-label="Close component library"><Icon name="close" size={16} /></button>
      </div>
      {onOpenTemplate === undefined ? null : <div className="library-tabs" role="group" aria-label="Library contents">
        <button type="button" aria-pressed={tab === "parts"} onClick={() => setTab("parts")}>Parts</button>
        <button type="button" aria-pressed={tab === "templates"} onClick={() => setTab("templates")}>Templates</button>
      </div>}
      {tab === "templates" && onOpenTemplate !== undefined ? <div className="library-templates ui-scroll"><TemplateList onOpen={(graph, label) => { onClose(); onOpenTemplate(graph, label); }} /></div> : <>
      <label className="component-library__search">
        <Icon name="search" size={16} />
        <span className="ui-visually-hidden">Search components</span>
        <input ref={searchRef} type="search" value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search 34 components" data-testid="library-search" />
      </label>
      <label className="parts-category">
        <span>Collection</span>
        <select aria-label="Component category" value={category} onChange={event => { setCategory(event.target.value as NodeFamily | "essentials"); setQuery(""); }}>
          <option value="essentials">Essentials</option>
          {NODE_FAMILIES.map(family => <option key={family} value={family}>{FAMILY_LABELS[family]}</option>)}
        </select>
      </label>
      <div className="component-library__list ui-scroll">
        {groups.length === 0 ? <p className="component-library__empty">No component matches that search.</p> : groups.map(({ family, members }) => (
          <section key={family} className="component-library__group">
            {needle.length > 0 ? <h3>{FAMILY_LABELS[family]}</h3> : null}<div className="parts-grid">
            {members.map((kind) => {
              const style = { "--library-accent": `var(${kindColorVar(kind)})`, "--library-accent-soft": `var(${kindSoftVar(kind)})` } as CSSProperties;
              return <button key={kind} type="button" className="component-library__item" style={style} draggable onDragStart={(event) => { event.dataTransfer.setData("application/azmuth-component", kind); event.dataTransfer.effectAllowed = "copy"; }} onClick={() => onAdd(kind)} data-testid={`library-add-${kind}`}>
                <span className="component-library__icon"><Icon name={NODE_KIND_ICONS[kind]} size={17} strokeWidth={1.5} /></span>
                <span>{NODE_KIND_LABELS[kind]}</span>
                <Icon name="plus" size={13} />
              </button>;
            })}
          </div></section>
        ))}
      </div>
      </>}
      <div className="component-library__foot">{tab === "parts" ? "Wire parts using the ports on each side." : "Open a reference architecture, then make it yours."}</div>
    </aside>
  );
}

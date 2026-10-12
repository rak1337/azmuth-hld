/** Searchable, always available System Graph vocabulary. The contract owns the kinds. */
import { useEffect, useMemo, useRef, useState, type CSSProperties } from "react";

import { ESSENTIAL_COMPONENTS } from "../graph/componentCatalog";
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
  readonly requestedTab?: "parts" | "templates";
  readonly onTabChange?: (tab: "parts" | "templates") => void;
  readonly onLoadExample?: () => void;
  readonly onClose: () => void;
  readonly onAdd: (kind: NodeKind) => void;
  readonly onOpenTemplate?: (graph: Graph, label: string) => void;
}


export function ComponentLibrary({ open, focusRequest = 0, requestedTab = "parts", onTabChange, onLoadExample, onClose, onAdd, onOpenTemplate }: ComponentLibraryProps) {
  const [query, setQuery] = useState("");
  const [tab, setTab] = useState<"parts" | "templates">("parts");
  const [category, setCategory] = useState<NodeFamily | "essentials">("essentials");
  const searchRef = useRef<HTMLInputElement>(null);
  const galleryRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    setTab(requestedTab); setQuery("");
    const frame = requestAnimationFrame(() => { if (requestedTab === "templates") galleryRef.current?.querySelector<HTMLButtonElement>("button")?.focus(); else searchRef.current?.focus(); });
    return () => cancelAnimationFrame(frame);
  }, [open, focusRequest, requestedTab]);
  const needle = query.trim().toLowerCase();
  const groups = useMemo(() => NODE_FAMILIES.map((family) => ({
    family,
    members: FAMILY_MEMBERS[family].filter((kind) =>
      needle.length > 0 ? NODE_KIND_LABELS[kind].toLowerCase().includes(needle) || kind.includes(needle) : category === "essentials" ? ESSENTIAL_COMPONENTS.includes(kind) : family === category,
    ),
  })).filter(({ members }) => members.length > 0), [needle, category]);

  return (
    <aside className="component-library" id="component-library" hidden={!open} data-open={open ? "true" : "false"} onKeyDown={(event) => { if (event.key === "Escape") { event.preventDefault(); event.stopPropagation(); onClose(); } }} aria-label="Component library" data-testid="component-library">
      <div className="component-library__head">
        <div>
          <h2>{tab === "parts" ? "Components" : "Example systems"}</h2>
          <p>{tab === "parts" ? "Click to add. Drag to place." : "Start with a complete flow."}</p>
        </div>
        <button type="button" className="component-library__close" onClick={onClose} aria-label="Close component library"><Icon name="close" size={16} /></button>
      </div>
      {onOpenTemplate === undefined ? null : <div className="library-tabs" role="group" aria-label="Library contents">
        <button type="button" aria-pressed={tab === "parts"} onClick={() => { setTab("parts"); onTabChange?.("parts"); }}>Parts</button>
        <button type="button" aria-pressed={tab === "templates"} onClick={() => { setTab("templates"); onTabChange?.("templates"); }}>Examples</button>
      </div>}
      {tab === "templates" && onOpenTemplate !== undefined ? <div className="library-templates ui-scroll" ref={galleryRef}>{onLoadExample === undefined ? null : <button type="button" className="templates__item library-templates__starter" onClick={() => { onClose(); onLoadExample(); }}><span className="templates__name">Web service example</span><span className="templates__figures">8 components · 10 relationships</span></button>}<TemplateList onOpen={(graph, label) => { onClose(); onOpenTemplate(graph, label); }} /></div> : <>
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

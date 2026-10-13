/**
 * The one bar.
 *
 * The design cuts five permanent regions to two, and this is the second: the canvas, and one bar. It
 * carries the brand, the lens switch, the whole transport, the document's own counts and verdict, and the
 * two dialogs (commands and keys). Everything else — the palette, the inspector, the system tree, the
 * timeline, the sweep — appears when it is relevant and leaves when it is not.
 *
 * The transport is unchanged in what it may do: every control here moves the playhead or changes what is
 * drawn, and no control in this file can start a run. That stays a structural property of the reducer.
 */

import { useLayoutEffect, useRef, useState } from "react";

import { Icon, IconButton } from "@azmuth-hld/ui";

import { useSimulation } from "../sim/SimulationProvider";
import { LENSES, PLAYBACK_SPEEDS } from "../sim/playback";
import { formatMs } from "../sim/runInputs";
import { StatusBar, type ValidationState } from "./StatusBar";
import type { Graph } from "@azmuth-hld/contracts";

import type { Selection } from "../graph/model";

/** Props for the bar. */
export interface BarProps {
  readonly systemName?: string;
  readonly onRenameSystem: (name: string) => void;
  readonly document: Graph;
  readonly selection: Selection | null;
  readonly validation: ValidationState;
  readonly libraryOpen: boolean;
  readonly viewMode: "design" | "simulate";
  readonly onChangeView: (mode: "design" | "simulate") => void;
  readonly onToggleLibrary: () => void;
  readonly onOpenDiagnostics: () => void;
  /** Opens the run panel: the assumptions every figure rests on, on demand. */
  readonly onOpenRun: () => void;
  readonly onOpenExamples: () => void;
  /** How many named design checks the document fails, so the bar can say so. */
  readonly checkCount: number;
  readonly documentChecks: readonly string[];
  readonly onOpenChecks: () => void;
  readonly onSave: () => void;
  readonly onLoad: () => void;
}

/** The single permanent bar. */
export function Bar({
  systemName,
  onRenameSystem,
  document,
  selection,
  validation,
  libraryOpen,
  viewMode,
  onChangeView,
  onToggleLibrary,
  onOpenDiagnostics,
  onOpenRun,
  onOpenExamples,
  checkCount,
  documentChecks,
  onOpenChecks,
  onSave,
  onLoad,
}: BarProps) {
  const menuRef = useRef<HTMLDetailsElement>(null);
  const transportRef = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const transport = transportRef.current;
    const workspace = transport?.closest<HTMLElement>(".app");
    if (transport === null || workspace === null || workspace === undefined) return;
    const measure = () => workspace.style.setProperty("--simulation-dock-clearance", `${Math.ceil(transport.getBoundingClientRect().height) + 26}px`);
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(transport);
    return () => { observer.disconnect(); workspace.style.removeProperty("--simulation-dock-clearance"); };
  }, [viewMode]);
  const [editingTitle, setEditingTitle] = useState(false);
  const [titleDraft, setTitleDraft] = useState("");
  const cancelTitle = useRef(false);
  const documentTitle = systemName ?? (document.graph_id === "graph-untitled"
    ? "Untitled system"
    : document.graph_id.replace(/^graph-/, "").replaceAll("-", " ").replace(/\b\w/g, (letter) => letter.toUpperCase()));
  const {
    frame,
    report,
    state,
    playable,
    settings,
    toggle,
    runNow,
    seek,
    setSpeed,
    step,
    nextRejection,
    nextSaturation,
    nextRejectionMs,
    nextSaturationMs,
    setLoop,
    setLens,
    selectedRequest,
    ribbon,
    setPaletteOpen,
    setShortcutsOpen,
  } = useSimulation();

  const covered = report?.covered_ms ?? 0;
  const position = frame?.position ?? 0;
  const playing = state.playing;
  const traceLength = report?.trace.length ?? 0;

  return (
    <footer className="bar" role="group" aria-label="Workbench controls">
      <div className="bar__row bar__row--head">
      <div className="bar__brand">
        <span className="bar__mark" aria-hidden="true">
          <Icon name="grid" size={15} />
        </span>
        {/* The page's one heading: a surface with no heading has no accessible name for its document. */}
        <span className="bar__product">Azmuth HLD</span>
        <span className="studio-wordmark">azmuth<span> / canvas</span></span>
        <h1 className="bar__title">
          {editingTitle ? (
            <input
              className="bar__title-input"
              aria-label="System name"
              value={titleDraft}
              maxLength={120}
              autoFocus
              onFocus={event => event.target.select()}
              onChange={event => setTitleDraft(event.target.value)}
              onBlur={() => {
                if (!cancelTitle.current && titleDraft.trim()) onRenameSystem(titleDraft);
                setEditingTitle(false);
              }}
              onKeyDown={event => {
                event.stopPropagation();
                if (event.key === "Enter") {
                  event.preventDefault();
                  event.currentTarget.blur();
                }
                if (event.key === "Escape") {
                  cancelTitle.current = true;
                  setEditingTitle(false);
                }
              }}
            />
          ) : (
            <button
              type="button"
              className="bar__title-button"
              aria-label={`Rename system: ${documentTitle}`}
              title="Click to rename system"
              onClick={() => {
                cancelTitle.current = false;
                setTitleDraft(documentTitle);
                setEditingTitle(true);
              }}
            >
              <span className="bar__title-text">{documentTitle}</span>
              <span className="bar__title-pencil" aria-hidden="true">✎</span>
            </button>
          )}
        </h1>
      </div>

      {viewMode === "design" ? <>
      <button type="button" className="bar__library-toggle" aria-expanded={libraryOpen} aria-controls="component-library" onClick={onToggleLibrary} data-testid="toggle-library">
        <Icon name="grid" size={15} /> Components
      </button>
      </> : null}
      <div className="bar__view-switch" role="group" aria-label="Workbench view">
        <button type="button" aria-pressed={viewMode === "design"} onClick={() => onChangeView("design")} data-testid="view-design">Design</button>
        <button type="button" aria-pressed={viewMode === "simulate"} onClick={() => onChangeView("simulate")} data-testid="view-simulate">Simulate</button>
      </div>
      <button type="button" className="bar__command" data-testid="open-palette" onClick={() => setPaletteOpen(true)}>
        <Icon name="search" size={13} /> Commands <span className="bar__key">/</span>
      </button>
      <details className="bar__menu" ref={menuRef} onKeyDown={(event) => {
        if (event.key === "Escape") {
          event.preventDefault();
          event.stopPropagation();
          menuRef.current!.open = false;
          menuRef.current!.querySelector("summary")?.focus();
        }
      }} onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget)) menuRef.current!.open = false;
      }}>
        <summary className="bar__menu-trigger">File <Icon name="chevronDown" size={13} /></summary>
        <div className="bar__menu-panel" onClick={(event) => {
          if ((event.target as Element).closest("button")) menuRef.current!.open = false;
        }}>
      <div className="workspace-file-actions">
        <button type="button" onClick={onOpenExamples}><Icon name="folder" size={16} />Load example system</button>
        <button type="button" onClick={onSave}><Icon name="save" size={16} />Save to this browser</button>
        <button type="button" onClick={onLoad}><Icon name="folder" size={16} />Open saved system</button>
        <button type="button" onClick={() => setPaletteOpen(true)}><Icon name="list" size={16} />Export &amp; more commands</button>
      </div>
      <div className="bar__doc">
        <StatusBar document={document} selection={selection} validation={validation} />
      </div>

      <button
        type="button"
        className="bar__checks"
        data-testid="bar-checks"
        data-count={checkCount}
        title={documentChecks.length === 0 ? "Design checks" : documentChecks.join("\n")}
        onClick={onOpenChecks}
      >
        <Icon name={checkCount === 0 ? "check" : "alert"} size={13} />
        {checkCount === 0 ? "checks pass" : `${String(checkCount)} check${checkCount === 1 ? "" : "s"}`}
      </button>

      <IconButton icon="keyboard" label="Keyboard shortcuts" data-testid="open-shortcuts" onClick={() => setShortcutsOpen(true)} />
      <IconButton icon="sliders" label="Diagnostics" data-testid="open-diagnostics" onClick={onOpenDiagnostics} />
        </div>
      </details>
      </div>

      {viewMode === "simulate" ? <div className="bar__simulation-tools">
      {viewMode === "simulate" ? <fieldset className="bar__lenses" data-testid="lens-switch">
        <legend className="ui-visually-hidden">Lens</legend>
        {LENSES.map((lens) => (
          <button
            key={lens.id}
            type="button"
            className="bar__lens"
            aria-pressed={state.lens === lens.id}
            data-testid={`lens-${lens.id}`}
            title={lens.hint}
            onClick={() => {
              setLens(lens.id);
            }}
          >
            {lens.label}
          </button>
        ))}
      </fieldset> : null}

      <button type="button" className="bar__run" data-testid="run-simulation" onClick={runNow} disabled={document.nodes.length === 0 || state.phase === "running"}>
        <Icon name="play" size={13} /> {state.phase === "running" ? "Running…" : "Run simulation"}
      </button>
      <button type="button" className="bar__run bar__run--settings" data-testid="open-run" onClick={onOpenRun} title="Configure traffic, duration and simulation assumptions">
        <Icon name="sliders" size={13} /> Settings
      </button>
      </div> : null}

      {viewMode === "simulate" && state.lens !== "flow" ? <div className="bar__row bar__row--transport" ref={transportRef}>
      <div className="bar__transport">
        <IconButton
          icon={playing ? "pause" : "play"}
          label={playing ? "Pause" : "Play"}
          aria-pressed={playing}
          data-testid="transport-play"
          disabled={!playable}
          onClick={toggle}
        />
        <IconButton
          icon="skipBack"
          label="Step back one event"
          data-testid="transport-step-back"
          disabled={!playable}
          onClick={() => {
            step(-1);
          }}
        />
        <IconButton
          icon="skipForward"
          label="Step forward one event"
          data-testid="transport-step"
          disabled={!playable}
          onClick={() => {
            step(1);
          }}
        />
        <IconButton
          icon="warn"
          label={
            nextRejectionMs === null
              ? "No rejection after this point"
              : `Jump to the next rejection at ${formatMs(nextRejectionMs)}`
          }
          data-testid="transport-next-rejection"
          disabled={!playable || nextRejectionMs === null}
          onClick={nextRejection}
        />
        <IconButton
          icon="stop"
          label={
            nextSaturationMs === null
              ? "No saturation after this point"
              : `Jump to the next saturation at ${formatMs(nextSaturationMs)}`
          }
          data-testid="transport-next-saturation"
          disabled={!playable || nextSaturationMs === null}
          onClick={nextSaturation}
        />
        <IconButton
          icon="loop"
          label="Loop playback"
          aria-pressed={state.loop}
          data-testid="transport-loop"
          disabled={!playable}
          onClick={() => {
            setLoop(!state.loop);
          }}
        />
      </div>

      <label className="bar__scrub">
        <span className="ui-visually-hidden">Simulated time</span>
        <input
          id="transport-playhead"
          className="bar__range"
          type="range"
          min={0}
          max={Math.max(1, covered)}
          step={1}
          value={Math.round(position)}
          data-testid="transport-scrubber"
          disabled={!playable}
          aria-valuetext={`${formatMs(Math.round(position))} of ${formatMs(covered)} covered`}
          onChange={(event) => {
            seek(Number(event.target.value));
          }}
        />
      </label>

      <span className="bar__time ui-tabular" data-testid="transport-time">
        {`${String(Math.round(position))} ms`}
      </span>
      <span className="bar__window ui-tabular" data-testid="transport-window">
        {report === null
          ? "no window"
          : `covered ${String(covered)} ms · ${String(traceLength)} events${report.truncation.truncated ? " (truncated)" : ""}`}
      </span>

      <fieldset className="bar__speeds" disabled={!playable}>
        <legend className="ui-visually-hidden">Speed</legend>
        {PLAYBACK_SPEEDS.map((speed) => (
          <button
            key={speed}
            type="button"
            className="bar__speed"
            aria-pressed={state.speed === speed}
            data-testid={`transport-speed-${String(speed)}`}
            disabled={!playable}
            onClick={() => {
              setSpeed(speed);
            }}
          >
            {`${String(speed)}\u00d7`}
          </button>
        ))}
      </fieldset>

      <span className="bar__follow ui-tabular" data-testid="bar-follow">
        {/*
         * The ribbon is off the canvas until a request is followed — an empty strip across the bottom of the
         * drawing read as a dead band rather than as an instruction — so what that strip said lives here,
         * on the state it describes. It is only offered when there is a trace to follow on.
         */}
        {selectedRequest === null
          ? playable
            ? "no request followed · press T, F or X to follow one"
            : "no request followed"
          : `following #${String(selectedRequest)}${ribbon === null ? "" : ` · ${String(ribbon.totalMs)} ms`}`}
      </span>

      {playable ? null : (
        <span className="bar__note" data-testid="transport-note">
          <Icon name="info" size={13} />
          {state.phase === "running"
            ? "Running the simulation"
            : state.phase === "empty"
              ? `No run yet: ${String(settings.arrivalIntervalMs)} ms interval`
              : "No playable trace: the run did not complete"}
        </span>
      )}
      </div> : null}
    </footer>
  );
}

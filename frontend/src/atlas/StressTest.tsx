/**
 * The front door's stress test: whatever system is written in the console, push traffic at it and watch
 * what gives first.
 *
 * Every figure, every meter and the flagged limit are what the engine reported for the written system at the
 * chosen rate, run in the browser like any other run. The schematic only decides how to draw them; it never
 * invents traffic, and a refused or failed run says so instead of drawing a guess.
 */

import { memo, useId, useState, type CSSProperties, type ReactNode } from "react";

import { Icon } from "@azmuth-hld/ui";

import { diagnose } from "./diagnosis";
import type { AtlasSystem, Journey } from "./journeys";
import { Schematic } from "./Schematic";
import {
  count,
  DEFAULT_STOP,
  inSentence,
  limitWhy,
  partList,
  percent,
  RATES,
  runSettings,
  seconds,
  totals,
  useStressRun,
} from "./stressRun";
import { useSketch } from "./useSketch";

export interface StressTestProps {
  /** The system to stress. A new object is a new system: it is drawn and run again. */
  readonly system: AtlasSystem;
  /** Where the system is written: beside the drawing on a wide screen, under it on a narrow one. */
  readonly pad?: ReactNode;
  readonly onOpenRun: (journey: Journey) => void;
  readonly onEditSystem: (system: AtlasSystem) => void;
}

export const StressTest = memo(function StressTest({ system, pad, onOpenRun, onEditSystem }: StressTestProps) {
  const [stop, setStop] = useState(DEFAULT_STOP);
  const rate = RATES[stop] ?? RATES[DEFAULT_STOP];
  const drawn = useSketch(system.graph);
  const { outcome, pending: running } = useStressRun(system, rate);
  const empty = system.graph.nodes.length === 0;
  const pending = running || (drawn !== undefined && drawn.graph !== system.graph);
  const ids = useId().replace(/:/g, "");
  const sliderId = `${ids}-rate`;

  const report = outcome?.kind === "ran" ? outcome.report : null;
  // The run speaks about the system as written; the boxes are labelled from the graph they were drawn from.
  const diagnosis = report === null ? null : diagnose(report, new Map(system.graph.nodes.map((node) => [node.id, node.label])));
  const limit = diagnosis?.limit ?? null;
  const drawnGraph = drawn?.graph ?? system.graph;
  const at = stop / (RATES.length - 1);

  return (
    <div className="sheet" data-testid="stress-test" data-state={empty ? "empty" : diagnosis === null ? "running" : limit !== null ? "limited" : "clear"}>
      <header className="sheet__head">
        <p className="sheet__eyebrow">Write a system · push traffic · see what gives</p>
        <h2 id="first-run-title" className="sheet__headline" data-testid="stress-headline">
          At <span className="ui-tabular">{count(rate)}</span> a second,{" "}
          {empty ? <span className="sheet__thinking">what are we building?</span>
            : diagnosis === null ? <span className="sheet__thinking">let’s see…</span>
            : limit !== null ? <>the <mark data-tone="limit">{inSentence(limit.name)}</mark> can’t keep up.</>
            : <><mark data-tone="clear">everything keeps up</mark>.</>}
        </h2>
        <p className="sheet__lede">
          Write the parts and the wires between them, or start from an example. The meter in each box is how much
          of the run that part spent working. Each dot is a request the simulation engine sent down a wire, replayed
          slowly, and each tick above a box is one waiting its turn. It all runs here in your browser.
        </p>
      </header>

      <div className="sheet__pad">{pad}</div>

      <div className="sheet__stage">
        {empty ? (
          <div className="schematic schematic--blank">
            <p>Write a wire on the left, like <code>users -&gt; api -&gt; db</code>, and it appears here.</p>
          </div>
        ) : (
          <Schematic
            graph={drawnGraph}
            sketch={drawn?.sketch}
            report={report}
            limit={limit}
            pending={pending}
            label={`${system.label} at ${count(rate)} requests a second`}
          />
        )}
      </div>

      <div className="throttle" style={{ "--at": String(at) } as CSSProperties}>
        <div className="throttle__read">
          <label htmlFor={sliderId} className="throttle__label">Traffic</label>
          <output htmlFor={sliderId} className="throttle__value ui-tabular">{count(rate)}<small> requests / second</small></output>
        </div>
        <div className="throttle__track">
          {RATES.map((value, index) => (
            <span key={value} className="throttle__notch" data-passed={index <= stop || undefined} style={{ "--notch": String(index / (RATES.length - 1)) } as CSSProperties} aria-hidden="true" />
          ))}
          <input
            id={sliderId}
            type="range"
            min={0}
            max={RATES.length - 1}
            step={1}
            value={stop}
            aria-valuetext={`${count(rate)} requests a second`}
            onChange={(event) => { setStop(Number(event.currentTarget.value)); }}
            data-testid="stress-rate"
          />
        </div>
        <div className="throttle__ends" aria-hidden="true"><span>a trickle</span><span>a stampede</span></div>
      </div>

      <aside className="readout" aria-label="What the run found">
        {empty ? (
          <p className="readout__verdict readout__verdict--waiting" role="status">Nothing to run yet.</p>
        ) : outcome?.kind === "failed" ? (
          <p className="readout__verdict" role="status">The engine couldn’t run this: {outcome.message}</p>
        ) : report === null ? (
          <p className="readout__verdict readout__verdict--waiting" role="status">Running the numbers…</p>
        ) : (
          <>
            <p className="readout__verdict" role="status" data-testid="stress-verdict">
              {limit === null
                ? <>Every part had time to spare.</>
                : limit.rejected > 0 ? <><em>{count(limit.rejected)}</em> requests were turned away at the {inSentence(limit.name)}.</>
                : limit.stuck > 0 ? <><em>{count(limit.stuck)}</em> requests were still waiting at the {inSentence(limit.name)} when the run ended.</>
                : <>The {inSentence(limit.name)} is working flat out.</>}
            </p>
            {diagnosis === null ? null : (
              <div className="readout__why" data-testid="stress-why">
                {limit !== null ? <p>{limitWhy(limit, diagnosis.durationMs)}</p>
                  : diagnosis.busiest !== null ? <p>The busiest part, the {inSentence(diagnosis.busiest.name)}, was working {String(percent(diagnosis.busiest.permille))}% of the {seconds(diagnosis.durationMs)} run. Nothing passed 90%, so every part still had room for more.</p>
                  : null}
                {diagnosis.alsoOverloaded.length === 0 ? null : (
                  <p>Also over 90% busy: {partList(diagnosis.alsoOverloaded)}.</p>
                )}
                <p className="readout__totals ui-tabular">{totals(diagnosis)}</p>
              </div>
            )}
          </>
        )}
        <div className="readout__actions">
          <button
            type="button"
            className="readout__primary"
            data-testid="stress-open"
            disabled={empty}
            onClick={() => {
              onOpenRun({
                id: "front-door",
                question: `${system.label} at ${count(rate)} requests a second`,
                detail: "",
                system,
                lens: "trace",
                settings: runSettings(rate),
              });
            }}
          >
            <Icon name="play" size={14} />
            <span>Replay this run</span>
          </button>
          <button type="button" className="readout__secondary" data-testid="stress-edit" disabled={empty} onClick={() => { onEditSystem(system); }}>
            <Icon name="cursor" size={14} />
            <span>Open in the workbench</span>
          </button>
        </div>
      </aside>
    </div>
  );
});

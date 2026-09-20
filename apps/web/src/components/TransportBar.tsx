/**
 * The transport bar.
 *
 * Everything here moves the playhead and nothing here touches the engine. That is a structural property,
 * not a convention: the controls dispatch transport actions, no transport case in the reducer can produce
 * a request, and `transport.test.tsx` asserts that scrubbing, stepping, pausing and jumping leave the
 * request the surface was built from untouched.
 *
 * The bar states the covered window and the current simulated timestamp as numbers, so a paused frame is
 * as readable as a moving one. When there is no run the controls are disabled and the bar says what is
 * missing rather than offering a dead button.
 */

import { Icon, IconButton } from "@azmuth-hld/ui";

import { useSimulation } from "../sim/SimulationProvider";
import { PLAYBACK_SPEEDS } from "../sim/playback";
import { formatMs } from "../sim/runInputs";

/** The transport: playback over the trace of the run that is loaded. */
export function TransportBar() {
  const {
    frame,
    report,
    state,
    playable,
    settings,
    toggle,
    seek,
    setSpeed,
    step,
    nextRejection,
    nextSaturation,
    nextRejectionMs,
    nextSaturationMs,
    setLoop,
    toggleTimeline,
  } = useSimulation();

  const covered = report?.covered_ms ?? 0;
  const position = frame?.position ?? 0;
  const playing = state.playing;
  const traceLength = report?.trace.length ?? 0;

  return (
    <div className="transport" role="group" aria-label="Simulation playback">
      <div className="transport__controls">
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

      <div className="transport__scrub">
        <label className="transport__scrub-label" htmlFor="transport-playhead">
          Simulated time
        </label>
        <input
          id="transport-playhead"
          className="transport__range"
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
      </div>

      <span className="transport__time ui-tabular" data-testid="transport-time">
        {`${String(Math.round(position))} ms`}
      </span>
      <span className="transport__window ui-tabular" data-testid="transport-window">
        {report === null
          ? "no window"
          : `covered ${String(covered)} ms · ${String(traceLength)} events${report.truncation.truncated ? " (truncated)" : ""}`}
      </span>

      <fieldset className="transport__speeds" disabled={!playable}>
        <legend className="transport__legend">Speed</legend>
        {PLAYBACK_SPEEDS.map((speed) => (
          <button
            key={speed}
            type="button"
            className="transport__speed"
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

      <button
        type="button"
        className="transport__toggle-timeline"
        aria-pressed={state.timelineOpen}
        data-testid="transport-timeline"
        onClick={toggleTimeline}
      >
        {state.timelineOpen ? "Hide timeline" : "Show timeline"}
      </button>

      {playable ? (
        <span className="transport__note ui-tabular">
          <Icon name="seed" size={13} />
          {`${String(settings.arrivalIntervalMs)} ms interval · seed ${String(settings.seed)}`}
        </span>
      ) : (
        <span className="transport__note" data-testid="transport-note">
          <Icon name="info" size={13} />
          {state.phase === "running"
            ? "Running the simulation"
            : state.phase === "empty"
              ? "No run yet: press Run to simulate this document"
              : "No playable trace: the run did not complete"}
        </span>
      )}
    </div>
  );
}

/**
 * The frame-rate probe.
 *
 * The packet requires a recorded frame-rate measurement per playback speed, on recorded hardware, with
 * the graph shape and event count. A measurement taken from a second `requestAnimationFrame` loop in a
 * test proves nothing: the browser throttles both loops to the display refresh rate whether or not the
 * surface kept up. The only honest measurement is the one the surface's own clock makes, so the provider
 * records how many animation frames it actually ran and the longest one, and this module is the single
 * place that accounting lives.
 *
 * It is measurement only. Nothing here draws, decides or changes a frame, and a probe left unattached
 * costs one undefined check per tick.
 */

/** What the surface recorded while it was playing. */
export interface FrameProbe {
  /** Animation frames the playback clock ran since the last reset. */
  frames: number;
  /** Longest interval between two of those frames, in milliseconds. */
  longestFrameMs: number;
  /** Shortest interval, which is the display's own cadence when nothing dropped. */
  shortestFrameMs: number;
  /** Milliseconds the probe has been collecting. */
  elapsedMs: number;
  /** Playback position when the probe started. */
  startedAtMs: number;
}

/** The mutable probe the provider feeds. */
export interface FrameProbeControl extends FrameProbe {
  reset: (positionMs: number) => void;
  record: (deltaMs: number) => void;
}

/** Creates a probe with nothing recorded. */
export function createFrameProbe(): FrameProbeControl {
  return {
    frames: 0,
    longestFrameMs: 0,
    shortestFrameMs: Number.POSITIVE_INFINITY,
    elapsedMs: 0,
    startedAtMs: 0,
    reset(positionMs: number) {
      this.frames = 0;
      this.longestFrameMs = 0;
      this.shortestFrameMs = Number.POSITIVE_INFINITY;
      this.elapsedMs = 0;
      this.startedAtMs = positionMs;
    },
    record(deltaMs: number) {
      this.frames += 1;
      this.elapsedMs += deltaMs;
      this.longestFrameMs = Math.max(this.longestFrameMs, deltaMs);
      this.shortestFrameMs = Math.min(this.shortestFrameMs, deltaMs);
    },
  };
}

/** A read-only snapshot of a probe, suitable for a test or the diagnostics drawer. */
export function frameProbeSnapshot(probe: FrameProbeControl): FrameProbe {
  return {
    frames: probe.frames,
    longestFrameMs: Math.round(probe.longestFrameMs * 100) / 100,
    shortestFrameMs: Number.isFinite(probe.shortestFrameMs)
      ? Math.round(probe.shortestFrameMs * 100) / 100
      : 0,
    elapsedMs: Math.round(probe.elapsedMs * 100) / 100,
    startedAtMs: probe.startedAtMs,
  };
}

/** Frames per second over the probe's own window, or zero when it recorded nothing. */
export function frameProbeFps(probe: FrameProbe): number {
  return probe.elapsedMs <= 0 ? 0 : Math.round((probe.frames / probe.elapsedMs) * 100_000) / 100;
}

/** The browser window the provider attaches the probe to. */
export interface FrameProbeWindow {
  __dshUi003FrameProbe?: FrameProbeControl;
}

/**
 * Exposes the probe on the window so a browser journey can read what the surface actually did.
 *
 * This is a measurement surface, not a control surface: it exposes a reset and the counters, and it can
 * be read while the page runs. It cannot start, stop or move playback.
 */
export function attachFrameProbe(probe: FrameProbeControl, target: FrameProbeWindow): void {
  target.__dshUi003FrameProbe = probe;
}

/**
 * The stage's replay clock, kept outside React so a frame re-renders only what moves.
 *
 * Simulated time loops over the run. One simulated millisecond takes {@link REAL_MS_PER_SIM_MS} real
 * milliseconds, so a one-second run replays in about eight seconds: slow enough to follow one dot.
 */

import { useSyncExternalStore } from "react";

export const REAL_MS_PER_SIM_MS = 8;
/** A short rest at the end of the loop, so the last requests are seen landing. */
const TAIL_SIM_MS = 120;

export interface Playback {
  readonly subscribe: (listener: () => void) => () => void;
  readonly time: () => number;
  readonly playing: () => boolean;
  readonly play: () => void;
  readonly pause: () => void;
  readonly toggle: () => void;
  readonly restart: () => void;
  /** Sets the run being replayed and starts it from the beginning. */
  readonly load: (durationMs: number) => void;
  readonly seek: (timeMs: number) => void;
  readonly dispose: () => void;
}

export function prefersReducedMotion(): boolean {
  try {
    return typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  } catch {
    return false;
  }
}

export function createPlayback(): Playback {
  const listeners = new Set<() => void>();
  let duration = 1000;
  let time = 0;
  let playing = !prefersReducedMotion();
  let frame: number | null = null;
  let last: number | null = null;

  const emit = () => {
    for (const listener of listeners) listener();
  };
  const tick = (now: number) => {
    frame = null;
    if (!playing) return;
    if (last !== null) {
      time += (now - last) / REAL_MS_PER_SIM_MS;
      if (time > duration + TAIL_SIM_MS) time = 0;
    }
    last = now;
    emit();
    schedule();
  };
  const schedule = () => {
    if (frame === null && playing && listeners.size > 0 && typeof requestAnimationFrame === "function") {
      frame = requestAnimationFrame(tick);
    }
  };
  const stop = () => {
    if (frame !== null && typeof cancelAnimationFrame === "function") cancelAnimationFrame(frame);
    frame = null;
    last = null;
  };

  const play = () => {
    if (playing) return;
    playing = true;
    emit();
    schedule();
  };
  const pause = () => {
    if (!playing) return;
    playing = false;
    stop();
    emit();
  };

  return {
    subscribe(listener) {
      listeners.add(listener);
      schedule();
      return () => {
        listeners.delete(listener);
        if (listeners.size === 0) stop();
      };
    },
    time: () => time,
    playing: () => playing,
    play,
    pause,
    toggle() {
      if (playing) pause();
      else play();
    },
    restart() {
      time = 0;
      last = null;
      emit();
      play();
    },
    load(durationMs) {
      duration = Math.max(1, durationMs);
      // Under reduced motion a run opens paused, part-way through, so the stage still shows traffic.
      time = playing ? 0 : duration / 2;
      last = null;
      emit();
      schedule();
    },
    seek(timeMs) {
      time = Math.max(0, Math.min(duration, timeMs));
      last = null;
      emit();
    },
    dispose() {
      stop();
      listeners.clear();
    },
  };
}

export function usePlaybackTime(playback: Playback): number {
  return useSyncExternalStore(playback.subscribe, playback.time, playback.time);
}

export function usePlaying(playback: Playback): boolean {
  return useSyncExternalStore(playback.subscribe, playback.playing, playback.playing);
}

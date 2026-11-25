/**
 * The render probe.
 *
 * Playback advances the playhead on every animation frame, so a component that subscribes to the frame
 * re-renders at the display rate. That is right for the few parts that draw the frame, and expensive for
 * anything above the React Flow canvas. A browser journey proves which side of that line a component is on
 * by counting its commits while a run plays.
 *
 * It is measurement only, like the frame-rate probe: nothing here changes a render. A journey attaches the
 * counter by setting `window.__azmuthRenderProbe = {}`, and without it the hook costs one undefined check
 * per commit.
 */
import { useEffect } from "react";

/** Commit counts by component name, while a journey has attached the probe. */
export interface RenderProbeWindow {
  __azmuthRenderProbe?: Record<string, number>;
}

/** Counts one commit of `name` when a journey has attached the probe. */
export function useRenderProbe(name: string): void {
  useEffect(() => {
    const probe = (window as unknown as RenderProbeWindow).__azmuthRenderProbe;
    if (probe !== undefined) probe[name] = (probe[name] ?? 0) + 1;
  });
}

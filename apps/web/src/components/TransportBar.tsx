/**
 * The transport bar.
 *
 * This is the seam UI-003 fills: playback of a run trace, with per-station figures on the node cards.
 * There is no run route in the API yet, so the controls are present, disabled and honest about why.
 * They are not a mock: nothing here pretends to have data.
 */

import { Icon, IconButton } from "@azmuth-hld/ui";

/** The reserved transport region for simulation playback. */
export function TransportBar() {
  return (
    <div className="transport" role="group" aria-label="Simulation playback">
      <div className="transport__controls">
        <IconButton icon="play" label="Play (no run available)" disabled />
        <IconButton icon="pause" label="Pause (no run available)" disabled />
        <IconButton icon="chevronRight" label="Step one event (no run available)" disabled />
      </div>
      <div className="transport__track" aria-hidden="true">
        <span className="transport__playhead" />
      </div>
      <span className="transport__time ui-tabular">0 ms</span>
      <span className="transport__note">
        <Icon name="info" size={13} />
        No run yet. Simulation playback arrives with the simulation service.
      </span>
    </div>
  );
}

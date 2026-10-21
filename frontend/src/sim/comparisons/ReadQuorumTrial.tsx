import { oneMoreReadReply, readQuorumComparison } from './readQuorumComparison';
import type { RunSettings } from '../runInputs';
import type { SimulationReport } from '../types';

export function ReadQuorumTrial({ report, previous, id, settings, onSettings, stale }: { report: SimulationReport; previous: SimulationReport | null; id: string; settings: RunSettings; onSettings: (settings: RunSettings) => void; stale: boolean }) {
  const next = oneMoreReadReply(settings, id);
  const comparison = stale ? null : readQuorumComparison(report, previous, id);
  return <details><summary>Reply threshold trade-off</summary>
    <p>Require one more successful reply from the same queried copies and rerun the model.</p>
    {next ? <button type="button" disabled={stale} onClick={() => onSettings(next)}>Try one more reply: {id}</button> : null}
    {stale ? <p>Rerun current settings before comparing.</p> : comparison ? <ul>{comparison.map(fact => <li key={fact}>{fact}</li>)}</ul> : previous ? <p>Comparison requires one additional reply as the sole changed input, matching observation coverage and workload ingress, and complete protocol counters.</p> : null}
  </details>;
}

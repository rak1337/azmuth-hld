import { memo } from 'react';
import type { SimulationReport } from '../types';
export const CircuitEvidence=memo(function CircuitEvidence({ report }: { report:SimulationReport }) {
  if (!report.circuits?.length) return null;
  const circuits=[...report.circuits].sort((a,b) => b.blocked_calls-a.blocked_calls).slice(0,20);
  return <details><summary>Circuit evidence (run end)</summary><table aria-label="Circuit evidence"><thead><tr><th>Caller → dependency</th><th>State</th><th>Skipped</th><th>Probes</th></tr></thead><tbody>{circuits.map(item => <tr key={`${item.caller}:${item.dependency}`}><th>{item.caller} → {item.dependency}</th><td>{item.phase.replace('_',' ')}{item.probe_in_flight ? ' · probe active' : ''}{item.retry_after_ms != null ? ` · ${item.retry_after_ms} ms cooldown` : ''}</td><td>{item.blocked_calls}</td><td>{item.probe_calls}</td></tr>)}</tbody></table><small>Up to 20 observed boundaries, sampled at the run’s observation end. These are not circuit states at the replay playhead. Half-open with no active probe is ready for the next participating application request.</small></details>;
});

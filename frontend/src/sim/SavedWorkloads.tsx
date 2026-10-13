import { useEffect, useState } from 'react';
import type { Graph } from '@azmuth-hld/contracts';
import { declaredPath } from '../graph/declaredPath';
import { useSimulation } from './SimulationProvider';
import { applyProfile, readProfiles, removeProfile, saveProfile } from './workloadProfileStorage';

export function WorkloadProfiles({ graph }: { graph: Graph }) {
  return <ProfileList key={graph.graph_id} graph={graph} />;
}
function ProfileList({ graph }: { graph: Graph }) {
  const { settings, setSettings } = useSimulation();
  const [profiles, setProfiles] = useState(() => readProfiles(graph.graph_id));
  const [message, setMessage] = useState('');
  useEffect(() => {
    const refresh = () => setProfiles(readProfiles(graph.graph_id));
    window.addEventListener('storage', refresh);
    return () => window.removeEventListener('storage', refresh);
  }, [graph.graph_id]);
  const save = () => {
    try { setProfiles(saveProfile(graph.graph_id, settings)); setMessage(`Saved ${settings.id.trim()}.`); }
    catch (error) { setMessage(error instanceof Error ? error.message : 'Browser storage is unavailable.'); }
  };
  return <div className="workload-profiles">
    <button type="button" onClick={save} disabled={!settings.id.trim() || Boolean(settings.workloads?.length)}>Save workload profile</button>
    {profiles.length > 0 ? <ul aria-label="Saved workload profiles">{profiles.map(profile => {
      const available = !profile.target || declaredPath(graph.nodes, graph.edges, profile.source ?? '', profile.target) !== null;
      return <li key={profile.name}>
        <button type="button" disabled={!available} title={available ? 'Load path and traffic settings' : 'Its wired path no longer exists'} onClick={() => { setSettings(applyProfile(settings, profile)); setMessage(`Loaded ${profile.name}.`); }}>{profile.name}</button>
        <label className="workload-profiles__mix"><input type="checkbox" aria-label={`Include ${profile.name} in traffic mix`} disabled={!profile.target || !available || profile.source === profile.target} checked={settings.workloads?.some(workload => workload.id === profile.name) ?? false} onChange={event => {
          const remaining = (settings.workloads ?? []).filter(workload => workload.id !== profile.name);
          const path = declaredPath(graph.nodes, graph.edges, profile.source ?? '', profile.target ?? '');
          const workloads = event.target.checked && path ? [...remaining, { id: profile.name, path: [...path.nodeIds], arrival_interval_ms: profile.arrivalIntervalMs, duration_ms: profile.durationMs }] : remaining;
          setSettings({ ...settings, workloads, pathSource: undefined, pathTarget: undefined, durationMs: Math.max(settings.durationMs, ...workloads.map(workload => workload.duration_ms)) });
          setMessage(workloads.length ? `${workloads.length} workloads share this run.` : 'Traffic mix cleared.');
        }} />Mix</label>
        <span>{Math.round(1000 / profile.arrivalIntervalMs * 10) / 10} req/s{available ? '' : ' · path missing'}</span>
        <button type="button" aria-label={`Remove workload ${profile.name}`} onClick={() => { try { setProfiles(removeProfile(graph.graph_id, profile.name)); setSettings({ ...settings, workloads: settings.workloads?.filter(workload => workload.id !== profile.name) }); setMessage(`Removed ${profile.name}.`); } catch { setMessage('Browser storage is unavailable.'); } }}>×</button>
      </li>;
    })}</ul> : null}
    {settings.workloads?.length ? <p>Traffic mix: selected paths share workers and queues. Each profile keeps its own arrival interval and traffic duration. <button type="button" onClick={() => setSettings({ ...settings, workloads: undefined })}>Clear mix</button></p> : null}
    <small>Save named wired paths, then select Mix to run them together. Profiles save the path, arrival interval and duration on this device. Other simulation assumptions stay current. Saving the same name updates it.</small>
    {message ? <p role="status">{message}</p> : null}
  </div>;
}

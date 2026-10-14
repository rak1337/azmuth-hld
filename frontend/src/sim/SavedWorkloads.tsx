import { useEffect, useState } from 'react';
import type { Graph, Workload, TrafficWindow } from '@azmuth-hld/contracts';
import { declaredPath } from '../graph/declaredPath';
import { useSimulation } from './SimulationProvider';
import { applyProfile, readProfiles, removeProfile, saveProfile, saveWorkloadProfile } from './workloadProfileStorage';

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
      const available = profile.path ? profile.path.every((id, index, path) => graph.nodes.some(node => node.id === id) && (index === 0 || graph.edges.some(edge => edge.source === path[index - 1] && edge.target === id))) : !profile.target || declaredPath(graph.nodes, graph.edges, profile.source ?? '', profile.target) !== null;
      const mixed = settings.workloads?.find(workload => workload.id === profile.name);
      return <li key={profile.name}>
        <button type="button" disabled={!available} title={available ? 'Load path and traffic settings' : 'Its wired path no longer exists'} onClick={() => { setSettings(applyProfile(settings, profile)); setMessage(`Loaded ${profile.name}.`); }}>{profile.name}</button>
        <label className="workload-profiles__mix"><input type="checkbox" aria-label={`Include ${profile.name} in traffic mix`} disabled={!profile.target || !available || profile.source === profile.target} checked={settings.workloads?.some(workload => workload.id === profile.name) ?? false} onChange={event => {
          const remaining = (settings.workloads ?? []).filter(workload => workload.id !== profile.name);
          const path = declaredPath(graph.nodes, graph.edges, profile.source ?? '', profile.target ?? '');
          const workloads = event.target.checked && path ? [...remaining, { id: profile.name, path: profile.path ?? [...path.nodeIds], traffic_windows: profile.trafficWindows, arrival_interval_ms: profile.arrivalIntervalMs, duration_ms: profile.durationMs }] : remaining;
          setSettings({ ...settings, workloads, pathSource: undefined, pathTarget: undefined, durationMs: Math.max(settings.durationMs, ...workloads.map(workload => workload.duration_ms)) });
          setMessage(workloads.length ? `${workloads.length} workloads share this run.` : 'Traffic mix cleared.');
        }} />Mix</label>
        {mixed ? <button type="button" aria-label={`Save traffic pattern for ${profile.name}`} onClick={() => { try { setProfiles(saveWorkloadProfile(graph.graph_id, mixed)); setMessage(`Saved traffic pattern for ${profile.name}.`); } catch (error) { setMessage(error instanceof Error ? error.message : "Browser storage is unavailable."); } }}>Save pattern</button> : null}
        {mixed ? <BurstControls workload={mixed} onChange={traffic_windows => setSettings({ ...settings, workloads: settings.workloads?.map(workload => workload.id === mixed.id ? { ...workload, traffic_windows } : workload) })} /> : null}
        <span>{Math.round(1000 / profile.arrivalIntervalMs * 10) / 10} req/s{available ? '' : ' · path missing'}</span>
        <button type="button" aria-label={`Remove workload ${profile.name}`} onClick={() => { try { setProfiles(removeProfile(graph.graph_id, profile.name)); setSettings({ ...settings, workloads: settings.workloads?.filter(workload => workload.id !== profile.name) }); setMessage(`Removed ${profile.name}.`); } catch { setMessage('Browser storage is unavailable.'); } }}>×</button>
      </li>;
    })}</ul> : null}
    {settings.workloads?.length ? <p>Traffic mix: selected paths share workers and queues. Each profile keeps its own arrival interval and traffic duration. <button type="button" onClick={() => setSettings({ ...settings, workloads: undefined })}>Clear mix</button></p> : null}
    <small>Save named wired paths, then select Mix to run them together. Profiles save the path, arrival interval and duration on this device. Other simulation assumptions stay current. Saving the same name updates it.</small>
    {message ? <p role="status">{message}</p> : null}
  </div>;
}

function BurstControls({ workload, onChange }: { workload: Workload; onChange: (windows: TrafficWindow[]) => void }) {
  const window = workload.traffic_windows?.[0];
  return <details className="workload-burst"><summary>Traffic burst</summary>
    <label><input type="checkbox" aria-label={`Enable burst for ${workload.id}`} checked={window !== undefined} onChange={event => onChange(event.target.checked ? [{ start_ms: Math.floor(workload.duration_ms / 4), end_ms: Math.max(1, Math.floor(workload.duration_ms / 2)), arrival_interval_ms: Math.max(1, Math.floor(workload.arrival_interval_ms / 4)) }] : [])} />Enable rate override</label>
    {window ? <>{([['start_ms', 'Start (ms)', 0], ['end_ms', 'End (ms)', 1], ['arrival_interval_ms', 'Interval (ms)', 1]] as const).map(([field, label, minimum]) => <label key={field}>{label}<input type="number" aria-label={`${label} for ${workload.id}`} min={minimum} step={1} value={window[field]} onChange={event => { const value = Number(event.target.value); if (Number.isSafeInteger(value) && value >= minimum) onChange([{ ...window, [field]: value }]); }} /></label>)}
    <small>Arrivals begin at Start; End is exclusive. Outside the window, the profile’s steady rate resumes. Each interval starts a new arrival clock.</small>
    {window.end_ms <= window.start_ms || window.end_ms > workload.duration_ms ? <p role="alert">Keep the burst inside the profile duration, with End after Start.</p> : null}</> : null}
  </details>;
}

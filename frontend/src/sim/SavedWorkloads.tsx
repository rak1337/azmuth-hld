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
    <button type="button" onClick={save} disabled={!settings.id.trim()}>Save workload profile</button>
    {profiles.length > 0 ? <ul aria-label="Saved workload profiles">{profiles.map(profile => {
      const available = !profile.target || declaredPath(graph.nodes, graph.edges, profile.source ?? '', profile.target) !== null;
      return <li key={profile.name}>
        <button type="button" disabled={!available} title={available ? 'Load path and traffic settings' : 'Its wired path no longer exists'} onClick={() => { setSettings(applyProfile(settings, profile)); setMessage(`Loaded ${profile.name}.`); }}>{profile.name}</button>
        <span>{Math.round(1000 / profile.arrivalIntervalMs * 10) / 10} req/s{available ? '' : ' · path missing'}</span>
        <button type="button" aria-label={`Remove workload ${profile.name}`} onClick={() => { try { setProfiles(removeProfile(graph.graph_id, profile.name)); setMessage(`Removed ${profile.name}.`); } catch { setMessage('Browser storage is unavailable.'); } }}>×</button>
      </li>;
    })}</ul> : null}
    <small>Profiles save the path, arrival interval and duration on this device. Other simulation assumptions stay current. Saving the same name updates it.</small>
    {message ? <p role="status">{message}</p> : null}
  </div>;
}

import { readCopyCount, writeCopyCount } from './writeAcknowledgements';
import { validAdmissionTarget, workloadHops, validFailover, withFailover, withOperation, updateSharedBreakers, joinSharedBreakers } from './workloadWiring';
import { materializePattern } from './materializePattern';
import { useEffect, useState } from 'react';
import type { Graph, Workload, TrafficWindow, CacheRule, LinkDelay, DependencyOutage } from '@azmuth-hld/contracts';
import { updateSharedLinks, joinSharedWires, joinSharedReplication } from './sharedWireSettings';
import { routeVia, returnToEntry } from './workloadRoute';
import { flowPath as declaredPath, hasFlowHop } from './flowWiring';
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
      const pathAvailable = profile.path ? profile.path.every((id, index, path) => graph.nodes.some(node => node.id === id) && (index === 0 || hasFlowHop(graph,path[index-1],id))) : !profile.target || declaredPath(graph.nodes, graph.edges, profile.source ?? '', profile.target) !== null;
      const available = pathAvailable && (profile.backpressure ?? []).every(target => validAdmissionTarget(graph,{ path:profile.path ?? [] },target)) && (profile.synchronousCallers ?? []).every(id => graph.nodes.some(node => node.id === id && (node.kind === "service" || node.kind === "worker"))) && (profile.failover ?? []).every(rule => validFailover(graph,{ path:profile.path ?? [],operation:profile.operation },rule)) && (profile.linkDelays ?? []).every(link => hasFlowHop(graph,link.from,link.to)) && (profile.replication ?? []).every(rule => graph.nodes.some(node => node.id===rule.primary && node.kind==='database') && graph.nodes.some(node => node.id===rule.replica && node.kind==='database') && graph.edges.some(edge => edge.source===rule.primary && edge.target===rule.replica && edge.relationship==='replicates_to')) && (profile.cacheRules ?? []).every(rule => graph.nodes.some(node => node.id === rule.node_id && (node.kind === "cdn" || node.kind === "cache")) && (!rule.hit_return_to || hasFlowHop(graph,rule.node_id,rule.hit_return_to)));
      const mixed = settings.workloads?.find(workload => workload.id === profile.name);
      return <li key={profile.name}>
        <button type="button" disabled={!available} title={available ? 'Load path and traffic settings' : 'Its path, cache or replica wiring no longer matches this drawing'} onClick={() => { setSettings(applyProfile(settings, profile)); setMessage(`Loaded ${profile.name}.`); }}>{profile.name}</button>
        <label className="workload-profiles__mix"><input type="checkbox" aria-label={`Include ${profile.name} in traffic mix`} disabled={!profile.target || !available || profile.source === profile.target} checked={settings.workloads?.some(workload => workload.id === profile.name) ?? false} onChange={event => {
          const remaining = (settings.workloads ?? []).filter(workload => workload.id !== profile.name);
          const path = declaredPath(graph.nodes, graph.edges, profile.source ?? '', profile.target ?? '');
          const workloads = event.target.checked && path ? [...remaining, joinSharedBreakers(graph,remaining,joinSharedReplication(remaining, joinSharedWires(remaining, { id: profile.name, read_quorum_copies:profile.readQuorumCopies, backpressure:profile.backpressure ? [...profile.backpressure] : undefined, async_handoff:profile.asyncHandoff, write_ack_copies:profile.writeAckCopies, synchronous_callers:profile.synchronousCallers ? [...profile.synchronousCallers] : undefined, circuit_breakers:profile.circuitBreakers?.map(rule => ({ ...rule })), failover:profile.failover?.map(rule => ({ ...rule })), retry:profile.retry ? { ...profile.retry } : undefined, deadline_ms:profile.deadlineMs, sharded:profile.sharded, read_consistency:profile.readConsistency, replication:profile.replication?.map(rule => ({ ...rule })), partition_key:profile.partitionKey, partition_key_space:profile.partitionKeySpace, operation:profile.operation, queue_timeout_ms: profile.queueTimeoutMs, path: profile.path ?? [...path.nodeIds], traffic_windows: profile.trafficWindows, cache_rules: profile.cacheRules, link_delays: profile.linkDelays, outages: profile.outages, arrival_interval_ms: profile.arrivalIntervalMs, duration_ms: profile.durationMs })))] : remaining;
          const joined=workloads.find(workload => workload.id===profile.name);
          const reconciled=joined ? updateSharedBreakers(graph,workloads,joined.id,joined.circuit_breakers ?? []) : workloads;
          setSettings({ ...settings, workloads:reconciled, pathSource: undefined, pathTarget: undefined, durationMs: Math.max(settings.durationMs, ...workloads.flatMap(workload => [workload.duration_ms, ...(workload.outages ?? []).map(outage => outage.end_ms)])) });
          setMessage(workloads.length ? `${workloads.length} workloads share this run.` : 'Traffic mix cleared.');
        }} />Mix</label>
        {mixed ? <button type="button" aria-label={`Save traffic pattern for ${profile.name}`} onClick={() => { try { setProfiles(saveWorkloadProfile(graph.graph_id, materializePattern(settings.workloads ?? [], mixed, graph))); setMessage(`Saved traffic pattern for ${profile.name}.`); } catch (error) { setMessage(error instanceof Error ? error.message : "Browser storage is unavailable."); } }}>Save pattern</button> : null}
        {mixed ? <DemandControls readCopies={readCopyCount(settings.workloads ?? [],mixed)} copyCount={writeCopyCount(settings.workloads ?? [],mixed)} graph={graph} replicated={graph.edges.some(edge => edge.relationship === "replicates_to" && [...mixed.path,...(mixed.failover ?? []).map(rule => rule.backup)].includes(edge.target))} partitioned={graph.nodes.some(node => node.kind === "database" && mixed.path.includes(node.id))} workload={mixed} onChange={replacement => setSettings({ ...settings, durationMs: Math.max(settings.durationMs, replacement.duration_ms), workloads: settings.workloads?.map(workload => workload.id === mixed.id ? replacement : workload) })} /> : null}
        {mixed ? <RouteControls graph={graph} workload={mixed} onChange={replacement => setSettings({ ...settings, workloads: settings.workloads?.map(workload => workload.id === mixed.id ? replacement : workload) })} /> : null}
        {mixed ? <BurstControls workload={mixed} onChange={traffic_windows => setSettings({ ...settings, workloads: settings.workloads?.map(workload => workload.id === mixed.id ? { ...workload, traffic_windows } : workload) })} /> : null}
        {mixed ? <CacheControls graph={graph} workload={mixed} onChange={cache_rules => setSettings({ ...settings, workloads: settings.workloads?.map(workload => workload.id === mixed.id ? { ...workload, cache_rules, link_delays:workload.link_delays?.filter(link => workload.path.some((id,index) => id === link.from && workload.path[index+1] === link.to) || cache_rules.some(rule => rule.node_id === link.from && rule.hit_return_to === link.to)) } : workload) })} /> : null}
        {mixed ? <LinkControls graph={graph} workload={mixed} workloads={settings.workloads ?? []} onChange={link_delays => setSettings({ ...settings, workloads: updateSharedLinks(settings.workloads ?? [], mixed.id, link_delays) })} /> : null}
        {mixed ? <ReplicationControls graph={graph} workload={mixed} onChange={replication => setSettings({ ...settings,workloads:settings.workloads?.map(workload => workload.id===mixed.id ? { ...workload,replication } : { ...workload,replication:workload.replication?.map(rule => { const shared=replication.find(item => item.primary===rule.primary && item.replica===rule.replica);return shared ? { ...rule,lag_ms:shared.lag_ms } : rule; }) }) })} /> : null}
        {mixed ? <BreakerControls graph={graph} workload={mixed} onChange={circuit_breakers => setSettings({ ...settings,workloads:updateSharedBreakers(graph,settings.workloads ?? [],mixed.id,circuit_breakers) })} /> : null}
        {mixed ? <FailoverControls graph={graph} workload={mixed} onChange={failover => setSettings({ ...settings,workloads:settings.workloads?.map(workload => workload.id===mixed.id ? withFailover(workload,failover) : workload) })} /> : null}
        {mixed ? <OutageControls graph={graph} workload={mixed} onChange={outages => setSettings({ ...settings, durationMs: Math.max(settings.durationMs, ...outages.map(outage => outage.end_ms)), workloads: settings.workloads?.map(workload => workload.id === mixed.id ? { ...workload, outages } : workload) })} /> : null}
        <span>{Math.round(1000 / profile.arrivalIntervalMs * 10) / 10} req/s{available ? '' : ' · unavailable'}</span>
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

function CacheControls({ graph, workload, onChange }: { graph: Graph; workload: Workload; onChange: (rules: CacheRule[]) => void }) {
  const candidates = graph.nodes.filter(node => (node.kind === 'cdn' || node.kind === 'cache') && workload.path.slice(0, -1).includes(node.id));
  if (!candidates.length) return null;
  const rules = workload.cache_rules ?? [];
  return <details className="workload-burst"><summary>Cache lookup</summary>
    {candidates.map(node => {
      const rule = rules.find(rule => rule.node_id === node.id);
      const destination = workload.path.at(-1)!;
      const canReturn = hasFlowHop(graph,node.id,destination);
      return <div key={node.id}><label><input type="checkbox" aria-label={`Enable cache lookup ${node.label} for ${workload.id}`} checked={rule !== undefined} onChange={event => onChange(event.target.checked ? [...rules, { node_id: node.id, hit_permille: 500 }] : rules.filter(rule => rule.node_id !== node.id))} />{node.label}</label>
        {rule && canReturn ? <label><input type="checkbox" aria-label={`Return cache hits from ${node.label} for ${workload.id}`} checked={Boolean(rule.hit_return_to)} onChange={event => onChange(rules.map(item => item.node_id === node.id ? { ...item,hit_return_to:event.target.checked ? destination : undefined } : item))} />Return hits to {graph.nodes.find(node => node.id === destination)?.label ?? destination}</label> : null}
        {rule ? <><small>{rule.hit_permille / 10}% assumed hits · {100 - rule.hit_permille / 10}% misses</small><label>Hit rate (‰)<input type="number" aria-label={`Cache hit rate for ${node.label} in ${workload.id}`} min={0} max={1000} step={1} value={rule.hit_permille} onChange={event => { const value = Number(event.target.value); if (Number.isSafeInteger(value) && value >= 0 && value <= 1000) onChange(rules.map(item => item.node_id === node.id ? { ...item, hit_permille: value } : item)); }} /></label></> : null}
      </div>;
    })}
    <small>Writes bypass lookup. For reads, 0 always visits the origin; 1000 always hits. Hits finish locally unless a wired return is enabled. Intermediate outcomes use the run’s seed. This models an assumed lookup probability, not keys, eviction or fills. Save pattern preserves these rules.</small>
  </details>;
}

function LinkControls({ graph, workload, workloads, onChange }: { graph: Graph; workload: Workload; workloads: readonly Workload[]; onChange: (links: LinkDelay[]) => void }) {
  const links = workload.link_delays ?? [];
  const shared = workloads.flatMap(item => item.link_delays ?? []);
  const hops = workloadHops(workload).filter(hop => hasFlowHop(graph,hop.from,hop.to));
  const name = (id: string) => graph.nodes.find(node => node.id === id)?.label ?? id;
  return <details className="workload-burst"><summary>Link timing and capacity</summary>
    {hops.map(hop => {
      const own = links.find(link => link.from === hop.from && link.to === hop.to);
      const inherited = shared.find(link => link.from === hop.from && link.to === hop.to);
      const current: LinkDelay = own ?? { ...hop, latency_ms: inherited?.latency_ms ?? 0, cross_region_ms: inherited?.cross_region_ms ?? 0, bandwidth_bytes_per_sec: inherited?.bandwidth_bytes_per_sec, payload_bytes: 0 };
      return <fieldset key={JSON.stringify(hop)}><legend>{name(hop.from)} → {name(hop.to)}</legend>
        {([['latency_ms', 'Propagation (ms)', 86_400_000], ['cross_region_ms', 'Regional delay (ms)', 86_400_000], ['bandwidth_bytes_per_sec', 'Bandwidth (bytes/s)', Number.MAX_SAFE_INTEGER], ['payload_bytes', 'Payload (bytes)', 1_073_741_824]] as const).map(([field,label,maximum]) => <label key={field}>{label}<input type="number" aria-label={`${label} from ${name(hop.from)} to ${name(hop.to)} in ${workload.id}`} min={0} max={maximum} step={1} value={current[field] ?? 0} onChange={event => { const value = Number(event.target.value); if (Number.isSafeInteger(value) && value >= 0 && value <= maximum) onChange([...links.filter(link => link.from !== hop.from || link.to !== hop.to), { ...current, [field]: field === 'bandwidth_bytes_per_sec' && value === 0 ? null : value }]); }} /></label>)}
      </fieldset>;
    })}
    <small>Bandwidth 0 means unlimited. Propagation, regional delay and capacity describe a shared wire: edits apply across selected workloads. Each workload keeps its own payload size. Added profiles use the active run’s wire assumptions. Transmission rounds up to milliseconds. Save pattern preserves these inputs.</small>
  </details>;
}

function OutageControls({ graph, workload, onChange }: { graph: Graph; workload: Workload; onChange: (outages: DependencyOutage[]) => void }) {
  const outages = workload.outages ?? [];
  const candidates = graph.nodes.filter(node => workload.path.includes(node.id) || workload.failover?.some(rule => rule.backup===node.id) || workload.replication?.some(rule => rule.primary===node.id || rule.replica===node.id));
  return <details className="workload-burst"><summary>Dependency outages</summary>
    {outages.map((outage,index) => <fieldset key={index}><legend>Outage {index + 1}</legend>
      <label>Dependency<select aria-label={`Outage dependency ${index + 1} in ${workload.id}`} value={outage.node_id} onChange={event => onChange(outages.map((item,i) => i === index ? { ...item,node_id:event.target.value } : item))}>{candidates.map(node => <option key={node.id} value={node.id}>{node.label}</option>)}</select></label>
      {([['start_ms','Start (ms)',0],['end_ms','Recovery (ms)',1]] as const).map(([field,label,min]) => <label key={field}>{label}<input type="number" aria-label={`${label} for outage ${index + 1} in ${workload.id}`} min={min} max={86_400_000} step={1} value={outage[field]} onChange={event => { const value = Number(event.target.value); if (Number.isSafeInteger(value) && value >= min && value <= 86_400_000) onChange(outages.map((item,i) => i === index ? { ...item,[field]:value } : item)); }} /></label>)}
      {outage.end_ms <= outage.start_ms ? <p role="alert">Recovery must follow the outage start.</p> : null}
      <button type="button" aria-label={`Remove outage ${index + 1} from ${workload.id}`} onClick={() => onChange(outages.filter((_,i) => i !== index))}>Remove outage</button>
    </fieldset>)}
    <button type="button" disabled={outages.length >= 32 || candidates.length === 0} onClick={() => onChange([...outages,{ node_id:workload.path.at(-1)!,start_ms:Math.floor(workload.duration_ms / 4),end_ms:Math.max(1,Math.floor(workload.duration_ms / 2)) }])}>Add dependency outage</button>
    <small>Windows affect all selected workloads using that dependency; overlapping windows combine. New arrivals are rejected, running work finishes, waiting work resumes at recovery, and replica visibility updates defer until recovery. The observation window expands to cover recovery. Save pattern preserves the scenario.</small>
  </details>;
}

function RouteControls({ graph, workload, onChange }: { graph: Graph; workload: Workload; onChange: (workload: Workload) => void }) {
  const response = returnToEntry(graph,workload);
  return <details className="workload-route"><summary>Request route</summary>
    {workload.path.slice(1).filter(target => validAdmissionTarget(graph,workload,target)).map(target => <label key={`admission:${target}`}><input type="checkbox" aria-label={`Wait for ${target} admission for ${workload.id}`} checked={workload.backpressure?.includes(target) ?? false} onChange={event => onChange({ ...workload,backpressure:event.target.checked ? [...(workload.backpressure ?? []),target] : workload.backpressure?.filter(id => id!==target) })} />Wait for {graph.nodes.find(node => node.id===target)?.label ?? target} admission</label>)}
    <small>Admission backpressure retains the sending worker through transmission until the next component accepts the work. Full-queue arrivals wait outside its local queue. Queue timeout and the workflow deadline still apply; admission feedback is instantaneous.</small>
    <label>Producer completion<select aria-label={`Producer completion for ${workload.id}`} value={workload.async_handoff ?? ''} onChange={event => onChange({ ...workload,async_handoff:event.target.value || undefined })}><option value="">Wait for entire journey</option>{graph.nodes.filter(node => node.kind==='queue' && workload.path.slice(1,-1).includes(node.id) && workload.path.filter(id => id===node.id).length===1).map(node => <option key={node.id} value={node.id}>Accepted by {node.label}</option>)}</select></label>
    {workload.async_handoff ? <small>Queue acceptance releases held producer workers. Background work continues along the wiring; its failure does not retract acceptance. The deadline still covers the full job. Delivery is push-based, without durability or redelivery.</small> : null}
    {response ? <button type="button" onClick={() => onChange(response)}>Return response to entry</button> : null}
    <p>{workload.path.map(id => graph.nodes.find(node => node.id === id)?.label ?? id).join(' → ')}</p>
    {workload.path.slice(0,-1).map((from,hop) => {
      const candidates = graph.nodes.filter(node => routeVia(graph,workload,hop,node.id) !== null);
      return <label key={`${hop}:${from}`}>After {graph.nodes.find(node => node.id === from)?.label ?? from}<select aria-label={`Next component after ${from} for ${workload.id}`} value={workload.path[hop+1]} onChange={event => { const next = routeVia(graph,workload,hop,event.target.value); if (next) onChange(next); }}>
        {candidates.map(node => <option key={node.id} value={node.id}>{node.label}</option>)}
      </select></label>;
    })}
    {graph.nodes.filter(node => (node.kind === 'service' || node.kind === 'worker') && workload.path.slice(0,-1).includes(node.id) && (workload.path.filter(id => id === node.id).length === 1 || workload.path[0] === node.id && workload.path.at(-1) === node.id && workload.path.filter(id => id === node.id).length === 2)).map(node => <label key={`caller:${node.id}`}><input type="checkbox" aria-label={`Hold ${node.label} worker for ${workload.id}`} checked={workload.synchronous_callers?.includes(node.id) ?? false} onChange={event => onChange({ ...workload,synchronous_callers:event.target.checked ? [...(workload.synchronous_callers ?? []),node.id] : workload.synchronous_callers?.filter(id => id !== node.id) })} />Hold {node.label} worker until downstream journey ends</label>)}
    <small>Held workers remain occupied through dependency service, retries and wire delay; they release on completion, terminal failure or the selected queue acceptance. Unchecked stages release before forwarding. An explicit final response to the entry resumes its retained worker, using the drawn return wire.</small>
    <small>Choose a wired branch at any hop. The rest follows the shortest route to the same destination; later hops can be changed too. A return to the entry is allowed as the final response visit. Settings for removed dependencies are discarded. Save pattern keeps this exact route.</small>
  </details>;
}

function DemandControls({ graph, workload, onChange, partitioned, replicated, copyCount, readCopies }: { readCopies:number; copyCount:number; graph:Graph; replicated:boolean; partitioned: boolean; workload: Workload; onChange: (workload: Workload) => void }) {
  return <details className="workload-demand"><summary>Demand: {Math.round(1000 / workload.arrival_interval_ms * 10) / 10} req/s</summary>
    {partitioned || workload.sharded || workload.partition_key || workload.partition_key_space ? <><label><input type="checkbox" aria-label={`Enable shard study for ${workload.id}`} checked={Boolean(workload.sharded || workload.partition_key || workload.partition_key_space)} onChange={event => onChange({ ...workload,sharded:event.target.checked,partition_key:event.target.checked ? workload.partition_key : undefined,partition_key_space:event.target.checked ? workload.partition_key_space : undefined })} />Enable configured database shards</label><label>Fixed database partition key<input aria-label={`Partition key for ${workload.id}`} maxLength={128} value={workload.partition_key ?? ''} onChange={event => { const value=event.target.value; if (new TextEncoder().encode(value).length<=128) onChange({ ...workload,partition_key:value || undefined,partition_key_space:undefined }); }} /></label><label>Key space (0 disables)<input type="number" aria-label={`Key space for ${workload.id}`} min={0} max={1000000} step={1} value={workload.partition_key_space ?? 0} onChange={event => { const value=Number(event.target.value); if (Number.isSafeInteger(value) && value>=0 && value<=1000000) onChange({ ...workload,partition_key:undefined,partition_key_space:value || undefined }); }} /></label><small>Use a fixed key for concentrated demand, or a finite key space for seeded per-request key selection. Neither setting lets queued work move to another shard. For replication, the same key selects the logical register; without a key, workloads share the default register.</small></> : null}
    {(replicated || workload.read_consistency === 'primary_at_arrival') && workload.operation !== 'write' ? <label>Replica reads<select aria-label={`Read consistency for ${workload.id}`} value={workload.read_consistency ?? 'eventual'} onChange={event => onChange({ ...workload,read_consistency:event.target.value === 'primary_at_arrival' ? 'primary_at_arrival' : 'eventual' })}><option value="eventual">Read current replica version</option><option value="primary_at_arrival">Wait for primary version at arrival</option></select></label> : null}
    {workload.operation !== 'write' && (readCopies>0 || workload.read_quorum_copies != null) ? <><label>Available copies for read<select aria-label={`Read quorum for ${workload.id}`} value={workload.read_quorum_copies ?? 0} onChange={event => onChange({ ...workload,read_quorum_copies:Number(event.target.value) || undefined })}><option value={0}>Use selected replica policy</option>{Array.from({ length:readCopies },(_,index) => index+1).map(count => <option key={count} value={count}>{count} available {count===1 ? 'copy' : 'copies'}</option>)}{workload.read_quorum_copies != null && workload.read_quorum_copies>readCopies ? <option value={workload.read_quorum_copies}>{workload.read_quorum_copies} copies (unavailable in this group)</option> : null}</select></label><small>Waits for the arrival-captured key version on the selected replica and this many available copies, including the primary. A logical visibility barrier; physical read fan-out, repair and consensus are not modelled.</small></> : null}
    {workload.operation === 'write' && (copyCount > 1 || workload.write_ack_copies != null) ? <><label>Visible copies before acknowledgement<select aria-label={`Write acknowledgement for ${workload.id}`} value={workload.write_ack_copies ?? 0} onChange={event => onChange({ ...workload,write_ack_copies:Number(event.target.value) || undefined })}><option value={0}>Local commit (default)</option>{Array.from({ length:copyCount },(_,index) => index+1).map(count => <option key={count} value={count}>{count} {count===1 ? 'copy (primary)' : `copies of ${copyCount}`}</option>)}{workload.write_ack_copies != null && workload.write_ack_copies > copyCount ? <option value={workload.write_ack_copies}>{workload.write_ack_copies} copies (unavailable in this group)</option> : null}</select></label><small>Primary counts as one copy. Replicas acknowledge when the committed key’s sequence becomes visible. Waiting does not occupy a primary worker; a reserved caller keeps waiting. This models logical visibility, not durability or consensus. A deadline may expire after the write committed.</small></> : null}
    <label>Operation<select aria-label={`Operation for ${workload.id}`} value={workload.operation ?? 'read'} onChange={event => onChange(withOperation(graph,workload,event.target.value === 'write' ? 'write' : 'read'))}><option value="read">Read</option><option value="write">Write</option></select></label>
    {workload.operation !== 'write' ? <details><summary>Read retries</summary><label><input type="checkbox" aria-label={`Enable retries for ${workload.id}`} checked={Boolean(workload.retry)} onChange={event => onChange({ ...workload,retry:event.target.checked ? { max_retries:2,backoff_ms:50 } : undefined })} />Retry temporary component failures</label>{workload.retry ? <><label>Additional attempts<input type="number" aria-label={`Retry budget for ${workload.id}`} min={1} max={8} step={1} value={workload.retry.max_retries} onChange={event => { const value=Number(event.target.value);if (Number.isInteger(value) && value>=1 && value<=8) onChange({ ...workload,retry:{ ...workload.retry!,max_retries:value } }); }} /></label><label>Backoff (ms)<input type="number" aria-label={`Retry backoff for ${workload.id}`} min={1} max={86400000} step={1} value={workload.retry.backoff_ms} onChange={event => { const value=Number(event.target.value);if (Number.isSafeInteger(value) && value>=1 && value<=86400000) onChange({ ...workload,retry:{ ...workload.retry!,backoff_ms:value } }); }} /></label></> : null}<small>One read-only budget across the journey. Retries repeat the failed component after fixed backoff; they keep the original end-to-end deadline.</small></details> : null}
    <label>End-to-end deadline (ms; 0 disables)<input type="number" aria-label={`End-to-end deadline for ${workload.id}`} min={0} max={86400000} step={1} value={workload.deadline_ms ?? 0} onChange={event => { const value=Number(event.target.value); if (Number.isSafeInteger(value) && value>=0 && value<=86400000) onChange({ ...workload,deadline_ms:value || undefined }); }} /></label>
    <label>Queue timeout (ms; 0 disables)<input type="number" aria-label={`Queue timeout for ${workload.id}`} min={0} max={86400000} step={1} value={workload.queue_timeout_ms ?? 0} onChange={event => { const timeout = Number(event.target.value); if (Number.isSafeInteger(timeout) && timeout >= 0 && timeout <= 86400000) onChange({ ...workload,queue_timeout_ms:timeout || undefined }); }} /></label>
    <label>Arrival interval (ms)<input type="number" aria-label={`Arrival interval for ${workload.id}`} min={1} max={86400000} step={1} value={workload.arrival_interval_ms} onChange={event => { const interval = Number(event.target.value); if (Number.isSafeInteger(interval) && interval > 0 && interval <= 86400000) onChange({ ...workload,arrival_interval_ms:interval }); }} /></label>
    <label>Traffic duration (ms)<input type="number" aria-label={`Traffic duration for ${workload.id}`} min={1} max={86400000} step={1} value={workload.duration_ms} onChange={event => { const duration = Number(event.target.value); if (Number.isSafeInteger(duration) && duration > 0 && duration <= 86400000 && (workload.traffic_windows ?? []).every(window => window.end_ms <= duration)) onChange({ ...workload,duration_ms:duration }); }} /></label>
    <small>Each path has its own demand. A shorter interval sends more requests through that path and its shared dependencies. Duration must include existing burst windows. Save pattern keeps these values.</small>
  </details>;
}

function ReplicationControls({ graph,workload,onChange }: { graph:Graph;workload:Workload;onChange:(rules:NonNullable<Workload['replication']>) => void }) {
  const edges=graph.edges.filter(edge => edge.relationship==='replicates_to' && graph.nodes.some(node => node.id===edge.source && node.kind==='database') && graph.nodes.some(node => node.id===edge.target && node.kind==='database')).filter((edge,index,all) => all.findIndex(item => item.source===edge.source && item.target===edge.target)===index);
  if (!edges.length) return null;
  const rules=workload.replication ?? [];
  const label=(id:string) => graph.nodes.find(node => node.id===id)?.label ?? id;
  return <details><summary>Replica visibility</summary><p>Single-register eventual visibility. Writes commit at the primary; reads sample the replica version at service completion. Keyed studies and replication cannot be combined yet.</p>{edges.slice(0,32).map(edge => {
    const rule=rules.find(rule => rule.primary===edge.source && rule.replica===edge.target);
    return <div key={`${edge.source}:${edge.target}`}><label><input type="checkbox" aria-label={`Enable replication ${edge.source} to ${edge.target} for ${workload.id}`} checked={Boolean(rule)} onChange={event => onChange(event.target.checked ? [...rules,{ primary:edge.source,replica:edge.target,lag_ms:50 }] : rules.filter(item => item!==rule))} />{label(edge.source)} → {label(edge.target)}</label>{rule ? <label>Visibility delay (ms)<input type="number" aria-label={`Replication lag ${edge.source} to ${edge.target} for ${workload.id}`} min={0} max={86400000} step={1} value={rule.lag_ms} onChange={event => { const lag=Number(event.target.value);if (Number.isSafeInteger(lag) && lag>=0 && lag<=86400000) onChange(rules.map(item => item===rule ? { ...item,lag_ms:lag } : item)); }} /></label> : null}</div>;
  })}<small>Rules affect every workload in the run. Replica outages postpone visibility until recovery. Delay is a logical assumption, not measured network traffic or replication throughput. Save pattern preserves rules.</small></details>;
}

function FailoverControls({ graph,workload,onChange }: { graph:Graph;workload:Workload;onChange:(rules:NonNullable<Workload['failover']>) => void }) {
  const rules=workload.failover ?? [];
  const label=(id:string) => graph.nodes.find(node => node.id===id)?.label ?? id;
  const candidates=[...new Set(workload.path.slice(1))].map(primary => ({ primary,backups:graph.nodes.filter(node => validFailover(graph,workload,{ primary,backup:node.id })) })).filter(item => item.backups.length>0);
  if (!candidates.length && !rules.length) return null;
  return <details><summary>Known-unavailable failover</summary>{rules.length ? <button type="button" onClick={() => onChange([])}>Clear failover policy</button> : null}{candidates.map(({ primary,backups }) => <label key={primary}>{label(primary)} backup<select aria-label={`Backup for ${primary} in ${workload.id}`} disabled={!rules.some(rule => rule.primary===primary) && rules.length>=32} value={rules.find(rule => rule.primary===primary)?.backup ?? ''} onChange={event => onChange([...rules.filter(rule => rule.primary!==primary),...(event.target.value ? [{ primary,backup:event.target.value }] : [])])}><option value="">No backup</option>{backups.map(node => <option key={node.id} value={node.id}>{node.label}</option>)}</select></label>)}<small>At departure, use a healthy backup only when the primary is already in an outage and all required wires exist. This assumes known health; probes, promotion and mid-flight redirection are not modelled. Database failover is read-only.</small></details>;
}

function BreakerControls({ graph,workload,onChange }: { graph:Graph;workload:Workload;onChange:(rules:NonNullable<Workload['circuit_breakers']>) => void }) {
  const rules=workload.circuit_breakers ?? [];
  const ids=[...workload.path.slice(1),...(workload.failover ?? []).map(rule => rule.backup)];
  const nodes=graph.nodes.filter(node => node.kind!=='external' && ids.includes(node.id));
  if (!nodes.length && !rules.length) return null;
  return <details><summary>Caller circuit breakers</summary>{rules.length ? <button type="button" onClick={() => onChange([])}>Clear circuit policy</button> : null}{nodes.map(node => {
    const rule=rules.find(rule => rule.node_id===node.id);
    return <div key={node.id}><label><input type="checkbox" aria-label={`Guard ${node.id} for ${workload.id}`} checked={Boolean(rule)} disabled={!rule && rules.length>=32} onChange={event => onChange(event.target.checked ? [...rules,{ node_id:node.id,failure_threshold:3,cooldown_ms:100 }] : rules.filter(item => item!==rule))} />{node.label}</label>{rule ? <><label>Consecutive failures<input type="number" aria-label={`Circuit threshold ${node.id} for ${workload.id}`} min={1} max={1000} step={1} value={rule.failure_threshold} onChange={event => { const value=Number(event.target.value);if (Number.isInteger(value) && value>=1 && value<=1000) onChange(rules.map(item => item===rule ? { ...item,failure_threshold:value } : item)); }} /></label><label>Cooldown (ms)<input type="number" aria-label={`Circuit cooldown ${node.id} for ${workload.id}`} min={1} max={86400000} step={1} value={rule.cooldown_ms} onChange={event => { const value=Number(event.target.value);if (Number.isSafeInteger(value) && value>=1 && value<=86400000) onChange(rules.map(item => item===rule ? { ...item,cooldown_ms:value } : item)); }} /></label></> : null}</div>;
  })}<small>Policies apply to participating workloads at actual caller/dependency boundaries. Edits synchronize participating profiles sharing a caller boundary; independent callers and unguarded profiles stay separate. After cooldown, one application request probes recovery. This guards a processing stage, not the whole downstream call chain.</small></details>;
}

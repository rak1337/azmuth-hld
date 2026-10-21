import type { Workload } from '@azmuth-hld/contracts';
export type BrokerRestartWindow=NonNullable<Workload['broker_restarts']>[number];

/** Crashes remain distinct events; only exact duplicate shared declarations collapse. */
export function collectedBrokerRestarts(active:readonly Workload[],path:readonly string[]):BrokerRestartWindow[] {
  const unique=new Map<string,BrokerRestartWindow>();
  for (const workload of active) for (const window of workload.broker_restarts ?? []) if (path.includes(window.node_id)) unique.set(JSON.stringify([window.node_id,window.start_ms,window.end_ms,window.durable!==false]),{ ...window });
  return [...unique.values()].sort((a,b) => a.node_id.localeCompare(b.node_id) || a.start_ms-b.start_ms || a.end_ms-b.end_ms);
}
export function validBrokerRestarts(value:unknown,path:readonly string[] | undefined):value is BrokerRestartWindow[] {
  if (!Array.isArray(value) || value.length>32 || !Array.isArray(path) || !path.every(node => typeof node==='string')) return false;
  const windows:BrokerRestartWindow[]=value;
  if (windows.some(window => !window || window.durable!==undefined && typeof window.durable!=='boolean' || typeof window.node_id!=='string' || !path.includes(window.node_id) || !Number.isSafeInteger(window.start_ms) || window.start_ms<0 || !Number.isSafeInteger(window.end_ms) || window.end_ms<=window.start_ms || window.end_ms>86400000)) return false;
  const sorted=collectedBrokerRestarts([{ broker_restarts:windows } as Workload],path);
  return sorted.every((window,index) => index===0 || sorted[index-1]!.node_id!==window.node_id || sorted[index-1]!.end_ms<=window.start_ms);
}
export function updateSharedBrokerRestarts(active:readonly Workload[],id:string,windows:BrokerRestartWindow[]):Workload[] {
  const selected=active.find(workload => workload.id===id);
  if (!selected) return [...active];
  const affected=new Set([...(selected.broker_restarts ?? []),...windows].map(window => window.node_id));
  return active.map(workload => workload.id!==id && !workload.path.some(node => affected.has(node)) && !workload.broker_restarts?.some(window => affected.has(window.node_id)) ? workload : ({ ...workload,broker_restarts:workload.id===id ? windows.map(window => ({ ...window })) : [...(workload.broker_restarts ?? []).filter(window => !affected.has(window.node_id)),...windows.filter(window => workload.path.includes(window.node_id)).map(window => ({ ...window }))] }));
}
export function joinSharedBrokerRestarts(active:readonly Workload[],incoming:Workload):Workload {
  const shared=collectedBrokerRestarts(active,incoming.path);
  const sharedNodes=new Set(shared.map(window => window.node_id));
  if (!shared.length && incoming.broker_restarts==null) return incoming;
  return { ...incoming,broker_restarts:[...shared,...(incoming.broker_restarts ?? []).filter(window => !sharedNodes.has(window.node_id)).map(window => ({ ...window }))] };
}

/** Materialize the physical calendar on each participant so edits/removal have one shared meaning. */
export function synchronizeBrokerRestarts(active:readonly Workload[]):Workload[] {
  return active.map(workload => {
    const windows=collectedBrokerRestarts(active,workload.path);
    return !windows.length && workload.broker_restarts==null ? workload : { ...workload,broker_restarts:windows };
  });
}

import type { Graph, Workload } from '@azmuth-hld/contracts';
import { physicalReadConflict, physicalReadTargets, withPhysicalRead } from './physicalReadSettings';

export function PhysicalReadControls({ graph, workload, workloads, onChange }: { graph: Graph; workload: Workload; workloads: readonly Workload[]; onChange: (workload: Workload) => void }) {
  const choices = physicalReadTargets(graph, workload);
  const policy = workload.physical_read_quorum;
  const final = workload.path.at(-1)!;
  if (workload.operation === 'write' || !choices.includes(final) && !policy) return null;
  const change = (next: Workload['physical_read_quorum']) => onChange(withPhysicalRead(graph, workloads, workload, next ?? undefined));
  return <details className="workload-burst">
    <summary>Parallel database reads</summary>
    <label><input type="checkbox" aria-label={`Parallel database reads for ${workload.id}`} checked={Boolean(policy)} disabled={!policy && physicalReadConflict(workload)} onChange={event => change(event.target.checked ? { targets: [final], required_replies: 1, response_payload_bytes: 1024 } : undefined)} />Wait for replies from selected copies</label>
    {!policy && physicalReadConflict(workload) ? <small>Turn off read freshness barriers, retries, failover, circuits, producer acceptance and admission backpressure before enabling parallel reads.</small> : null}
    {policy ? <>
      {[...new Set([...choices, ...policy.targets])].map(id => <label key={id}><input type="checkbox" aria-label={`Query ${id} for ${workload.id}`} checked={policy.targets.includes(id)} disabled={id === final || !policy.targets.includes(id) && policy.targets.length >= 8 || policy.targets.includes(id) && policy.targets.length <= policy.required_replies} onChange={event => change({ ...policy, targets: event.target.checked ? [...policy.targets, id] : policy.targets.filter(target => target !== id) })} />{graph.nodes.find(node => node.id === id)?.label ?? id}{!choices.includes(id) ? ' (read wire unavailable)' : ''}</label>)}
      <label>Successful replies<select aria-label={`Required replies for ${workload.id}`} value={policy.required_replies} onChange={event => change({ ...policy, required_replies: Number(event.target.value) })}>{policy.targets.map((_, index) => <option key={index + 1} value={index + 1}>{index + 1} of {policy.targets.length}</option>)}</select></label>
      <label>Reply payload (bytes)<input type="number" aria-label={`Reply payload for ${workload.id}`} min={0} max={1_073_741_824} step={1} value={policy.response_payload_bytes} onChange={event => { const bytes = Number(event.target.value); if (Number.isSafeInteger(bytes) && bytes >= 0 && bytes <= 1_073_741_824) change({ ...policy, response_payload_bytes: bytes }); }} /></label>
      <small>Queries use real database workers and read wires. Replies travel back along those wires; issued work continues after quorum. Set request timing and payload under Link timing and capacity. Quorum can still return stale data.</small>
    </> : null}
  </details>;
}

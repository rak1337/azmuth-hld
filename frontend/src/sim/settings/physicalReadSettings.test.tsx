import { materializePattern } from '../materializePattern';
import { beforeEach, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import type { Graph, Workload } from '@azmuth-hld/contracts';
import { physicalReadTargets, withPhysicalRead } from './physicalReadSettings';
import { PhysicalReadControls } from './PhysicalReadControls';
import { applyProfile, readProfiles, saveWorkloadProfile } from '../workloadProfileStorage';
import { defaultRunSettings } from '../runInputs';
import { withOperation, workloadHops } from '../workloadWiring';
import { returnToEntry } from '../workloadRoute';

const graph = {
  nodes: ['api', 'primary', 'replica', 'unwired', 'other'].map(id => ({ id, label: id, kind: id === 'api' ? 'service' : 'database' })),
  edges: [
    { source: 'api', target: 'primary', relationship: 'reads_from' },
    { source: 'api', target: 'replica', relationship: 'reads_from' },
    { source: 'api', target: 'other', relationship: 'reads_from' },
    { source: 'primary', target: 'replica', relationship: 'replicates_to' },
    { source: 'primary', target: 'unwired', relationship: 'replicates_to' },
    { source: 'primary', target: 'api', relationship: 'calls' },
  ],
} as Graph;
const workload: Workload = { id: 'Read', path: ['api', 'primary'], operation: 'read', arrival_interval_ms: 10, duration_ms: 100 };
beforeEach(() => { cleanup(); localStorage.clear(); });
it('offers only actual read wires in one copy group and captures shared visibility timing', () => {
  expect(physicalReadTargets(graph, workload)).toEqual(['primary', 'replica']);
  const active = { ...workload, replication: [{ primary: 'primary', replica: 'replica', lag_ms: 15 }] };
  const configured = withPhysicalRead(graph, [active], workload, { targets: ['primary', 'replica'], required_replies: 2, response_payload_bytes: 128 });
  expect(configured.replication).toContainEqual({ primary: 'primary', replica: 'replica', lag_ms: 15 });
  expect(workloadHops(configured)).toContainEqual({ from: 'api', to: 'replica' });
  expect(withOperation(graph, configured, 'write').physical_read_quorum).toBeUndefined();
  expect(returnToEntry(graph, configured)?.physical_read_quorum).toBeUndefined();
});
it('persists the complete physical policy and off-path query timing without sharing mutable targets', () => {
  const configured = { ...withPhysicalRead(graph, [], workload, { targets: ['primary', 'replica'], required_replies: 2, response_payload_bytes: 128 }), link_delays: [{ from: 'api', to: 'replica', latency_ms: 8, payload_bytes: 64 }] };
  const saved = saveWorkloadProfile('physical', configured);
  expect(saved).toHaveLength(1);
  const loaded = applyProfile(defaultRunSettings(), saved[0]!).workloads![0]!;
  expect(loaded.physical_read_quorum).toEqual(configured.physical_read_quorum);
  expect(loaded.link_delays).toEqual(configured.link_delays);
  loaded.physical_read_quorum!.targets.pop();
  expect(readProfiles('physical')[0]!.physicalReadQuorum!.targets).toEqual(['primary', 'replica']);
});
it('rejects corrupt or incompatible saved query requirements', () => {
  const saved = saveWorkloadProfile('physical', withPhysicalRead(graph, [], workload, { targets: ['primary'], required_replies: 1, response_payload_bytes: 0 }))[0]!;
  for (const policy of [{ targets: ['primary', 'primary'], required_replies: 1, response_payload_bytes: 0 }, { targets: ['primary'], required_replies: 2, response_payload_bytes: 0 }, { targets: ['replica'], required_replies: 1, response_payload_bytes: 0 }]) {
    localStorage.setItem('azmuth:workloads:v1:physical', JSON.stringify([{ ...saved, physicalReadQuorum: policy }]));
    expect(readProfiles('physical')).toEqual([]);
  }
  localStorage.setItem('azmuth:workloads:v1:physical', JSON.stringify([{ ...saved, retry: { max_retries: 1, backoff_ms: 1 } }]));
  expect(readProfiles('physical')).toEqual([]);
});
it('enables compact controls, adds a copy, and requires an explicit reply threshold', () => {
  const change = vi.fn();
  const view = render(<PhysicalReadControls graph={graph} workload={workload} workloads={[workload]} onChange={change} />);
  fireEvent.click(screen.getByLabelText('Parallel database reads for Read'));
  const enabled = change.mock.calls.at(-1)![0] as Workload;
  expect(enabled.physical_read_quorum?.targets).toEqual(['primary']);
  view.rerender(<PhysicalReadControls graph={graph} workload={enabled} workloads={[enabled]} onChange={change} />);
  fireEvent.click(screen.getByLabelText('Query replica for Read'));
  const both = change.mock.calls.at(-1)![0] as Workload;
  expect(both.physical_read_quorum?.targets).toEqual(['primary', 'replica']);
  view.rerender(<PhysicalReadControls graph={graph} workload={both} workloads={[both]} onChange={change} />);
  fireEvent.change(screen.getByLabelText('Required replies for Read'), { target: { value: '2' } });
  expect(change.mock.calls.at(-1)![0].physical_read_quorum.required_replies).toBe(2);
});
it('blocks enabling an unsupported retry combination', () => {
  render(<PhysicalReadControls graph={graph} workload={{ ...workload, retry: { max_retries: 1, backoff_ms: 10 } }} workloads={[]} onChange={vi.fn()} />);
  expect((screen.getByLabelText('Parallel database reads for Read') as HTMLInputElement).disabled).toBe(true);
});

it('captures all queried replicas when the main path ends at another replica', () => {
  const read = { ...workload, path: ['api', 'replica'] };
  const configured = withPhysicalRead(graph, [], read, { targets: ['replica', 'primary'], required_replies: 2, response_payload_bytes: 128 });
  const captured = materializePattern([configured], configured, graph);
  expect(captured.replication).toContainEqual({ primary: 'primary', replica: 'replica', lag_ms: 0 });
  const saved = saveWorkloadProfile('replica-read', captured);
  expect(applyProfile(defaultRunSettings(), saved[0]!).workloads![0]!.physical_read_quorum).toEqual(configured.physical_read_quorum);
});

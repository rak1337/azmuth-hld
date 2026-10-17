import { expect,it,vi } from 'vitest';
import type { Graph } from '@azmuth-hld/contracts';
import before from './fixtures/mixed-scaling-before.json';
import after from './fixtures/mixed-scaling-after.json';
import type { SimulationReport,SimulationResponse } from './types';
import type { SimulationAttempt } from './client';
import { defaultRunSettings } from './runInputs';
import { compareMixedScaling,runMixedScaling,scalingCandidate } from './mixedScaling';
const attempt=(fixture:typeof before):SimulationAttempt => ({ outcome:'completed',report:fixture.result as unknown as SimulationReport,response:fixture as unknown as SimulationResponse });
const baseline=attempt(before),scaled=attempt(after);
const graph:Graph={ schema_version:'0.3.0',graph_id:'trial',revision:'rev-1',nodes:[{ id:'api',kind:'service',label:'API',configuration:{ replicas:1 } }],edges:[],provenance:{ sources:[] } };
it('compares native mixed workload results from one doubled station', () => {
  const result=compareMixedScaling(baseline,scaled,'api');
  expect(result?.verdict).toBe('improved');
  expect(result?.workloads.map(item => item.id)).toEqual(['read','write']);
  expect(result?.workloads.every(item => item.after.p95!<item.before.p95!)).toBe(true);
  expect(compareMixedScaling(baseline,baseline,'api')).toBeNull();
});
it('refuses incomplete coverage and changed demand instead of inventing scaling advice', () => {
  for (const mutate of [(report:SimulationReport):SimulationReport => ({ ...report,covered_ms:report.covered_ms-1 }),(report:SimulationReport):SimulationReport => ({ ...report,model:{ ...report.model,run:{ ...report.model.run,seed:report.model.run.seed+1 } } }),(report:SimulationReport):SimulationReport => ({ ...report,stop:'event_budget_exhausted' })]) {
    const copy=structuredClone(scaled);
    if (copy.outcome==='completed') expect(compareMixedScaling(baseline,{ ...copy,report:mutate(copy.report) },'api')).toBeNull();
  }
});
it('flags another workload regression even when total latency improves', () => {
  const copy=structuredClone(scaled);
  if (copy.outcome==='completed') {
    const workload=copy.report.workloads![1]!;
    workload.completed-=1;workload.rejected+=1;
  }
  expect(compareMixedScaling(baseline,copy,'api')?.verdict).toBe('tradeoff');
});
it('changes only one count and never mutates the canvas', async () => {
  const candidate=scalingCandidate(graph,'api')!;
  expect(candidate.nodes[0]?.configuration.replicas).toBe(2);
  expect(graph.nodes[0]?.configuration.replicas).toBe(1);
  expect(scalingCandidate(graph,'missing')).toBeNull();
  const settings={ ...defaultRunSettings(),workloads:(before.result as unknown as SimulationReport).model.run.workloads };
  const execute=vi.fn(async () => baseline);
  const controller=new AbortController();
  await runMixedScaling(graph,settings,'api',controller.signal,execute);
  expect(execute).toHaveBeenCalledTimes(2);
  const calls=execute.mock.calls as unknown as [{ graph:Graph;run:unknown }][];
  expect(calls[0]![0].run).toEqual(calls[1]![0].run);
  expect(calls[1]![0].graph).toEqual(candidate);
  controller.abort();
  expect(await runMixedScaling(graph,settings,'api',controller.signal,execute)).toEqual([]);
});

it('does not hide slower producer acknowledgement behind faster background completion', () => {
  const a=structuredClone(baseline),b=structuredClone(scaled);
  if (a.outcome!=='completed' || b.outcome!=='completed') throw new Error('Expected native results');
  const handoff=(p95:number) => ({ accepted:10,completed:10,rejected:0,in_system:0,producer_ack_latency:{ status:'available' as const,count:10,min_ms:1,median_ms:1,p95_ms:p95,max_ms:p95 } });
  a.report.workloads![0]!.async_handoff=handoff(2);
  b.report.workloads![0]!.async_handoff=handoff(3);
  expect(compareMixedScaling(a,b,'api')?.verdict).toBe('tradeoff');
});

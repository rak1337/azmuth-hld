import { expect, it } from 'vitest';
import fixture from './fixtures/dependency-outage.json';
import type { SimulationReport } from './types';
import { buildFrame, buildFrameIndex } from './frame';
const report=fixture.result as unknown as SimulationReport;
it('uses half-open declared outage windows without inventing outage trace events', () => {
  const index=buildFrameIndex(report);
  const at=(time:number) => buildFrame(index,time).stations.find(station => station.id==='api')!;
  expect(at(14).outageDeclared).toBe(false);
  expect(at(15).outageDeclared).toBe(true);
  expect(at(44).outageDeclared).toBe(true);
  expect(at(45).outageDeclared).toBe(false);
  expect(at(15).busyServers).toBeGreaterThan(0);
  expect(index.trace).toHaveLength(report.trace.length);
});
it('knows declared windows even when trace occupancy is unavailable', () => {
  const trace=report.trace.slice(-2);
  const index=buildFrameIndex({ ...report,trace,truncation:{ ...report.truncation,truncated:true,kept:2,dropped:report.trace.length-2 } });
  expect(buildFrame(index,20).stations.find(station => station.id==='api')).toMatchObject({ outageDeclared:true,lowerBound:true,stateSequence:-1 });
});
it('merges physical windows contributed by multiple workloads without mutating the report', () => {
  const workload=report.model.run.workloads![0]!;
  const combined={ ...report,model:{ ...report.model,run:{ ...report.model.run,workloads:[workload,{ ...workload,id:'peer',outages:[{ node_id:'api',start_ms:40,end_ms:60 },{ node_id:'api',start_ms:60,end_ms:70 }] }] } } };
  const index=buildFrameIndex(combined);
  expect(index.outageWindows.get('api')).toEqual([{ startMs:15,endMs:70 }]);
  expect(buildFrame(index,69).stations.find(station => station.id==='api')!.outageDeclared).toBe(true);
  expect(buildFrame(index,70).stations.find(station => station.id==='api')!.outageDeclared).toBe(false);
  expect(workload.outages).toEqual([{ node_id:'api',start_ms:15,end_ms:45 }]);
});

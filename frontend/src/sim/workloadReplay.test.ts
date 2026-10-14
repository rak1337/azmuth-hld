import { describe, expect, it } from 'vitest';
import fixture from './fixtures/workload-mix.json';
import type { SimulationReport } from './types';
import { buildFrameIndex, journeyOf } from './frame';
import { workloadReplayRequest } from './workloadReplay';
import validateWorkloadMetrics from '../graph/generated/workloadMetrics';
const report = fixture.result as unknown as SimulationReport;
describe('named workload results and replay', () => {
  it('replays the selected declared path and no other workload', () => {
    const index = buildFrameIndex(report);
    for (const [id, destination] of [['read','cache'], ['write','primary']] as const) {
      const request = workloadReplayRequest(index, id)!;
      expect(index.trace.find(event => event.request === request)?.workload_id).toBe(id);
      expect(journeyOf(index, request)?.visits.at(-1)?.stationId).toBe(destination);
      expect(journeyOf(index, request)?.complete).toBe(true);
    }
  });
  it('does not substitute another workload when the retained trace has no matching visits', () => {
    const retained = buildFrameIndex({ ...report, trace: report.trace.filter(event => event.workload_id === 'read'), truncation: { ...report.truncation, truncated: true } });
    expect(workloadReplayRequest(retained, 'write')).toBeNull();
    expect(workloadReplayRequest(retained, 'read')).not.toBeNull();
  });
  it('validates Rust totals and reconciles each workload independently', () => {
    for (const workload of report.workloads!) {
      expect(validateWorkloadMetrics(workload)).toBe(true);
      expect(workload.ingress_arrivals).toBe(workload.completed + workload.rejected + workload.in_system);
      expect(validateWorkloadMetrics({ ...workload, completed: 'unknown' })).toBe(false);
    }
    expect(report.workloads!.reduce((sum,item) => sum+item.completed,0)).toBe(report.network.completed);
  });
});

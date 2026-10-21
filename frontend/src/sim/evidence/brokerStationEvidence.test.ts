import { expect,it } from 'vitest';
import sync from '../fixtures/broker-restart-sync.json';
import loss from '../fixtures/volatile-broker-queued.json';
import type { SimulationReport } from '../types';
import { buildFrame,buildFrameIndex } from '../frame';
import { queueExplanation } from '../queueExplanation';
function facts(report:SimulationReport):string {
  return queueExplanation(report,buildFrame(buildFrameIndex(report),3).stations.find(station => station.id==='queue')!).join(' ');
}
it('reports physical queue crashes even without an async producer-acceptance summary', () => {
  const report=sync.result as unknown as SimulationReport;
  expect(report.workloads![0]!.async_handoff).toBeUndefined();
  expect(facts(report)).toContain('Physical broker across the observed run: 1 crashes');
  expect(facts(report)).not.toContain('Broker retained-message inventory at the observation boundary: 0');
});
it('distinguishes actual retained inventory and physical loss from local queue depth', () => {
  const report=loss.result as unknown as SimulationReport;
  const text=facts(report);
  expect(text).toContain('Broker retained-message inventory at the observation boundary: 0');
  expect(text).toContain('2 lost records');
  expect(text).toContain('separate from this component\'s local waiting depth');
  expect(text).toContain('not summed across workload summaries');
});
it('keeps missing queue-level fields unavailable instead of inferring executed events from inputs', () => {
  const report=loss.result as unknown as SimulationReport;
  const legacy={ ...report,stations:report.stations.map(station => ({ ...station,broker_restarts:undefined,broker_retained:undefined })) };
  expect(facts(legacy)).toContain('Queue-level broker restart evidence is unavailable');
  expect(facts(legacy)).toContain('Queue-level retained-message inventory is unavailable');
});

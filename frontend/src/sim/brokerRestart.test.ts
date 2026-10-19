import { expect,it } from 'vitest';
import native from './fixtures/durable-broker-restart.json';
import type { SimulationReport } from './types';
import { buildFrame,buildFrameIndex } from './frame';
import { asyncHandoffSummary } from './asyncHandoffSummary';
it('marks the declared broker restart window while consumer work and redelivery remain trace-driven', () => {
  const report=native.result as unknown as SimulationReport;
  const index=buildFrameIndex(report);
  expect(buildFrame(index,2).stations.find(station => station.id==='queue')?.outageDeclared).toBe(false);
  expect(buildFrame(index,3).stations.find(station => station.id==='queue')?.outageDeclared).toBe(true);
  expect(buildFrame(index,7).stations.find(station => station.id==='queue')?.outageDeclared).toBe(true);
  expect(buildFrame(index,8).stations.find(station => station.id==='queue')?.outageDeclared).toBe(false);
  expect(buildFrame(index,12).inSystem).toBe(0);
  const summary=asyncHandoffSummary(report.workloads![0]!);
  expect(summary).toContain('Physical durable-broker crashes: 1');
  expect(summary).toContain('retained-message survivals across crashes: 1');
  expect(summary).toContain('Persistence is an explicit model assumption');
});

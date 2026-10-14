import { describe, expect, it } from 'vitest';
import fixture from './fixtures/link-bandwidth.json';
import type { SimulationReport } from './types';
import validateLinkMetrics from '../graph/generated/linkMetrics';
const report = fixture.result as unknown as SimulationReport;
describe('full-state link evidence', () => {
  it('reports wire waiting separately from transmitting and destination deliveries', () => {
    const link = report.links![0]!;
    expect(validateLinkMetrics(link)).toBe(true);
    expect(link.departures).toBe(2);
    expect(link.waiting).toBe(1);
    expect(link.transmitting).toBe(1);
    expect(link.deliveries).toBe(0);
    expect(link.completed_payload_bytes).toBe(0);
    expect(link.busy_ms).toBe(5);
    expect(link.utilisation_permille).toBe(1000);
    expect(link.departures).toBe(link.waiting+link.transmitting+link.propagating+link.arrival_pending+link.deliveries);
  });
  it('rejects malformed metric types using the generated Rust schema', () => {
    expect(validateLinkMetrics({ ...report.links![0],waiting:'unknown' })).toBe(false);
  });
});

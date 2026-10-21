import { describe, expect, it } from 'vitest';
import type { Workload } from '@azmuth-hld/contracts';
import { updateSharedLinks, joinSharedWires } from './sharedWireSettings';
const profile = (id: string, bytes: number): Workload => ({ id, path: ['api','db'], arrival_interval_ms: 20, duration_ms: 1000, link_delays: [{ from:'api',to:'db',latency_ms:5,bandwidth_bytes_per_sec:1000,payload_bytes:bytes }] });
describe('shared physical wires', () => {
  it('updates shared capacity and propagation while retaining workload payloads', () => {
    const original = [profile('read',100),profile('write',200)];
    const links = [{ ...original[0]!.link_delays![0]!, latency_ms:80, bandwidth_bytes_per_sec:5000, cross_region_ms:20, payload_bytes:300 }];
    const changed = updateSharedLinks(original,'read',links);
    expect(changed[1]?.link_delays?.[0]).toEqual({ ...links[0],payload_bytes:200 });
    expect(original[1]?.link_delays?.[0]?.latency_ms).toBe(5);
  });
  it('adds a profile using existing physical assumptions without copying another payload', () => {
    const incoming = { ...profile('write',200),link_delays:[{ from:'api',to:'db',latency_ms:90,bandwidth_bytes_per_sec:20,payload_bytes:200 }] };
    const joined = joinSharedWires([profile('read',100)],incoming);
    expect(joined.link_delays?.[0]).toMatchObject({ latency_ms:5,bandwidth_bytes_per_sec:1000,payload_bytes:200 });
    expect(incoming.link_delays[0]?.latency_ms).toBe(90);
  });
});

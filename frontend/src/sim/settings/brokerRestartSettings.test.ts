import { beforeEach,expect,it } from 'vitest';
import type { Workload } from '@azmuth-hld/contracts';
import { collectedBrokerRestarts,joinSharedBrokerRestarts,synchronizeBrokerRestarts,updateSharedBrokerRestarts,validBrokerRestarts } from './brokerRestartSettings';
import { saveWorkloadProfile,readProfiles,applyProfile } from '../workloadProfileStorage';
import { defaultRunSettings } from '../runInputs';
import { materializePattern } from '../materializePattern';
const window={ node_id:'queue',start_ms:3,end_ms:80 };
const base:Workload={ id:'jobs',path:['api','queue','worker'],arrival_interval_ms:100,duration_ms:1 };
beforeEach(() => localStorage.clear());
it('captures shared restart events in standalone profiles without changing completion policy or demand', () => {
  const owner={ ...base,id:'owner',async_handoff:'queue',broker_restarts:[window] };
  const pattern=materializePattern([owner,base],base);
  expect(pattern.broker_restarts).toEqual([window]);
  expect(pattern.async_handoff).toBeUndefined();
  const saved=saveWorkloadProfile('broker',pattern)[0]!;
  const loaded=applyProfile(defaultRunSettings(),saved);
  expect(loaded.durationMs).toBe(80);
  expect(loaded.workloads![0]).toMatchObject({ duration_ms:1,broker_restarts:[window] });
  expect(readProfiles('broker')[0]!.brokerRestarts).toEqual([window]);
  expect(base.broker_restarts).toBeUndefined();
});
it('synchronizes edits and removals while new participants adopt the active calendar', () => {
  const active=synchronizeBrokerRestarts([{ ...base,broker_restarts:[window] },{ ...base,id:'peer' }]);
  expect(active[1]!.broker_restarts).toEqual([window]);
  const incoming={ ...base,id:'incoming',broker_restarts:[{ ...window,start_ms:4,end_ms:5 }] };
  expect(joinSharedBrokerRestarts(active,incoming).broker_restarts).toEqual([window]);
  const updated=updateSharedBrokerRestarts(active,'peer',[{ ...window,end_ms:90 }]);
  expect(updated.every(workload => workload.broker_restarts?.[0]?.end_ms===90)).toBe(true);
  expect(updateSharedBrokerRestarts(updated,'peer',[]).every(workload => workload.broker_restarts?.length===0)).toBe(true);
  expect(collectedBrokerRestarts(active,base.path)).toEqual([window]);
});
it('refuses overlapping crashes without merging them and tolerates exact shared duplicates', () => {
  expect(validBrokerRestarts([window,window],base.path)).toBe(true);
  expect(validBrokerRestarts([window,{ ...window,start_ms:4,end_ms:90 }],base.path)).toBe(false);
  for (const invalid of [{ ...window,start_ms:80 },{ ...window,end_ms:86400001 },{ ...window,node_id:'missing' }]) expect(() => saveWorkloadProfile('bad',{ ...base,broker_restarts:[invalid] })).toThrow();
  expect(validBrokerRestarts([window],42 as unknown as string[])).toBe(false);
  expect(() => materializePattern([{ ...base,broker_restarts:[window] },{ ...base,id:'peer',broker_restarts:[{ ...window,start_ms:4,end_ms:90 }] }],base)).toThrow(/overlapping/);
});
it('preserves volatile persistence choices and refuses conflicting declarations at the same time', () => {
  const volatile={ ...window,durable:false };
  const saved=saveWorkloadProfile('volatile',{ ...base,async_handoff:'queue',broker_restarts:[volatile] })[0]!;
  expect(applyProfile(defaultRunSettings(),saved).workloads![0]!.broker_restarts).toEqual([volatile]);
  expect(validBrokerRestarts([window,{ ...window,durable:true }],base.path)).toBe(true);
  expect(validBrokerRestarts([window,volatile],base.path)).toBe(false);
  expect(validBrokerRestarts([{ ...window,durable:'false' }],base.path)).toBe(false);
});

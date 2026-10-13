import { beforeEach, describe, expect, it } from 'vitest';
import { defaultRunSettings } from './runInputs';
import { applyProfile, readProfiles, removeProfile, saveProfile } from './workloadProfileStorage';
beforeEach(()=>localStorage.clear());
describe('saved workload profiles',()=>{
  it('persists profiles per drawing, updates names, and removes only the requested profile',()=>{
    saveProfile('g',{...defaultRunSettings(),id:'Read',pathSource:'api',pathTarget:'db'});
    saveProfile('g',{...defaultRunSettings(),id:'Upload',arrivalIntervalMs:100});
    saveProfile('g',{...defaultRunSettings(),id:'Read',pathSource:'api',pathTarget:'cache',arrivalIntervalMs:40});
    expect(readProfiles('other')).toEqual([]);
    expect(readProfiles('g')).toHaveLength(2);
    expect(readProfiles('g')[0]?.target).toBe('cache');
    expect(removeProfile('g','Upload').map(p=>p.name)).toEqual(['Read']);
  });
  it('rejects damaged records and does not reset unrelated assumptions when applying a profile',()=>{
    localStorage.setItem('azmuth:workloads:v1:g',JSON.stringify([{name:'bad',arrivalIntervalMs:0,durationMs:100}]));
    expect(readProfiles('g')).toEqual([]);
    const profile=saveProfile('g',{...defaultRunSettings(),id:'Read',arrivalIntervalMs:50})[0]!;
    const applied=applyProfile({...defaultRunSettings(),seed:123,queueCapacity:10},profile);
    expect(applied.seed).toBe(123);
    expect(applied.queueCapacity).toBe(10);
    expect(applied.arrivalIntervalMs).toBe(50);
  });
});

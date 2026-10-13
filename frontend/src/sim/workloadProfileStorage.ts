import type { RunSettings } from './runInputs';

export interface WorkloadProfile {
  name: string;
  source?: string;
  target?: string;
  arrivalIntervalMs: number;
  durationMs: number;
}
const key = (graphId: string) => `azmuth:workloads:v1:${graphId}`;
const whole = (value: unknown): value is number => typeof value === 'number' && Number.isSafeInteger(value) && value > 0;
function valid(value: unknown): value is WorkloadProfile {
  if (!value || typeof value !== 'object') return false;
  const p = value as Partial<WorkloadProfile>;
  return typeof p.name === 'string' && p.name.trim().length > 0 && p.name.length <= 80 && whole(p.arrivalIntervalMs) && whole(p.durationMs) &&
    (p.source === undefined || typeof p.source === 'string') && (p.target === undefined || typeof p.target === 'string') && Boolean(p.source) === Boolean(p.target);
}
export function readProfiles(graphId: string): WorkloadProfile[] {
  try {
    const raw: unknown = JSON.parse(localStorage.getItem(key(graphId)) ?? '[]');
    return Array.isArray(raw) ? raw.filter(valid).slice(0, 30) : [];
  } catch { return []; }
}
/** Read the latest storage before modifying it, rather than overwriting another tab's saved profiles. */
export function saveProfile(graphId: string, settings: RunSettings): WorkloadProfile[] {
  const profile: WorkloadProfile = { name: settings.id.trim(), source: settings.pathSource, target: settings.pathTarget, arrivalIntervalMs: settings.arrivalIntervalMs, durationMs: settings.durationMs };
  if (!valid(profile)) throw new Error('Give the workload a name and valid traffic settings before saving.');
  const profiles = readProfiles(graphId);
  const existing = profiles.findIndex(p => p.name === profile.name);
  if (existing >= 0) profiles[existing] = profile;
  else { if (profiles.length >= 30) throw new Error('This drawing already has 30 profiles. Remove one before saving another.'); profiles.push(profile); }
  localStorage.setItem(key(graphId), JSON.stringify(profiles));
  return profiles;
}
export function removeProfile(graphId: string, name: string): WorkloadProfile[] {
  const profiles = readProfiles(graphId).filter(profile => profile.name !== name);
  localStorage.setItem(key(graphId), JSON.stringify(profiles));
  return profiles;
}
export function applyProfile(settings: RunSettings, profile: WorkloadProfile): RunSettings {
  return { ...settings, workloads: undefined, id: profile.name, pathSource: profile.source, pathTarget: profile.target, arrivalIntervalMs: profile.arrivalIntervalMs, durationMs: profile.durationMs };
}

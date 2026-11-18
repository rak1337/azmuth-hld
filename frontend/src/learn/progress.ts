/**
 * Which steps a learner has seen, and where they left off, kept in this browser only.
 *
 * Storage can be missing or refuse writes (private windows, blocked site data). Every read and write is
 * guarded, so the course works the same without it; it just forgets between visits.
 */

import { useSyncExternalStore } from "react";

const KEY = "azmuth-hld.learn.progress";

export interface Progress {
  /** Step ids seen, per lesson. */
  readonly seen: Readonly<Record<string, readonly string[]>>;
  readonly last: { readonly lessonId: string; readonly step: number } | null;
}

const EMPTY: Progress = { seen: {}, last: null };
const listeners = new Set<() => void>();
let current: Progress | null = null;

function load(): Progress {
  try {
    const raw = window.localStorage.getItem(KEY);
    if (raw === null) return EMPTY;
    const parsed = JSON.parse(raw) as Partial<Progress>;
    const seen: Record<string, string[]> = {};
    if (parsed.seen !== null && typeof parsed.seen === "object") {
      for (const [lesson, steps] of Object.entries(parsed.seen)) {
        if (Array.isArray(steps)) seen[lesson] = steps.filter((step): step is string => typeof step === "string");
      }
    }
    const last = parsed.last;
    const lastOk = last !== null && typeof last === "object" && typeof last.lessonId === "string" && typeof last.step === "number";
    return { seen, last: lastOk ? { lessonId: last.lessonId, step: last.step } : null };
  } catch {
    return EMPTY;
  }
}

function read(): Progress {
  current ??= load();
  return current;
}

function write(next: Progress): void {
  current = next;
  try {
    window.localStorage.setItem(KEY, JSON.stringify(next));
  } catch {
    // Kept in memory for this visit.
  }
  for (const listener of listeners) listener();
}

export function markSeen(lessonId: string, stepId: string, step: number): void {
  const progress = read();
  const steps = progress.seen[lessonId] ?? [];
  const already = steps.includes(stepId);
  const sameLast = progress.last?.lessonId === lessonId && progress.last.step === step;
  if (already && sameLast) return;
  write({ seen: { ...progress.seen, [lessonId]: already ? steps : [...steps, stepId] }, last: { lessonId, step } });
}

export function resetProgress(): void {
  write(EMPTY);
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function useProgress(): Progress {
  return useSyncExternalStore(subscribe, read, () => EMPTY);
}

/** Forgets the in-memory copy, for tests that change storage underneath. */
export function reloadProgress(): void {
  current = null;
  for (const listener of listeners) listener();
}

/** The course, in reading order. */

import type { Lesson, Track } from "../types";
import { asyncWork } from "./async";
import { busyVsSlow } from "./busyVsSlow";
import { caching } from "./caching";
import { copies } from "./copies";
import { envelope } from "./envelope";
import { oneRequest } from "./oneRequest";
import { queues } from "./queues";
import { replicas } from "./replicas";

export const LESSONS: readonly Lesson[] = [oneRequest, busyVsSlow, queues, envelope, copies, caching, replicas, asyncWork];

export function lessonById(id: string): Lesson | undefined {
  return LESSONS.find((lesson) => lesson.id === id);
}

export function lessonsIn(track: Track): readonly Lesson[] {
  return LESSONS.filter((lesson) => lesson.track === track);
}

/** The lesson after this one, across tracks. */
export function nextLesson(id: string): Lesson | undefined {
  const index = LESSONS.findIndex((lesson) => lesson.id === id);
  return index < 0 ? undefined : LESSONS[index + 1];
}

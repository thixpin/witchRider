import type { Course } from '../world/course';

/**
 * e2e builds only (`?test=1&rings=N`): shortens the course to its first N rings so software-rendered
 * browser tests can finish a run. The short course has its own id, so it never shares a best time with
 * the real course. Production builds compile this to a no-op.
 */
export function e2eCourse(course: Course): Course {
  if (!__E2E__) return course;
  const params = new URLSearchParams(location.search);
  const n = params.get('test') === '1' ? Number(params.get('rings')) : NaN;
  if (!Number.isInteger(n) || n < 1 || n >= course.rings.length) return course;
  return { ...course, id: `${course.id}-e2e${n}`, rings: course.rings.slice(0, n) };
}

/**
 * Fixed steps allowed per rendered frame. Software rendering in the e2e browser draws the city at a few
 * frames per second, which would slow the fixed-step simulation to a fraction of real time; e2e builds may
 * catch up further so timed runs finish. The simulation itself is unchanged; production keeps `max`.
 */
export function catchUpSteps(max: number): number {
  return __E2E__ ? Math.max(max, 30) : max;
}

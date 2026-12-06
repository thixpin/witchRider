import { validateGhostPath, type GhostPath } from '../gameplay/ghost';
import type { RaceState } from '../gameplay/race-state';
import { STORAGE_KEYS, type VersionedStorage } from './storage';

export interface BestTime {
  timeMs: number;
  /** ISO 8601 date of the run. */
  achievedAt: string;
  /** Path of this run for the Time Trial ghost (FR-021); absent in entries saved before ghosts existed. */
  ghost?: GhostPath;
}

export type BestTimesData = Record<string, BestTime>;

const isBestTime = (v: unknown): v is BestTime =>
  typeof v === 'object' &&
  v !== null &&
  typeof (v as BestTime).timeMs === 'number' &&
  Number.isFinite((v as BestTime).timeMs) &&
  (v as BestTime).timeMs > 0 &&
  typeof (v as BestTime).achievedAt === 'string' &&
  !Number.isNaN(Date.parse((v as BestTime).achievedAt));

/** Keeps valid entries; each invalid entry is dropped on its own, and a malformed ghost only loses the ghost (contracts/storage.md). */
export function validateBestTimes(raw: unknown): BestTimesData {
  if (typeof raw !== 'object' || raw === null) return {};
  const out: BestTimesData = {};
  for (const [id, v] of Object.entries(raw as Record<string, unknown>)) {
    if (!isBestTime(v)) continue;
    const ghost = validateGhostPath(v.ghost);
    out[id] = ghost ? { timeMs: v.timeMs, achievedAt: v.achievedAt, ghost } : { timeMs: v.timeMs, achievedAt: v.achievedAt };
  }
  return out;
}

/** Personal best per course (FR-006). Only valid, finished Time Trial runs that beat the stored time are written. */
export class BestTimes {
  private readonly data: BestTimesData;

  constructor(private readonly storage: VersionedStorage) {
    this.data = storage.load(STORAGE_KEYS.bestTimes, validateBestTimes, {});
  }

  get(courseId: string): BestTime | null {
    return this.data[courseId] ?? null;
  }

  /** Returns true when the run became the new personal best (and was saved, with its ghost path if given). */
  record(courseId: string, run: RaceState, now: Date, ghost?: GhostPath): boolean {
    // `elapsedMs` already excludes paused time; `finished` means every ring was passed in order.
    if (run.mode !== 'trial' || run.phase !== 'finished' || !run.valid || run.nextRing !== run.ringCount) return false;
    const current = this.data[courseId];
    if (current && current.timeMs <= run.elapsedMs) return false;
    this.data[courseId] = ghost ? { timeMs: run.elapsedMs, achievedAt: now.toISOString(), ghost } : { timeMs: run.elapsedMs, achievedAt: now.toISOString() };
    this.storage.save(STORAGE_KEYS.bestTimes, this.data);
    return true;
  }
}

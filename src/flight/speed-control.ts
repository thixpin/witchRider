import { FLIGHT } from '../config/tuning';

export const SPEED_STEP = 5;

/** Next cruise target after one speed-control press (FR-001): ±5 m/s within the minimum speed and the Fast preset. */
export function stepCruise(current: number, direction: -1 | 1): number {
  return Math.min(FLIGHT.cruiseSpeeds.fast, Math.max(FLIGHT.minSpeed, current + direction * SPEED_STEP));
}

/** Speed-control direction for a key code: Q / − slower, E / = faster, 0 for any other key. */
export function speedKey(code: string): -1 | 0 | 1 {
  if (code === 'KeyQ' || code === 'Minus' || code === 'NumpadSubtract') return -1;
  if (code === 'KeyE' || code === 'Equal' || code === 'NumpadAdd') return 1;
  return 0;
}

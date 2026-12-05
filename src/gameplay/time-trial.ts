import type { Ring } from '../world/course';
import { RaceMode } from './race-mode';

/**
 * Time Trial (FR-006): the race course and rules, plus validity. The MVP's only override is the debug
 * panel; if it is shown at any time before the finish, the run is shown but never saved as a best time.
 */
export class TimeTrial extends RaceMode {
  constructor(rings: readonly Ring[]) {
    super('trial', rings);
  }

  /** Call every step with whether any debug or tuning override is active. */
  noteOverrides(active: boolean): void {
    if (active && this.state.phase !== 'finished') this.state.invalidate();
  }
}

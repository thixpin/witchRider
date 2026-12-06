import type { RespawnPoint, Vec3 } from '../flight/flight-state';
import type { Ring } from '../world/course';
import { detectCrossing } from './ring-crossing';
import { RaceState, type RaceKind } from './race-state';

export interface RaceEvent {
  /** Index of the ring just passed. */
  passed?: number;
  /** Index of the next ring when it was just missed (only on the first miss until it is passed). */
  missed?: number;
  finished?: boolean;
  /** New respawn point after a pass: the ring, facing the next one (FR-014). */
  respawnPoint?: RespawnPoint;
}

/** Checkpoint race and time trial rules (FR-005): countdown, ordered rings, missed-ring feedback, finish. */
export class RaceMode {
  readonly state: RaceState;

  constructor(
    kind: RaceKind,
    readonly rings: readonly Ring[],
  ) {
    this.state = new RaceState(kind, rings.length);
  }

  tick(dtMs: number): void {
    this.state.tick(dtMs);
  }

  get target(): Ring | null {
    return this.state.phase === 'finished' ? null : (this.rings[this.state.nextRing] ?? null);
  }

  /** Call once per simulation step with the motion of that step; `teleported` skips respawn jumps. */
  update(prev: Vec3, pos: Vec3, teleported = false): RaceEvent {
    if (this.state.phase !== 'running' || teleported) return {};
    const c = detectCrossing(prev, pos, this.rings, this.state.nextRing);
    if (!c) return {};
    if (c.kind === 'missed') {
      const first = !this.state.missedRing;
      this.state.ringMissed();
      return first ? { missed: c.ring } : {};
    }
    const ring = this.rings[c.ring]!;
    this.state.ringPassed();
    return {
      passed: c.ring,
      finished: this.state.nextRing >= this.rings.length,
      // Yaw 0 faces -Z; positive yaw turns left (towards -X).
      respawnPoint: { position: { ...ring.center }, yaw: Math.atan2(-ring.normal.x, -ring.normal.z) },
    };
  }

  restart(): void {
    this.state.restart();
  }
}

import { describe, expect, it } from 'vitest';
import { COUNTDOWN_MS } from '../../src/gameplay/race-state';
import { TimeTrial } from '../../src/gameplay/time-trial';
import type { Ring } from '../../src/world/course';

const rings: Ring[] = [{ index: 0, center: { x: 0, y: 50, z: -100 }, normal: { x: 0, y: 0, z: -1 }, radius: 14 }];

describe('TimeTrial', () => {
  it('stays valid without overrides and is invalidated by one before the finish', () => {
    const t = new TimeTrial(rings);
    expect(t.state.mode).toBe('trial');
    t.noteOverrides(false);
    expect(t.state.valid).toBe(true);
    t.tick(COUNTDOWN_MS);
    t.noteOverrides(true);
    expect(t.state.valid).toBe(false);
    t.restart();
    expect(t.state.valid).toBe(true);
  });

  it('turning the debug panel on after the finish does not change the result', () => {
    const t = new TimeTrial(rings);
    t.tick(COUNTDOWN_MS);
    t.update({ x: 0, y: 50, z: -95 }, { x: 0, y: 50, z: -105 });
    expect(t.state.phase).toBe('finished');
    t.noteOverrides(true);
    expect(t.state.valid).toBe(true);
  });
});

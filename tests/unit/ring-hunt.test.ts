import { describe, expect, it } from 'vitest';
import type { Vec3 } from '../../src/flight/flight-state';
import { COUNTDOWN_MS } from '../../src/gameplay/race-state';
import { HUNT, RingHunt, type HuntRing, type RingSpot } from '../../src/gameplay/ring-hunt';

const GROUND = 10;
const v = (x: number, y: number, z: number): Vec3 => ({ x, y, z });

/** A ring spot on a north-south street (direction (0, 1)) unless dx/dz are given. */
const spot = (x: number, z: number, width = 30, dx = 0, dz = 1): RingSpot => ({ x, z, dx, dz, r: Math.min(10, width / 2 - 3), width });

/** A north-south street: the broom at the origin with yaw 0 faces -Z, so spots at negative z are ahead. */
const street = (from: number, to: number, step = 40, width = 30): RingSpot[] => {
  const out: RingSpot[] = [];
  for (let z = from; z >= to; z -= step) out.push(spot(0, z, width));
  return out;
};

const begin = (h: RingHunt, pos = v(0, 20, 0), yaw = 0): void => {
  h.start(pos, yaw);
  h.tick(COUNTDOWN_MS);
};

/** Fly straight through the ring along its normal. */
const through = (ring: HuntRing, back = false): [Vec3, Vec3] => {
  const s = back ? -1 : 1;
  const c = ring.center;
  const n = ring.normal;
  return [v(c.x - n.x * 2 * s, c.y, c.z - n.z * 2 * s), v(c.x + n.x * 2 * s, c.y, c.z + n.z * 2 * s)];
};

const horizontal = (a: Vec3, b: Vec3): number => Math.hypot(a.x - b.x, a.z - b.z);

describe('RingHunt timer', () => {
  it('counts down, then runs 3:00 and finishes at zero', () => {
    const h = new RingHunt(1, () => street(-40, -2000), GROUND);
    h.start(v(0, 20, 0), 0);
    expect(h.phase).toBe('countdown');
    expect(h.score).toBe(0);
    expect(h.remainingMs).toBe(HUNT.durationMs);
    h.tick(COUNTDOWN_MS - 100);
    expect(h.countdownMs).toBe(100);
    expect(h.remainingMs).toBe(HUNT.durationMs);
    h.tick(400);
    expect(h.phase).toBe('running');
    expect(h.remainingMs).toBe(HUNT.durationMs - 300);
    expect(h.tick(HUNT.durationMs - 400).finished).toBeUndefined();
    const e = h.tick(200);
    expect(e.finished).toBe(true);
    expect(h.phase).toBe('finished');
    expect(h.remainingMs).toBe(0);
    expect(h.tick(1000).finished).toBeUndefined();
  });

  it('excludes paused time', () => {
    const h = new RingHunt(1, () => street(-40, -2000), GROUND);
    begin(h);
    h.tick(1000);
    h.pause();
    expect(h.phase).toBe('paused');
    h.tick(60_000);
    expect(h.remainingMs).toBe(HUNT.durationMs - 1000);
    h.resume();
    expect(h.phase).toBe('running');
    h.tick(500);
    expect(h.remainingMs).toBe(HUNT.durationMs - 1500);
  });
});

describe('RingHunt rings', () => {
  it('spawns active and next ahead within [120, 450] m and within 70° of the heading', () => {
    const spots = [...street(-40, -2000), ...street(2000, 40)];
    const h = new RingHunt(7, () => spots, GROUND);
    begin(h);
    const a = h.active!;
    const n = h.next!;
    expect(a.center.z).toBeLessThan(0);
    const d = horizontal(a.center, v(0, 0, 0));
    expect(d).toBeGreaterThanOrEqual(HUNT.minAhead);
    expect(d).toBeLessThanOrEqual(HUNT.maxAhead);
    expect(n.center.z).toBeLessThan(a.center.z);
    const dn = horizontal(n.center, a.center);
    expect(dn).toBeGreaterThanOrEqual(HUNT.minAhead);
    expect(dn).toBeLessThanOrEqual(HUNT.maxAhead);
    // Normal points away from the broom; ring sits ringBottom above the ground.
    expect(a.normal).toEqual({ x: 0, y: 0, z: -1 });
    expect(a.center.y).toBe(GROUND + HUNT.ringBottom + a.radius);
    expect([a.index, n.index]).toEqual([0, 1]);
  });

  it('respects the heading from yaw (positive yaw turns toward -X)', () => {
    const spots: RingSpot[] = [];
    for (let x = -40; x >= -2000; x -= 40) spots.push(spot(x, 0, 30, 1, 0));
    for (let z = -40; z >= -2000; z -= 40) spots.push(spot(0, z));
    const h = new RingHunt(3, () => spots, GROUND);
    begin(h, v(0, 20, 0), Math.PI / 2);
    expect(h.active!.center.z).toBe(0);
    expect(h.active!.center.x).toBeLessThan(-HUNT.minAhead + 1);
    expect(h.active!.normal.x).toBe(-1);
  });

  it('is deterministic for the same seed and differs for another seed', () => {
    const spots = street(-40, -4000);
    const run = (seed: number): number[] => {
      const h = new RingHunt(seed, () => spots, GROUND);
      begin(h);
      const zs: number[] = [];
      for (let i = 0; i < 8; i++) {
        const r = h.active!;
        zs.push(r.center.z);
        const [p0, p1] = through(r);
        h.update(p0, p1);
      }
      return zs;
    };
    expect(run(42)).toEqual(run(42));
    expect(run(42)).not.toEqual(run(43));
  });

  it('passing the active ring removes it, scores and promotes next', () => {
    const h = new RingHunt(5, () => street(-40, -3000), GROUND);
    begin(h);
    const a = h.active!;
    const n = h.next!;
    const [p0, p1] = through(a);
    const e = h.update(p0, p1);
    expect(e.passed).toBe(a);
    expect(e.spawned).toBe(h.next);
    expect(h.active).toBe(n);
    expect(h.next).not.toBe(n);
    expect(h.next!.index).toBe(2);
    expect(h.score).toBe(HUNT.ringPoints);
    expect(h.ringsPassed).toBe(1);
    expect(h.narrowPassed).toBe(0);
    // The passed ring is gone: flying through its spot again does nothing.
    expect(h.update(p0, p1)).toEqual({});
  });

  it('a narrow ring scores 250', () => {
    const h = new RingHunt(5, () => street(-40, -3000, 40, HUNT.narrowWidth), GROUND);
    begin(h);
    const a = h.active!;
    expect(a.narrow).toBe(true);
    expect(a.points).toBe(HUNT.narrowPoints);
    h.update(...through(a));
    expect(h.score).toBe(HUNT.narrowPoints);
    expect(h.narrowPassed).toBe(1);
  });

  it('a reverse-direction pass also counts', () => {
    const h = new RingHunt(5, () => street(-40, -3000), GROUND);
    begin(h);
    const a = h.active!;
    expect(h.update(...through(a, true)).passed).toBe(a);
    expect(h.score).toBe(HUNT.ringPoints);
  });

  it('a pass outside the radius scores nothing', () => {
    const h = new RingHunt(5, () => street(-40, -3000), GROUND);
    begin(h);
    const a = h.active!;
    const [p0, p1] = through(a);
    const off = a.radius + 0.5;
    expect(h.update(v(p0.x + off, p0.y, p0.z), v(p1.x + off, p1.y, p1.z))).toEqual({});
    expect(h.score).toBe(0);
    expect(h.active).toBe(a);
  });

  it('ignores passes when not running', () => {
    const h = new RingHunt(5, () => street(-40, -3000), GROUND);
    h.start(v(0, 20, 0), 0);
    const a = h.active!;
    expect(h.update(...through(a))).toEqual({});
    h.tick(COUNTDOWN_MS);
    h.pause();
    expect(h.update(...through(a))).toEqual({});
    expect(h.score).toBe(0);
  });

  it('falls back to the nearest spot in front, then to the nearest spot', () => {
    const far = new RingHunt(1, () => [spot(0, -1000), spot(0, -800), spot(0, 50)], GROUND);
    begin(far);
    expect(far.active!.center.z).toBe(-800);

    const behind = new RingHunt(1, () => [spot(0, 300), spot(0, 90)], GROUND);
    begin(behind);
    expect(behind.active!.center.z).toBe(90);
    // Normal still points away from the broom.
    expect(behind.active!.normal.z).toBe(1);
  });

  it('re-reads the spots at each spawn (only ready chunks)', () => {
    let spots = street(-40, -400);
    const h = new RingHunt(9, () => spots, GROUND);
    begin(h);
    spots = street(-2000, -4000);
    h.update(...through(h.active!));
    expect(h.next!.center.z).toBeLessThanOrEqual(-2000);
  });

  it('excludes spots within 30 m of the active ring', () => {
    const h = new RingHunt(2, () => [spot(0, -200), spot(0, -220), spot(0, -400)], GROUND);
    begin(h);
    const a = h.active!.center.z;
    expect(Math.abs(h.next!.center.z - a)).toBeGreaterThan(30);
  });

  it('replaces the active ring when the broom is far behind and moving away', () => {
    const spots = [...street(-40, -3000), ...street(3000, 40)];
    const h = new RingHunt(4, () => spots, GROUND);
    begin(h);
    const a = h.active!;
    // Turn around and fly away beyond replaceBehind.
    const far = a.center.z + HUNT.replaceBehind + 50;
    expect(h.update(v(0, 20, far - 10), v(0, 20, far - 20)).replaced).toBeUndefined(); // moving toward it
    const e = h.update(v(0, 20, far), v(0, 20, far + 10));
    expect(e.replaced).toBe(true);
    expect(h.active).not.toBe(a);
    expect(e.spawned).toBe(h.active);
    // The new ring is ahead of the broom along its travel (+Z).
    expect(h.active!.center.z).toBeGreaterThan(far + 10);
    expect(h.score).toBe(0);
  });

  it('addGem adds 500 only while running', () => {
    const h = new RingHunt(1, () => street(-40, -2000), GROUND);
    h.start(v(0, 20, 0), 0);
    h.addGem();
    expect(h.score).toBe(0);
    h.tick(COUNTDOWN_MS);
    h.addGem();
    expect(h.score).toBe(HUNT.gemPoints);
    expect(h.gems).toBe(1);
  });

  it('spawns a ring once spots arrive when none were loaded at the start (cold cache)', () => {
    let spots: RingSpot[] = [];
    const h = new RingHunt(5, () => spots, GROUND);
    begin(h);
    expect(h.active).toBeNull();
    expect(h.update(v(0, 20, 0), v(0, 20, -1))).toEqual({});
    spots = street(-40, -3000);
    const e = h.update(v(0, 20, -1), v(0, 20, -2));
    expect(h.active).not.toBeNull();
    expect(h.next).not.toBeNull();
    expect(e.spawned).toBe(h.active);
  });
});

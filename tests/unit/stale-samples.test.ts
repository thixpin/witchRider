import { describe, expect, it } from 'vitest';
import { TrackingStatusMachine, freshSample } from '../../src/tracking/tracking-status';

describe('stale samples', () => {
  it('a sample up to 300 ms old is used; older is dropped', () => {
    expect(freshSample({ reliable: true, timestamp: 1000 }, 1300)).not.toBeNull();
    expect(freshSample({ reliable: true, timestamp: 1000 }, 1300.1)).toBeNull();
    expect(freshSample(null, 1000)).toBeNull();
  });

  it('a reliable but old sample does not bring stale tracking back', () => {
    const m = new TrackingStatusMachine();
    m.start();
    m.confirm(0);
    m.update(400, null);
    expect(m.status).toBe('stale');
    m.update(500, { reliable: true, timestamp: 150 });
    expect(m.status).toBe('stale');
    m.update(520, { reliable: true, timestamp: 510 });
    expect(m.status).toBe('tracking');
  });

  it('old reliable samples do not count towards resumable', () => {
    const m = new TrackingStatusMachine();
    m.start();
    m.confirm(0);
    m.update(1600, null);
    expect(m.status).toBe('lost');
    for (let t = 1600; t < 3000; t += 16) m.update(t, { reliable: true, timestamp: t - 400 });
    expect(m.status).toBe('lost');
  });
});

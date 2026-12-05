import { describe, expect, it } from 'vitest';
import { KeyboardProvider } from '../../src/input/keyboard-provider';

const started = async () => {
  const k = new KeyboardProvider(null);
  await k.start();
  k.sample(0);
  return k;
};

describe('KeyboardProvider', () => {
  it('reports keyboard source, full confidence and tracking status', async () => {
    const s = (await started()).sample(10);
    expect(s.source).toBe('keyboard');
    expect(s.confidence).toBe(1);
    expect(s.status).toBe('tracking');
    expect(s.throttle).toBe(1);
  });

  it('maps A/D to steer -1/+1 with a 150 ms ramp', async () => {
    const k = await started();
    k.handleKey('KeyD', true);
    expect(k.sample(75).steer).toBeCloseTo(0.5, 5);
    expect(k.sample(150).steer).toBeCloseTo(1, 5);
    expect(k.sample(400).steer).toBe(1);
    k.handleKey('KeyD', false);
    k.handleKey('KeyA', true);
    expect(k.sample(550).steer).toBeCloseTo(0, 5);
    expect(k.sample(700).steer).toBeCloseTo(-1, 5);
  });

  it('maps W/S to pitch +1/-1', async () => {
    const k = await started();
    k.handleKey('KeyW', true);
    expect(k.sample(200).pitch).toBe(1);
    k.handleKey('KeyW', false);
    k.handleKey('KeyS', true);
    expect(k.sample(600).pitch).toBe(-1);
  });

  it('flies with the arrow keys too: left/right steer, up/down pitch (FR-001)', async () => {
    const k = await started();
    k.handleKey('ArrowRight', true);
    k.handleKey('ArrowUp', true);
    let s = k.sample(200);
    expect(s.steer).toBe(1);
    expect(s.pitch).toBe(1);
    k.handleKey('ArrowRight', false);
    k.handleKey('ArrowUp', false);
    k.handleKey('ArrowLeft', true);
    k.handleKey('ArrowDown', true);
    s = k.sample(600);
    expect(s.steer).toBe(-1);
    expect(s.pitch).toBe(-1);
    expect(k.isHandled('ArrowLeft')).toBe(true);
  });

  it('does not double the input when a letter and its arrow are held together', async () => {
    const k = await started();
    k.handleKey('KeyW', true);
    k.handleKey('ArrowUp', true);
    k.handleKey('KeyD', true);
    k.handleKey('ArrowRight', true);
    const s = k.sample(400);
    expect(s.pitch).toBe(1);
    expect(s.steer).toBe(1);
  });

  it('maps Shift to boost and Space to brake', async () => {
    const k = await started();
    k.handleKey('ShiftLeft', true);
    k.handleKey('Space', true);
    const s = k.sample(16);
    expect(s.boost).toBe(true);
    expect(s.brake).toBe(true);
  });

  it('cancels opposite keys and releases everything on stop', async () => {
    const k = await started();
    k.handleKey('KeyA', true);
    k.handleKey('KeyD', true);
    expect(k.sample(300).steer).toBe(0);
    k.stop();
    expect(k.sample(400).status).toBe('inactive');
  });
});

import { describe, expect, it, vi } from 'vitest';
import { AudioEngine } from '../../src/audio/audio-engine';
import { windLevel } from '../../src/audio/wind';
import { FLIGHT } from '../../src/config/tuning';

class FakeParam {
  constructor(public value = 0) {}
  setValueAtTime(v: number) { this.value = v; return this; }
  setTargetAtTime(v: number) { this.value = v; return this; }
  linearRampToValueAtTime(v: number) { this.value = v; return this; }
  exponentialRampToValueAtTime(v: number) { this.value = v; return this; }
  cancelScheduledValues() { return this; }
}

class FakeNode {
  readonly inputs: FakeNode[] = [];
  gain = new FakeParam(1);
  frequency = new FakeParam(440);
  Q = new FakeParam(1);
  type = '';
  buffer: unknown = null;
  loop = false;
  started = 0;
  constructor(readonly kind: string, readonly ctx: FakeContext) {}
  connect(dest: FakeNode) { dest.inputs.push(this); return dest; }
  disconnect() {}
  start() { this.started++; }
  stop() {}
}

class FakeContext {
  currentTime = 0;
  sampleRate = 8000;
  state = 'running';
  readonly nodes: FakeNode[] = [];
  readonly destination = new FakeNode('destination', this);
  private make(kind: string) { const n = new FakeNode(kind, this); this.nodes.push(n); return n; }
  createGain() { return this.make('gain'); }
  createOscillator() { return this.make('oscillator'); }
  createBiquadFilter() { return this.make('filter'); }
  createBufferSource() { return this.make('source'); }
  createBuffer(_ch: number, length: number) { return { getChannelData: () => new Float32Array(length) }; }
  resume = vi.fn(() => Promise.resolve());
  suspend = vi.fn(() => Promise.resolve());
}

const levels = { masterVolume: 0.8, effectsVolume: 0.6, muted: false };

function setup() {
  const contexts: FakeContext[] = [];
  const factory = vi.fn(() => {
    const c = new FakeContext();
    contexts.push(c);
    return c as unknown as AudioContext;
  });
  return { contexts, factory, engine: new AudioEngine(factory, levels) };
}

describe('audio (FR-017)', () => {
  it('creates no AudioContext before a user gesture, and only one after', () => {
    const { factory, engine } = setup();
    engine.setSpeed(40);
    engine.chime();
    engine.collision();
    expect(factory).not.toHaveBeenCalled();
    expect(engine.snapshot().started).toBe(false);
    engine.start();
    engine.start();
    expect(factory).toHaveBeenCalledTimes(1);
    expect(engine.snapshot().started).toBe(true);
  });

  it('wind gets louder with speed', () => {
    expect(windLevel(0)).toBe(0);
    expect(windLevel(FLIGHT.cruiseSpeeds.normal)).toBeGreaterThan(windLevel(FLIGHT.cruiseSpeeds.slow));
    expect(windLevel(FLIGHT.boostSpeed)).toBeGreaterThan(windLevel(FLIGHT.cruiseSpeeds.normal));
    expect(windLevel(1000)).toBeLessThanOrEqual(1);
    const { engine } = setup();
    engine.start();
    engine.setSpeed(FLIGHT.cruiseSpeeds.slow);
    const slow = engine.snapshot().output!.wind;
    engine.setSpeed(FLIGHT.boostSpeed);
    expect(engine.snapshot().output!.wind).toBeGreaterThan(slow);
  });

  it('applies master and effects volume, and mute silences everything', () => {
    const { engine } = setup();
    engine.start();
    expect(engine.snapshot().output).toMatchObject({ master: 0.8, effects: 0.6 });
    engine.setLevels({ masterVolume: 0.5, effectsVolume: 0.3, muted: false });
    expect(engine.snapshot().output).toMatchObject({ master: 0.5, effects: 0.3 });
    engine.setLevels({ masterVolume: 0.5, effectsVolume: 0.3, muted: true });
    expect(engine.snapshot().output?.master).toBe(0);
    expect(engine.snapshot()).toMatchObject({ master: 0.5, effects: 0.3, muted: true });
  });

  it('plays the ring chime and collision sound through the effects bus', () => {
    const { contexts, engine } = setup();
    engine.start();
    const ctx = contexts[0]!;
    const before = ctx.nodes.filter((n) => n.started > 0).length;
    engine.chime();
    engine.collision();
    expect(ctx.nodes.filter((n) => n.started > 0).length).toBeGreaterThan(before + 1);
  });

  it('suspends and resumes the context (pause, hidden page)', () => {
    const { contexts, engine } = setup();
    engine.suspend();
    engine.start();
    engine.suspend();
    expect(contexts[0]!.suspend).toHaveBeenCalled();
    engine.resume();
    expect(contexts[0]!.resume).toHaveBeenCalled();
  });
});

import { describe, expect, it } from 'vitest';
import { InferenceLoop, type FrameSource } from '../../src/tracking/inference-loop';
import type { PoseDetector } from '../../src/tracking/pose-landmarker';
import { NEUTRAL } from '../fixtures/poses';

function setup(costMs: number, framesAvailable = true) {
  let clock = 0, frameTime = 0, detections = 0;
  const detector: PoseDetector = {
    detect: () => {
      detections++;
      clock += costMs;
      return NEUTRAL;
    },
    close: () => undefined,
  };
  const frames: FrameSource = { next: () => (framesAvailable ? { frame: {} as TexImageSource, timeMs: (frameTime += 33) } : null) };
  const results: number[] = [];
  const loop = new InferenceLoop(detector, frames, (r) => results.push(r.timestamp), () => clock);
  return { loop, results, detections: () => detections };
}

describe('InferenceLoop', () => {
  it('stays at 30 Hz when inference is fast', () => {
    const { loop } = setup(5);
    for (let i = 0; i < 20; i++) loop.tick();
    expect(loop.hz).toBe(30);
  });

  it('adapts down to no lower than 15 Hz when inference is slow', () => {
    const s = setup(25);
    for (let i = 0; i < 20; i++) s.loop.tick();
    expect(s.loop.hz).toBe(20);
    const slow = setup(80);
    for (let i = 0; i < 20; i++) slow.loop.tick();
    expect(slow.loop.hz).toBe(15);
  });

  it('skips ticks without a new frame', () => {
    const { loop, detections } = setup(5, false);
    loop.tick();
    expect(detections()).toBe(0);
  });

  it('reports each result with its frame time', () => {
    const { loop, results } = setup(5);
    loop.tick();
    loop.tick();
    expect(results).toEqual([33, 66]);
  });
});

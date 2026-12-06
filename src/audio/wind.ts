import { FLIGHT } from '../config/tuning';

/** Wind loudness 0..1 for a flight speed in m/s: silent at rest, strongest at boost speed. */
export function windLevel(speed: number): number {
  const t = Math.max(0, Math.min(1, (speed - 5) / (FLIGHT.boostSpeed - 5)));
  return t ** 1.4;
}

/** Looping filtered noise whose gain and brightness follow speed. */
export class Wind {
  private readonly gain: GainNode;
  private readonly filter: BiquadFilterNode;

  constructor(ctx: AudioContext, out: AudioNode) {
    const seconds = 2;
    const buffer = ctx.createBuffer(1, ctx.sampleRate * seconds, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    // Smoothed noise sounds more like air than raw white noise.
    let last = 0;
    for (let i = 0; i < data.length; i++) {
      last = last * 0.96 + (Math.random() * 2 - 1) * 0.04;
      data[i] = last * 6;
    }
    const source = ctx.createBufferSource();
    source.buffer = buffer;
    source.loop = true;
    this.filter = ctx.createBiquadFilter();
    this.filter.type = 'bandpass';
    this.filter.Q.value = 0.7;
    this.gain = ctx.createGain();
    this.gain.gain.value = 0;
    source.connect(this.filter);
    this.filter.connect(this.gain);
    this.gain.connect(out);
    source.start();
  }

  setSpeed(speed: number, time: number): void {
    const level = windLevel(speed);
    this.gain.gain.setTargetAtTime(level * 0.4, time, 0.15);
    this.filter.frequency.setTargetAtTime(300 + level * 1600, time, 0.2);
  }

  get level(): number {
    return this.gain.gain.value;
  }
}

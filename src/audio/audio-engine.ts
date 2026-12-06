import { playChime, playCollision, playSparkle } from './sfx';
import { Wind } from './wind';

export interface AudioLevels {
  masterVolume: number;
  effectsVolume: number;
  muted: boolean;
}

export interface AudioSnapshot extends Readonly<{ started: boolean; master: number; effects: number; muted: boolean }> {
  /** Current node gains once started. */
  output?: { master: number; effects: number; wind: number };
}

/**
 * Procedural audio (FR-017): wind on the master bus, ring chime and collision on the effects bus.
 * The AudioContext is created only by `start()`, which the game calls from the first key press or click.
 */
export class AudioEngine {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private effects: GainNode | null = null;
  private wind: Wind | null = null;
  private levels: AudioLevels;

  constructor(
    private readonly factory: (() => AudioContext) | null,
    levels: AudioLevels,
  ) {
    this.levels = { ...levels };
  }

  start(): void {
    if (this.ctx || !this.factory) return;
    try {
      this.ctx = this.factory();
    } catch {
      return;
    }
    this.master = this.ctx.createGain();
    this.master.connect(this.ctx.destination);
    this.effects = this.ctx.createGain();
    this.effects.connect(this.master);
    this.wind = new Wind(this.ctx, this.master);
    this.setLevels(this.levels);
  }

  setLevels(levels: AudioLevels): void {
    this.levels = { ...levels };
    if (!this.ctx || !this.master || !this.effects) return;
    this.master.gain.setTargetAtTime(levels.muted ? 0 : levels.masterVolume, this.ctx.currentTime, 0.02);
    this.effects.gain.setTargetAtTime(levels.effectsVolume, this.ctx.currentTime, 0.02);
  }

  /** Wind follows flight speed (m/s); 0 when not flying. */
  setSpeed(speed: number): void {
    if (this.ctx) this.wind?.setSpeed(speed, this.ctx.currentTime);
  }

  chime(): void {
    if (this.ctx && this.effects) playChime(this.ctx, this.effects);
  }

  sparkle(): void {
    if (this.ctx && this.effects) playSparkle(this.ctx, this.effects);
  }

  collision(): void {
    if (this.ctx && this.effects) playCollision(this.ctx, this.effects);
  }

  suspend(): void {
    if (this.ctx) void this.ctx.suspend().catch(() => undefined);
  }

  resume(): void {
    if (this.ctx) void this.ctx.resume().catch(() => undefined);
  }

  snapshot(): AudioSnapshot {
    const base = { started: this.ctx !== null, master: this.levels.masterVolume, effects: this.levels.effectsVolume, muted: this.levels.muted };
    if (!this.master || !this.effects || !this.wind) return base;
    return { ...base, output: { master: this.master.gain.value, effects: this.effects.gain.value, wind: this.wind.level } };
  }
}

export function browserAudioFactory(): (() => AudioContext) | null {
  return typeof AudioContext === 'undefined' ? null : () => new AudioContext();
}

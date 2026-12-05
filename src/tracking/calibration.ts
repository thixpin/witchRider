import type { CalibrationProfile, PoseMetrics } from './types';

export type { CalibrationProfile } from './types';

/** Seated comfort cap (constitution II): lean ≤ 20°, hand travel ≤ 0.6 torso lengths. */
export const COMFORT = { maxLean: (20 * Math.PI) / 180, maxLift: 0.6 } as const;

export type CalibrationStep = 'neutral' | 'left' | 'right' | 'up' | 'down';
export type CaptureResult =
  | { ok: true }
  | { ok: false; reason: 'need-neutral' | 'wrong-direction' | 'too-small' | 'too-large'; message: string };

const MESSAGES = {
  'need-neutral': 'Sit comfortably and capture your neutral pose first.',
  'wrong-direction': 'That movement went the other way. Try again in the direction shown.',
  'too-small': 'That movement was too small to steer reliably. Move a little further.',
  'too-large': 'That movement is larger than needed. Use a smaller, comfortable movement.',
} as const;

const fail = (reason: keyof typeof MESSAGES): CaptureResult => ({ ok: false, reason, message: MESSAGES[reason] });

/**
 * Collects neutral + four direction samples and validates each against the comfort cap (FR-020).
 * The resulting profile lives in memory only and is never stored (constitution I).
 */
export class CalibrationSession {
  private neutral: PoseMetrics | null = null;
  private readonly ranges: Partial<Record<Exclude<CalibrationStep, 'neutral'>, number>> = {};

  constructor(private readonly opts: { deadZone: number; pitchSource?: 'wrist' | 'marker' }) {}

  capture(step: CalibrationStep, m: PoseMetrics): CaptureResult {
    if (step === 'neutral') {
      this.neutral = m;
      return { ok: true };
    }
    const n = this.neutral;
    if (!n) return fail('need-neutral');
    const isLean = step === 'left' || step === 'right';
    const d = step === 'right' ? m.lean - n.lean : step === 'left' ? n.lean - m.lean : step === 'up' ? m.lift - n.lift : n.lift - m.lift;
    const cap = isLean ? COMFORT.maxLean : COMFORT.maxLift;
    if (d < 0) return fail('wrong-direction');
    if (d <= 2 * this.opts.deadZone * cap) return fail('too-small');
    if (d > cap + 1e-9) return fail('too-large');
    this.ranges[step] = d;
    return { ok: true };
  }

  get complete(): boolean {
    return this.neutral !== null && (['left', 'right', 'up', 'down'] as const).every((k) => this.ranges[k] !== undefined);
  }

  profile(now: number): CalibrationProfile | null {
    const n = this.neutral, r = this.ranges;
    if (!n || r.left === undefined || r.right === undefined || r.up === undefined || r.down === undefined) return null;
    return {
      neutralLean: n.lean,
      neutralLift: n.lift,
      leftRange: r.left,
      rightRange: r.right,
      upRange: r.up,
      downRange: r.down,
      torsoLength: n.torsoLength,
      pitchSource: this.opts.pitchSource ?? 'wrist',
      createdAt: now,
    };
  }
}

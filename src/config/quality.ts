export type QualityLevel = 'low' | 'medium' | 'high';

export interface QualityPreset {
  dprCap: number;
  shadows: boolean;
  drawDistance: number;
  vegetationDensity: number;
  fogDensity: number;
  antialias: boolean;
}

export const QUALITY: Record<QualityLevel, QualityPreset> = {
  low: { dprCap: 1.0, shadows: false, drawDistance: 1500, vegetationDensity: 0.35, fogDensity: 0.0011, antialias: false },
  medium: { dprCap: 1.5, shadows: false, drawDistance: 2500, vegetationDensity: 0.7, fogDensity: 0.0007, antialias: true },
  high: { dprCap: 2.0, shadows: true, drawDistance: 3500, vegetationDensity: 1.0, fogDensity: 0.0005, antialias: true },
};

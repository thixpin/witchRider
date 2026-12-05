import type { QualityLevel } from '../config/quality';

export type ControlMode = 'keyboard' | 'camera';
export type CruisePreset = 'slow' | 'normal' | 'fast';
export type ChaseDistance = 'near' | 'normal' | 'far';
/** Corner of the mini camera preview during camera flight (FR-026). */
export type PreviewCorner = 'top-left' | 'top-right' | 'bottom-left' | 'bottom-right' | 'off';

export type MarkerColors = 'off' | 'pink-green' | 'blue-orange' | 'yellow-purple';

export interface Settings {
  quality: QualityLevel;
  /** Saved preference only; never grants camera consent. */
  controlMode: ControlMode;
  cameraDeviceId: string;
  mirrorPreview: boolean;
  cameraPreview: PreviewCorner;
  /** Optional prop marker colour pair (FR-012); only the choice is stored, never anything the camera saw. */
  markerColors: MarkerColors;
  sensitivity: number;
  deadZone: number;
  smoothing: number;
  cruisePreset: CruisePreset;
  chaseDistance: ChaseDistance;
  reducedMotion: boolean;
  showDebug: boolean;
  masterVolume: number;
  effectsVolume: number;
  muted: boolean;
}

export const DEFAULT_SETTINGS: Readonly<Settings> = Object.freeze({
  quality: 'medium',
  controlMode: 'keyboard',
  cameraDeviceId: '',
  mirrorPreview: true,
  cameraPreview: 'bottom-right',
  markerColors: 'off',
  sensitivity: 1,
  deadZone: 0.08,
  smoothing: 0.5,
  cruisePreset: 'normal',
  chaseDistance: 'normal',
  reducedMotion: false,
  showDebug: false,
  masterVolume: 0.8,
  effectsVolume: 0.8,
  muted: false,
});

type Validator = (v: unknown) => boolean;
const oneOf = (...xs: string[]): Validator => (v) => typeof v === 'string' && xs.includes(v);
const num = (min: number, max: number): Validator => (v) => typeof v === 'number' && Number.isFinite(v) && v >= min && v <= max;
const bool: Validator = (v) => typeof v === 'boolean';

const VALIDATORS: Record<keyof Settings, Validator> = {
  quality: oneOf('low', 'medium', 'high'),
  controlMode: oneOf('keyboard', 'camera'),
  cameraDeviceId: (v) => typeof v === 'string' && v.length <= 256,
  mirrorPreview: bool,
  cameraPreview: oneOf('top-left', 'top-right', 'bottom-left', 'bottom-right', 'off'),
  markerColors: oneOf('off', 'pink-green', 'blue-orange', 'yellow-purple'),
  sensitivity: num(0.5, 2),
  deadZone: num(0, 0.3),
  smoothing: num(0, 1),
  cruisePreset: oneOf('slow', 'normal', 'fast'),
  chaseDistance: oneOf('near', 'normal', 'far'),
  reducedMotion: bool,
  showDebug: bool,
  masterVolume: num(0, 1),
  effectsVolume: num(0, 1),
  muted: bool,
};

/** Returns valid settings; each invalid or missing field falls back to its default individually. */
export function validateSettings(raw: unknown): { settings: Settings; invalidFields: (keyof Settings)[] } {
  const src = typeof raw === 'object' && raw !== null ? (raw as Record<string, unknown>) : {};
  const settings: Record<string, unknown> = { ...DEFAULT_SETTINGS };
  const invalidFields: (keyof Settings)[] = [];
  for (const key of Object.keys(VALIDATORS) as (keyof Settings)[]) {
    if (!(key in src)) continue;
    if (VALIDATORS[key](src[key])) settings[key] = src[key];
    else invalidFields.push(key);
  }
  return { settings: settings as unknown as Settings, invalidFields };
}

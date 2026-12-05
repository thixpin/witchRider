import { describe, expect, it } from 'vitest';
import { DEFAULT_SETTINGS, validateSettings } from '../../src/persistence/settings-schema';
import { PREVIEW_CORNERS, nextPreviewCorner, previewCornerLabel, shouldShowPip } from '../../src/ui/camera-pip';

describe('cameraPreview setting', () => {
  it('defaults to bottom-right', () => {
    expect(DEFAULT_SETTINGS.cameraPreview).toBe('bottom-right');
    expect(validateSettings({}).settings.cameraPreview).toBe('bottom-right');
  });

  it('accepts every corner and off', () => {
    for (const c of ['top-left', 'top-right', 'bottom-left', 'bottom-right', 'off'] as const) {
      expect(validateSettings({ cameraPreview: c }).settings.cameraPreview).toBe(c);
    }
  });

  it('resets an invalid value to the default without touching other fields', () => {
    const r = validateSettings({ cameraPreview: 'middle', mirrorPreview: false });
    expect(r.settings.cameraPreview).toBe('bottom-right');
    expect(r.settings.mirrorPreview).toBe(false);
    expect(r.invalidFields).toEqual(['cameraPreview']);
  });
});

describe('corner selection', () => {
  it('cycles through all five options and wraps', () => {
    let c = PREVIEW_CORNERS[0]!;
    const seen = [c];
    for (let i = 0; i < 5; i++) seen.push((c = nextPreviewCorner(c)));
    expect(new Set(seen.slice(0, 5)).size).toBe(5);
    expect(seen[5]).toBe(seen[0]);
    expect(nextPreviewCorner('bottom-right')).toBe('bottom-left');
  });

  it('has readable labels', () => {
    expect(previewCornerLabel('bottom-right')).toBe('Bottom right');
    expect(previewCornerLabel('off')).toBe('Off');
  });
});

describe('shouldShowPip', () => {
  const on = { flying: true, cameraControl: true, streamActive: true, corner: 'bottom-right' as const };
  it('shows only during camera flight with a live stream and a corner chosen', () => {
    expect(shouldShowPip(on)).toBe(true);
    expect(shouldShowPip({ ...on, flying: false })).toBe(false);
    expect(shouldShowPip({ ...on, cameraControl: false })).toBe(false);
    expect(shouldShowPip({ ...on, streamActive: false })).toBe(false);
    expect(shouldShowPip({ ...on, corner: 'off' })).toBe(false);
  });
});

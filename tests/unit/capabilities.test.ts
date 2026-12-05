import { describe, expect, it } from 'vitest';
import { detectCapabilities } from '../../src/app/capabilities';

const ok = { isSecureContext: true, hasGetUserMedia: true, webgl2: true };

describe('detectCapabilities', () => {
  it('allows camera control in a secure context with getUserMedia', () => {
    expect(detectCapabilities(ok).camera).toEqual({ available: true });
  });

  it('disables the camera in an insecure context with a reason', () => {
    const c = detectCapabilities({ ...ok, isSecureContext: false }).camera;
    expect(c.available).toBe(false);
    expect(c.available ? null : c.error.code).toBe('insecure-context');
    expect(c.available ? '' : c.reason).toMatch(/HTTPS|localhost/);
  });

  it('disables the camera when getUserMedia is missing', () => {
    const c = detectCapabilities({ ...ok, hasGetUserMedia: false }).camera;
    expect(c.available ? null : c.error.code).toBe('unsupported-browser');
    expect(c.available ? '' : c.reason).toMatch(/camera/i);
  });

  it('reports missing WebGL2 with a reason', () => {
    const r = detectCapabilities({ ...ok, webgl2: false });
    expect(r.webgl2.available).toBe(false);
    expect(r.webgl2.available ? '' : r.webgl2.reason).toMatch(/WebGL2/);
  });
});

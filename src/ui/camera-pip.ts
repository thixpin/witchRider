import type { PreviewCorner } from '../persistence/settings-schema';
import { el } from './a11y';

/** Cycle order for the corner selector. */
export const PREVIEW_CORNERS: readonly PreviewCorner[] = ['bottom-right', 'bottom-left', 'top-left', 'top-right', 'off'];

const LABELS: Record<PreviewCorner, string> = {
  'bottom-right': 'Bottom right',
  'bottom-left': 'Bottom left',
  'top-left': 'Top left',
  'top-right': 'Top right',
  off: 'Off',
};

export function nextPreviewCorner(c: PreviewCorner): PreviewCorner {
  return PREVIEW_CORNERS[(PREVIEW_CORNERS.indexOf(c) + 1) % PREVIEW_CORNERS.length] ?? 'bottom-right';
}

export function previewCornerLabel(c: PreviewCorner): string {
  return LABELS[c];
}

export function shouldShowPip(s: { flying: boolean; cameraControl: boolean; streamActive: boolean; corner: PreviewCorner }): boolean {
  return s.flying && s.cameraControl && s.streamActive && s.corner !== 'off';
}

/**
 * Mini camera preview during camera flight (FR-026). Plays the camera's in-memory stream in its own
 * <video>; nothing is drawn to a canvas, stored or sent. `update(null, …)` detaches the stream at once.
 */
export class CameraPip {
  readonly element: HTMLElement;
  private readonly video: HTMLVideoElement;

  constructor() {
    this.video = el('video', { muted: true, playsInline: true });
    this.element = el('figure', { className: 'pip', hidden: true }, this.video);
    this.element.setAttribute('aria-label', 'Flight camera preview');
    this.element.dataset.pip = '';
  }

  update(stream: MediaStream | null, corner: PreviewCorner, mirrored: boolean): void {
    if (!stream || corner === 'off') {
      this.hide();
      return;
    }
    this.element.dataset.corner = corner;
    this.element.dataset.mirrored = String(mirrored);
    if (this.video.srcObject !== stream) {
      this.video.srcObject = stream;
      this.video.play().catch(() => undefined);
    }
    this.element.hidden = false;
  }

  hide(): void {
    if (this.element.hidden && this.video.srcObject === null) return;
    this.element.hidden = true;
    this.video.pause();
    this.video.srcObject = null;
  }
}

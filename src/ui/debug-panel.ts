import type { TrackingSnapshot } from '../input/webcam-provider';
import type { DebugView } from './calibration-wizard';
import { el } from './a11y';

const f2 = (n: number): string => n.toFixed(2);

/**
 * Tracking debug panel (FR-011): landmarks, markers, raw and filtered values, confidence, status,
 * inference rate and time, frame time and estimated latency. Shows live values only; nothing is logged.
 */
export function createDebugPanel(extra: () => { status: string; frameMs: number; markers: string }): DebugView {
  const rows = new Map<string, HTMLElement>();
  const element = el('section', { className: 'debug', ariaLabel: 'Tracking debug' });
  for (const label of ['Landmarks', 'Markers', 'Raw', 'Filtered', 'Confidence', 'Status', 'Inference', 'Frame', 'Latency']) {
    const value = el('span');
    rows.set(label, value);
    element.append(el('div', {}, el('span', { className: 'label' }, label), ' ', value));
  }
  const set = (k: string, v: string): void => {
    const node = rows.get(k);
    if (node && node.textContent !== v) node.textContent = v;
  };
  return {
    element,
    update(s: TrackingSnapshot) {
      const x = extra();
      set('Landmarks', s.pose ? `${Object.keys(s.pose).length} tracked${s.reliable ? '' : ' (unreliable)'}` : 'none');
      set('Markers', x.markers);
      set('Raw', `steer ${f2(s.raw.steer)} · pitch ${f2(s.raw.pitch)}`);
      set('Filtered', `steer ${f2(s.filtered.steer)} · pitch ${f2(s.filtered.pitch)}`);
      set('Confidence', f2(s.confidence));
      set('Status', x.status);
      set('Inference', `${s.inferenceHz} Hz · ${s.inferenceMs.toFixed(1)} ms`);
      set('Frame', `${x.frameMs.toFixed(1)} ms`);
      set('Latency', `~${Math.round(s.latencyMs)} ms (estimate)`);
    },
  };
}

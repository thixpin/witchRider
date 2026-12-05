import { TRACKING } from '../config/tuning';
import type { Screen } from '../app/screens';
import type { TrackingSnapshot } from '../input/webcam-provider';
import { CalibrationSession, type CalibrationStep } from '../tracking/calibration';
import { previewX } from '../tracking/pose-mapping';
import type { CalibrationProfile, Landmark, PoseLandmarks } from '../tracking/types';
import { el } from './a11y';

const STEPS: [CalibrationStep, string, string][] = [
  ['neutral', 'Capture neutral pose', 'Sit comfortably, hold the broom level and keep your shoulders and hips inside the frame.'],
  ['left', 'Capture lean left', 'Lean gently to your left, as far as is comfortable.'],
  ['right', 'Capture lean right', 'Lean gently to your right, as far as is comfortable.'],
  ['up', 'Capture hands up', 'Raise your hands a little, as if pulling the broom up.'],
  ['down', 'Capture hands down', 'Lower your hands a little, as if pushing the broom down.'],
];

type Direction = 'right' | 'left' | 'climb' | 'dive';
const DIRECTIONS: [Direction, string][] = [
  ['right', 'Right'],
  ['left', 'Left'],
  ['climb', 'Climb'],
  ['dive', 'Dive'],
];
const CHECK_THRESHOLD = 0.5;

export type WizardPhase = 'loading' | 'ready' | 'paused';

export interface DebugView {
  readonly element: HTMLElement;
  update(s: TrackingSnapshot): void;
}

export interface CalibrationWizard extends Screen {
  setPhase(phase: WizardPhase): void;
  /** Starts a fresh calibration. */
  reset(): void;
  setVideo(video: HTMLVideoElement): void;
}

export interface WizardHandlers {
  snapshot: () => TrackingSnapshot;
  setProfile: (p: CalibrationProfile | null) => void;
  done: () => void;
  keyboard: () => void;
  menu: () => void;
  resumeCamera: () => void;
  deadZone: () => number;
  mirror: () => boolean;
  setMirror: (on: boolean) => void;
  debugVisible: () => boolean;
  setDebugVisible: (on: boolean) => void;
}

/** Framing guide, five captures with rejection guidance, mirror toggle and direction checks (FR-002, US2). */
export function createCalibrationWizard(h: WizardHandlers, debug: DebugView): CalibrationWizard {
  let session = new CalibrationSession({ deadZone: h.deadZone() });
  let stepIndex = 0;
  let phase: WizardPhase = 'loading';
  const checked: Record<'mirrored' | 'unmirrored', Set<Direction>> = { mirrored: new Set(), unmirrored: new Set() };
  let raf = 0;

  const status = el('p', { role: 'status' });
  const video = el('video');
  const overlay = el('canvas', { width: 320, height: 240 });
  overlay.setAttribute('aria-hidden', 'true');
  const preview = el('div', { className: 'preview' }, video, overlay);
  const capture = el('button', { type: 'button' });
  const mirror = el('button', { type: 'button' }, 'Mirror preview');
  const debugToggle = el('button', { type: 'button' });
  const done = el('button', { type: 'button', disabled: true }, 'Done');
  const resume = el('button', { type: 'button', hidden: true }, 'Resume camera');
  const keyboard = el('button', { type: 'button' }, 'Use keyboard instead');
  const menu = el('button', { type: 'button' }, 'Menu');
  const checkItems = new Map<Direction, HTMLLIElement>();
  const checks = el('ul', { className: 'checks', ariaLabel: 'Direction check' });
  for (const [d, label] of DIRECTIONS) {
    const li = el('li', {}, label);
    li.dataset.done = 'false';
    checkItems.set(d, li);
    checks.append(li);
  }
  // Done needs the check in both preview modes (FR-002); the badges show the current mode, so say what is left.
  const progress = el('p', { className: 'check-progress', role: 'status', ariaLabel: 'Direction check progress' });
  // Prop markers (FR-012): shown only when a marker colour pair is chosen in Settings.
  const markerLine = el('p', { ariaLabel: 'Prop markers', hidden: true });
  const checkSection = el('div', { hidden: true }, el('p', {}, 'Check each direction: lean right and left, then raise and lower your hands. Do it with the preview mirrored and unmirrored.'), checks, progress);
  debug.element.hidden = true;

  const mode = (): 'mirrored' | 'unmirrored' => (h.mirror() ? 'mirrored' : 'unmirrored');
  const calibrated = (): boolean => stepIndex >= STEPS.length;

  function render(): void {
    const step = STEPS[stepIndex];
    capture.hidden = !step || phase !== 'ready';
    if (step) capture.textContent = step[1];
    checkSection.hidden = !calibrated() || phase !== 'ready';
    resume.hidden = phase !== 'paused';
    mirror.setAttribute('aria-pressed', String(h.mirror()));
    preview.classList.toggle('mirrored', h.mirror());
    debugToggle.textContent = h.debugVisible() ? 'Hide debug panel' : 'Show debug panel';
    debug.element.hidden = !h.debugVisible();
    for (const [d, li] of checkItems) li.dataset.done = String(checked[mode()].has(d));
    const m = checked.mirrored.size, u = checked.unmirrored.size;
    done.disabled = !(calibrated() && m === 4 && u === 4);
    const counts = `Mirrored ${m}/4 · Unmirrored ${u}/4.`;
    const left = mode() === 'mirrored' ? u : m;
    progress.textContent =
      m === 4 && u === 4 ? `${counts} All directions checked – press Done.` : checked[mode()].size === 4 && left < 4 ? `${counts} Now press Mirror preview and check each direction again.` : counts;
  }

  function frame(): void {
    const s = h.snapshot();
    if (phase === 'ready') {
      capture.disabled = !s.reliable;
      if (calibrated() && s.reliable) {
        const set = checked[mode()];
        if (s.filtered.steer > CHECK_THRESHOLD) set.add('right');
        if (s.filtered.steer < -CHECK_THRESHOLD) set.add('left');
        if (s.filtered.pitch > CHECK_THRESHOLD) set.add('climb');
        if (s.filtered.pitch < -CHECK_THRESHOLD) set.add('dive');
      }
      render();
    }
    const markerText = !s.markers
      ? ''
      : s.markers.a && s.markers.b && s.markers.confidence >= TRACKING.markerConfidence
        ? 'Prop markers: both seen.'
        : `Prop markers: ${s.markers.a || s.markers.b ? 'only one' : 'none'} seen – pitch uses your hands.`;
    if (markerLine.textContent !== markerText) {
      markerLine.textContent = markerText;
      markerLine.hidden = markerText === '';
    }
    drawOverlay(overlay, s.pose, h.mirror(), s.reliable);
    if (h.debugVisible()) debug.update(s);
    raf = requestAnimationFrame(frame);
  }

  capture.addEventListener('click', () => {
    const step = STEPS[stepIndex];
    const m = h.snapshot().metrics;
    if (!step || !m) return;
    const r = session.capture(step[0], m);
    if (!r.ok) {
      status.textContent = r.message;
      return;
    }
    stepIndex++;
    const next = STEPS[stepIndex];
    if (next) {
      status.textContent = next[2];
    } else {
      const profile = session.profile(Date.now());
      h.setProfile(profile);
      status.textContent = `Calibration captured${profile?.pitchSource === 'marker' ? ' – pitch follows the prop markers while both are seen' : ''}. Now check each direction.`;
    }
    render();
  });
  mirror.addEventListener('click', () => {
    h.setMirror(!h.mirror());
    render();
  });
  debugToggle.addEventListener('click', () => {
    h.setDebugVisible(!h.debugVisible());
    render();
  });
  done.addEventListener('click', h.done);
  resume.addEventListener('click', h.resumeCamera);
  keyboard.addEventListener('click', h.keyboard);
  menu.addEventListener('click', h.menu);

  const panel = el(
    'div',
    { className: 'panel wide' },
    el('h2', {}, 'Calibration'),
    status,
    markerLine,
    preview,
    el('div', { className: 'row' }, capture, resume),
    checkSection,
    el('div', { className: 'row' }, mirror, debugToggle),
    debug.element,
    el('div', { className: 'row' }, done, keyboard, menu),
  );

  return {
    id: 'calibration',
    title: 'Calibration',
    element: el('section', { className: 'screen', ariaLabel: 'Calibration' }, panel),
    onShow() {
      render();
      raf = requestAnimationFrame(frame);
    },
    onHide() {
      cancelAnimationFrame(raf);
    },
    setPhase(p) {
      phase = p;
      if (p === 'loading') status.textContent = 'Starting the camera and loading the tracking model…';
      if (p === 'paused') status.textContent = 'The camera was turned off while the page was hidden. Select Resume camera to continue.';
      if (p === 'ready') status.textContent = STEPS[stepIndex]?.[2] ?? 'Check each direction.';
      render();
    },
    reset() {
      session = new CalibrationSession({ deadZone: h.deadZone() });
      stepIndex = 0;
      checked.mirrored.clear();
      checked.unmirrored.clear();
      h.setProfile(null);
      render();
    },
    setVideo(v) {
      v.className = 'preview-video';
      video.replaceWith(v);
      preview.prepend(v);
    },
  };
}

function drawOverlay(canvas: HTMLCanvasElement, pose: PoseLandmarks | null, mirrored: boolean, reliable: boolean): void {
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  const { width: w, height: h } = canvas;
  ctx.clearRect(0, 0, w, h);
  // Framing guide: shoulders and hips should sit inside this box.
  ctx.setLineDash([6, 6]);
  ctx.strokeStyle = reliable ? '#7be0a5' : '#ffd166';
  ctx.lineWidth = 2;
  ctx.strokeRect(w * 0.25, h * 0.15, w * 0.5, h * 0.75);
  ctx.setLineDash([]);
  if (!pose) return;
  ctx.fillStyle = '#c9a7ff';
  for (const p of Object.values(pose) as Landmark[]) {
    ctx.beginPath();
    ctx.arc(previewX(p.x, mirrored) * w, p.y * h, 4, 0, Math.PI * 2);
    ctx.fill();
  }
}

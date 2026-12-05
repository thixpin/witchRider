import type { Screen } from '../app/screens';
import type { Settings } from '../persistence/settings-schema';
import { el } from './a11y';

export interface CameraDevice {
  id: string;
  label: string;
}

export interface SettingsHandlers {
  settings: () => Readonly<Settings>;
  update: (patch: Partial<Settings>) => void;
  /** The player picked camera control: route through the consent gate (FR-002). */
  chooseCamera: () => void;
  chooseKeyboard: () => void;
  /** Camera devices, only after camera consent this session; empty otherwise. */
  devices: () => Promise<CameraDevice[]>;
  /** Why camera mode is not active yet, or ''. */
  cameraNote: () => string;
  back: () => void;
}

export interface SettingsScreen extends Screen {
  refresh(): void;
}

type Choice<K extends keyof Settings> = { key: K; label: string; options: [Settings[K], string][] };

let groupId = 0;

/**
 * Settings (FR-007, FR-020): every preference as a native, labelled control. Radio groups and sliders use
 * arrow keys, checkboxes Space, Tab moves between controls and Esc goes back. Changes apply immediately.
 */
export function createSettingsScreen(h: SettingsHandlers): SettingsScreen {
  const syncers: (() => void)[] = [];

  function radioGroup<K extends keyof Settings>(c: Choice<K>, onPick?: (v: Settings[K]) => void): HTMLFieldSetElement {
    const id = `settings-group-${groupId++}`;
    const legend = el('legend', { id }, c.label);
    const set = el('fieldset', { className: 'choice' }, legend);
    set.setAttribute('role', 'radiogroup');
    set.setAttribute('aria-labelledby', id);
    const inputs = c.options.map(([value, text]) => {
      const input = el('input', { type: 'radio', name: `setting-${String(c.key)}`, value: String(value) });
      input.addEventListener('change', () => {
        if (!input.checked) return;
        if (onPick) onPick(value);
        else h.update({ [c.key]: value });
      });
      set.append(el('label', {}, input, ` ${text}`));
      return { input, value };
    });
    syncers.push(() => {
      for (const { input, value } of inputs) input.checked = h.settings()[c.key] === value;
    });
    return set;
  }

  function checkbox(key: 'mirrorPreview' | 'reducedMotion' | 'showDebug' | 'muted', label: string): HTMLLabelElement {
    const input = el('input', { type: 'checkbox' });
    input.addEventListener('change', () => h.update({ [key]: input.checked }));
    syncers.push(() => (input.checked = h.settings()[key]));
    return el('label', { className: 'check' }, input, ` ${label}`);
  }

  function slider(key: 'sensitivity' | 'deadZone' | 'smoothing' | 'masterVolume' | 'effectsVolume', label: string, min: number, max: number, step: number, show: (v: number) => string): HTMLLabelElement {
    const input = el('input', { type: 'range', min: String(min), max: String(max), step: String(step) });
    const out = el('output');
    input.addEventListener('input', () => {
      h.update({ [key]: Number(input.value) });
      out.textContent = show(Number(input.value));
    });
    syncers.push(() => {
      input.value = String(h.settings()[key]);
      out.textContent = show(h.settings()[key]);
    });
    return el('label', { className: 'slider' }, el('span', {}, label), input, out);
  }

  const pct = (v: number): string => `${Math.round(v * 100)}%`;
  const cameraNote = el('p', { className: 'note', role: 'status' });
  const devices = el('fieldset', { className: 'choice' });
  const devicesLegend = el('legend', { id: 'settings-devices' }, 'Camera device');
  devices.setAttribute('role', 'radiogroup');
  devices.setAttribute('aria-labelledby', 'settings-devices');

  async function renderDevices(): Promise<void> {
    const list = [{ id: '', label: 'Default camera' }, ...(await h.devices())];
    const inputs = list.map((d, i) => {
      const input = el('input', { type: 'radio', name: 'setting-cameraDeviceId', value: d.id, checked: h.settings().cameraDeviceId === d.id });
      input.addEventListener('change', () => input.checked && h.update({ cameraDeviceId: d.id }));
      return el('label', {}, input, ` ${d.label || `Camera ${i}`}`);
    });
    devices.replaceChildren(devicesLegend, ...inputs);
    if (!list.some((d) => d.id === h.settings().cameraDeviceId)) (devices.querySelector('input') as HTMLInputElement).checked = true;
  }

  const back = el('button', { type: 'button' }, 'Back');
  back.addEventListener('click', h.back);

  const graphics = el(
    'section',
    { className: 'settings-col' },
    el('h3', {}, 'Display'),
    radioGroup({ key: 'quality', label: 'Graphics quality', options: [['low', 'Low'], ['medium', 'Medium'], ['high', 'High']] }),
    el('p', { className: 'hint' }, 'Tree density and smoothing of edges change after a reload.'),
    radioGroup({ key: 'chaseDistance', label: 'Chase camera distance', options: [['near', 'Near'], ['normal', 'Normal'], ['far', 'Far']] }),
    radioGroup({ key: 'cruisePreset', label: 'Cruise speed', options: [['slow', 'Slow'], ['normal', 'Normal'], ['fast', 'Fast']] }),
    checkbox('reducedMotion', 'Reduced motion'),
    el('h3', {}, 'Sound'),
    slider('masterVolume', 'Master volume', 0, 1, 0.05, pct),
    slider('effectsVolume', 'Effects volume', 0, 1, 0.05, pct),
    checkbox('muted', 'Mute'),
  );
  const controls = el(
    'section',
    { className: 'settings-col' },
    el('h3', {}, 'Controls'),
    radioGroup({ key: 'controlMode', label: 'Control mode', options: [['keyboard', 'Keyboard'], ['camera', 'Camera']] }, (v) => (v === 'camera' ? h.chooseCamera() : h.chooseKeyboard())),
    cameraNote,
    devices,
    checkbox('mirrorPreview', 'Mirror camera preview'),
    radioGroup({
      key: 'cameraPreview',
      label: 'Camera preview corner',
      options: [['top-left', 'Top left'], ['top-right', 'Top right'], ['bottom-left', 'Bottom left'], ['bottom-right', 'Bottom right'], ['off', 'Off']],
    }),
    radioGroup({
      key: 'markerColors',
      label: 'Prop markers (optional)',
      options: [['off', 'Off'], ['pink-green', 'Pink + green'], ['blue-orange', 'Blue + orange'], ['yellow-purple', 'Yellow + purple']],
    }),
    slider('sensitivity', 'Sensitivity', 0.5, 2, 0.1, (v) => `${v.toFixed(1)}×`),
    slider('deadZone', 'Dead zone', 0, 0.3, 0.01, pct),
    slider('smoothing', 'Smoothing', 0, 1, 0.05, pct),
    checkbox('showDebug', 'Show debug panel'),
  );
  const element = el(
    'section',
    { className: 'screen', ariaLabel: 'Settings' },
    el('div', { className: 'panel wide settings' }, el('h2', {}, 'Settings'), el('div', { className: 'settings-grid' }, graphics, controls), back),
  );

  const screen: SettingsScreen = {
    id: 'settings',
    title: 'Settings',
    element,
    refresh() {
      for (const s of syncers) s();
      cameraNote.textContent = h.cameraNote();
      cameraNote.hidden = cameraNote.textContent === '';
      void renderDevices();
    },
    onShow() {
      screen.refresh();
    },
  };
  return screen;
}

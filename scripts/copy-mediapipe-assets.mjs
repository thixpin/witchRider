// Copies the MediaPipe WASM runtime from node_modules and downloads the pinned pose model
// into public/models/ so the game serves both from its own origin (no runtime remote assets).
import { createHash } from 'node:crypto';
import { copyFile, mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const out = join(root, 'public', 'models');
const wasmDir = join(root, 'node_modules', '@mediapipe', 'tasks-vision', 'wasm');

const MODEL = {
  file: 'pose_landmarker_lite.task',
  url: 'https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_lite/float16/1/pose_landmarker_lite.task',
  sha256: '59929e1d1ee95287735ddd833b19cf4ac46d29bc7afddbbf6753c459690d574a',
};

const sha256 = (buf) => createHash('sha256').update(buf).digest('hex');

async function ensureModel() {
  const target = join(out, MODEL.file);
  try {
    if (sha256(await readFile(target)) === MODEL.sha256) return 'present';
  } catch {
    // Not downloaded yet.
  }
  const res = await fetch(MODEL.url);
  if (!res.ok) throw new Error(`Model download failed: HTTP ${res.status}`);
  const buf = Buffer.from(await res.arrayBuffer());
  const got = sha256(buf);
  if (got !== MODEL.sha256) throw new Error(`Model checksum mismatch: expected ${MODEL.sha256}, got ${got}`);
  await writeFile(target, buf);
  return 'downloaded';
}

await mkdir(out, { recursive: true });
for (const f of ['vision_wasm_internal.js', 'vision_wasm_internal.wasm']) await copyFile(join(wasmDir, f), join(out, f));
console.log(`MediaPipe assets ready in public/models (model ${await ensureModel()}).`);

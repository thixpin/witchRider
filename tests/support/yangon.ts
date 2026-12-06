import { readFileSync } from 'node:fs';
import { parseChunk, parseManifest, type MapChunk, type MapManifest } from '../../src/world/yangon-map';

export const MAP_DIR = 'public/maps/yangon';

/** The committed baked map, read from disk (no network). */
export function loadMap(): { manifest: MapManifest; chunks: MapChunk[]; raw: Map<string, Buffer> } {
  const manifest = parseManifest(readFileSync(`${MAP_DIR}/manifest.json`, 'utf8'));
  const raw = new Map<string, Buffer>();
  const chunks = manifest.chunks.map((e) => {
    const bytes = readFileSync(`${MAP_DIR}/${e.file}`);
    raw.set(e.key, bytes);
    return parseChunk(bytes.toString('utf8'), manifest);
  });
  return { manifest, chunks, raw };
}

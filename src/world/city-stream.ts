import * as THREE from 'three';
import type { CollisionWorld } from '../flight/collision';
import type { Gem } from '../gameplay/gems';
import type { RingSpot } from '../gameplay/ring-hunt';
import type { MapCache } from '../persistence/map-cache';
import { buildChunk } from './city-chunks';
import { MapStreamer, type ChunkGrid } from './map-streamer';
import { TrafficLayer } from './traffic';
import { chunkColliders, nearestStreet, parseChunk, townshipAt, type MapChunk, type MapLandmark, type MapManifest } from './yangon-map';

interface LoadedChunk {
  chunk: MapChunk;
  view: { group: THREE.Group; dispose(): void };
}

/**
 * Streams baked Yangon chunks around the broom (FR-033, contracts/map-streaming.md): loads through the
 * hash-checked cache (FR-034), registers colliders before a chunk counts as ready, and disposes far chunks.
 */
export class CityStream {
  readonly group = new THREE.Group();
  private readonly loaded = new Map<string, LoadedChunk>();
  private readonly streamer: MapStreamer;
  /** Instanced cars and pedestrians of the loaded chunks (FR-045). */
  private readonly traffic: TrafficLayer;

  constructor(
    private readonly manifest: MapManifest,
    private readonly cache: MapCache,
    private readonly collision: CollisionWorld,
    private readonly shadows: boolean,
  ) {
    const grid: ChunkGrid = { chunkSize: manifest.chunkSize, keys: new Set(manifest.chunks.map((c) => c.key)) };
    this.streamer = new MapStreamer(grid, (key) => this.load(key), (key) => this.unload(key));
    this.traffic = new TrafficLayer(manifest.groundY);
    this.group.add(this.traffic.group);
  }

  update(pos: { x: number; z: number }, heading: { x: number; z: number }, timeSeconds = 0): void {
    this.streamer.update(pos, heading);
    this.traffic.update(timeSeconds);
  }

  /** Township and nearest named street for the HUD (FR-046). */
  location(pos: { x: number; z: number }): { township: string | null; street: string | null } {
    const near = [...this.loaded.values()].map((c) => c.chunk);
    return { township: townshipAt(this.manifest, pos.x, pos.z)?.name ?? null, street: nearestStreet(near, pos.x, pos.z, 60) };
  }

  /** Hold rule: the simulation may advance only when every chunk around the broom has its colliders. */
  canAdvance(pos: { x: number; z: number }): boolean {
    return this.streamer.canAdvance(pos);
  }

  get readyCount(): number {
    return this.streamer.ready.size;
  }

  ringSpots(): RingSpot[] {
    return [...this.loaded.values()].flatMap((c) => c.chunk.rings);
  }

  gems(): Gem[] {
    return [...this.loaded.values()].flatMap((c) => c.chunk.gems);
  }

  landmarkNear(pos: { x: number; z: number }, within: number): MapLandmark | null {
    let best: MapLandmark | null = null, bestD = within;
    for (const { chunk } of this.loaded.values()) {
      for (const l of chunk.landmarks) {
        const d = Math.max(0, Math.hypot(l.x - pos.x, l.z - pos.z) - Math.max(l.hx, l.hz));
        if (d <= bestD) {
          best = l;
          bestD = d;
        }
      }
    }
    return best;
  }

  private async load(key: string): Promise<void> {
    const entry = this.manifest.chunks.find((c) => c.key === key);
    if (!entry) throw new Error(`unknown chunk ${key}`);
    const chunk = parseChunk(await this.cache.load(entry), this.manifest);
    this.collision.add(`chunk:${key}`, chunkColliders(chunk, this.manifest.groundY));
    const view = buildChunk(chunk, this.manifest.groundY, { shadows: this.shadows });
    this.group.add(view.group);
    this.traffic.addChunk(chunk);
    this.loaded.set(key, { chunk, view });
  }

  private unload(key: string): void {
    this.collision.remove(`chunk:${key}`);
    this.traffic.removeChunk(key);
    const c = this.loaded.get(key);
    if (!c) return;
    this.group.remove(c.view.group);
    c.view.dispose();
    this.loaded.delete(key);
  }
}

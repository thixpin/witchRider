import * as THREE from 'three';
import { agentPoseInto, chunkAgents, type Agent, type AgentPose } from './traffic-sim';
import type { MapStreet } from './yangon-map';

/** Street surfaces are drawn at groundY + 0.06 (city-chunks.ts); agents stand on them. */
const STREET_LIFT = 0.06;

/** Geometry with its base at y = 0; length along local Z so yaw 0 faces −Z. */
const based = (g: THREE.BufferGeometry, y: number, z = 0): THREE.BufferGeometry => g.translate(0, y, z);

/**
 * Moving vehicles and pedestrians of the loaded chunks (FR-045): scenery only, no colliders.
 * Four instanced meshes in total (car bodies, car cabins, pedestrian bodies, heads), so at most 4 draw calls.
 */
export class TrafficLayer {
  readonly group = new THREE.Group();
  private readonly carBody: THREE.InstancedMesh;
  private readonly carCabin: THREE.InstancedMesh;
  private readonly pedBody: THREE.InstancedMesh;
  private readonly pedHead: THREE.InstancedMesh;
  private readonly chunks = new Map<string, { vehicles: Agent[]; pedestrians: Agent[] }>();
  private vehicles: Agent[] = [];
  private pedestrians: Agent[] = [];
  private readonly pose: AgentPose = { x: 0, z: 0, yaw: 0 };
  private readonly dummy = new THREE.Object3D();
  private readonly colour = new THREE.Color();

  constructor(
    private readonly groundY: number,
    private readonly capacity = { vehicles: 1500, pedestrians: 2500 },
  ) {
    const mesh = (geometry: THREE.BufferGeometry, color: number, count: number, perInstance: boolean): THREE.InstancedMesh => {
      const m = new THREE.InstancedMesh(geometry, new THREE.MeshStandardMaterial({ color: perInstance ? 0xffffff : color, roughness: 0.7 }), count);
      m.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      // Created up front: a lazily created colour buffer would switch shader programs mid-game.
      if (perInstance) m.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(count * 3).fill(1), 3);
      m.count = 0;
      m.frustumCulled = false; // instances span the streamed window and move every frame
      this.group.add(m);
      return m;
    };
    const v = capacity.vehicles, p = capacity.pedestrians;
    this.carBody = mesh(based(new THREE.BoxGeometry(1.8, 0.85, 4.2), 0.575), 0xffffff, v, true);
    this.carCabin = mesh(based(new THREE.BoxGeometry(1.6, 0.5, 2.2), 1.25, 0.2), 0x1c2430, v, false);
    this.pedBody = mesh(based(new THREE.CylinderGeometry(0.2, 0.25, 1.45, 6), 0.725), 0xffffff, p, true);
    this.pedHead = mesh(based(new THREE.SphereGeometry(0.13, 6, 4), 1.57), 0x8d5a3b, p, false);
  }

  addChunk(chunk: { key: string; streets: readonly MapStreet[] }): void {
    if (this.chunks.has(chunk.key)) return;
    this.chunks.set(chunk.key, chunkAgents(chunk));
    this.rebuild();
  }

  removeChunk(key: string): void {
    if (this.chunks.delete(key)) this.rebuild();
  }

  /** Moves every active instance to its pose at `timeSeconds`; allocation-free. */
  update(timeSeconds: number): void {
    this.place(this.vehicles, timeSeconds, this.carBody, this.carCabin);
    this.place(this.pedestrians, timeSeconds, this.pedBody, this.pedHead);
  }

  dispose(): void {
    for (const m of [this.carBody, this.carCabin, this.pedBody, this.pedHead]) {
      this.group.remove(m);
      m.geometry.dispose();
      (m.material as THREE.Material).dispose();
      m.dispose();
    }
    this.chunks.clear();
    this.vehicles = [];
    this.pedestrians = [];
  }

  private place(agents: readonly Agent[], t: number, a: THREE.InstancedMesh, b: THREE.InstancedMesh): void {
    const d = this.dummy;
    for (let i = 0; i < agents.length; i++) {
      agentPoseInto(agents[i] as Agent, t, this.pose);
      d.position.set(this.pose.x, this.groundY + STREET_LIFT, this.pose.z);
      d.rotation.set(0, this.pose.yaw, 0);
      d.updateMatrix();
      a.setMatrixAt(i, d.matrix);
      b.setMatrixAt(i, d.matrix);
    }
    if (agents.length > 0) {
      a.instanceMatrix.needsUpdate = true;
      b.instanceMatrix.needsUpdate = true;
    }
  }

  /** Re-packs the active agents into the instance slots after a chunk is added or removed. */
  private rebuild(): void {
    const all = [...this.chunks.values()];
    this.vehicles = all.flatMap((c) => c.vehicles).slice(0, this.capacity.vehicles);
    this.pedestrians = all.flatMap((c) => c.pedestrians).slice(0, this.capacity.pedestrians);
    for (const [agents, meshes, coloured] of [
      [this.vehicles, [this.carBody, this.carCabin], this.carBody],
      [this.pedestrians, [this.pedBody, this.pedHead], this.pedBody],
    ] as const) {
      agents.forEach((ag, i) => coloured.setColorAt(i, this.colour.setHex(ag.colour)));
      if (coloured.instanceColor) coloured.instanceColor.needsUpdate = true;
      for (const m of meshes) m.count = agents.length;
    }
  }
}

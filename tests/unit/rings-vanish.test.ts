import { describe, expect, it } from 'vitest';
import { RingMeshes } from '../../src/world/rings';

const ring = (index: number): { index: number; center: { x: number; y: number; z: number }; normal: { x: number; y: number; z: number }; radius: number } => ({
  index,
  center: { x: 0, y: 20, z: -100 * index },
  normal: { x: 0, y: 0, z: -1 },
  radius: 8,
});

describe('ring meshes (FR-037)', () => {
  it('hide passed rings at once and keep the next and later rings visible', () => {
    const meshes = new RingMeshes([ring(0), ring(1), ring(2)]);
    expect(meshes.group.children.map((m) => m.visible)).toEqual([true, true, true]);
    meshes.setNext(2);
    expect(meshes.group.children.map((m) => m.visible)).toEqual([false, false, true]);
    meshes.setNext(null);
    expect(meshes.group.children.map((m) => m.visible)).toEqual([false, false, false]);
  });
});

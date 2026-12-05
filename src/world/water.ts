import * as THREE from 'three';

/** Rivers and lakes from the baked map as one flat mesh (points are world x, z). */
export function buildWater(polygons: [number, number][][], groundY: number): { mesh: THREE.Mesh; dispose(): void } {
  // Shapes are drawn in (x, -z); rotating -90° about X maps shape y = -z back to world z and faces +Y.
  const shapes = polygons.filter((p) => p.length >= 3).map((p) => new THREE.Shape(p.map(([x, z]) => new THREE.Vector2(x, -z))));
  const geometry = new THREE.ShapeGeometry(shapes).rotateX(-Math.PI / 2);
  const material = new THREE.MeshStandardMaterial({ color: 0x2f6f73, roughness: 0.25, metalness: 0.1 });
  const mesh = new THREE.Mesh(geometry, material);
  mesh.position.y = groundY + 0.05;
  mesh.receiveShadow = true;
  return {
    mesh,
    dispose: () => {
      geometry.dispose();
      material.dispose();
    },
  };
}

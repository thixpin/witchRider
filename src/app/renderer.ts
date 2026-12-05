import * as THREE from 'three';
import { QUALITY, type QualityLevel } from '../config/quality';

export function supportsWebGL2(): boolean {
  try {
    return !!document.createElement('canvas').getContext('webgl2');
  } catch {
    return false;
  }
}

/** WebGL2 renderer with DPR cap from the quality preset and full disposal. */
export class Renderer {
  readonly three: THREE.WebGLRenderer;
  private quality: QualityLevel;
  private readonly onResize = (): void => this.resize();

  constructor(
    private readonly canvas: HTMLCanvasElement,
    quality: QualityLevel,
  ) {
    this.quality = quality;
    this.three = new THREE.WebGLRenderer({ canvas, antialias: QUALITY[quality].antialias, powerPreference: 'high-performance' });
    this.three.outputColorSpace = THREE.SRGBColorSpace;
    this.applyQuality(quality);
    window.addEventListener('resize', this.onResize);
  }

  applyQuality(quality: QualityLevel): void {
    this.quality = quality;
    const preset = QUALITY[quality];
    this.three.shadowMap.enabled = preset.shadows;
    this.resize();
  }

  get qualityLevel(): QualityLevel {
    return this.quality;
  }

  resize(camera?: THREE.PerspectiveCamera): void {
    const w = this.canvas.clientWidth || window.innerWidth;
    const h = this.canvas.clientHeight || window.innerHeight;
    this.three.setPixelRatio(Math.min(window.devicePixelRatio || 1, QUALITY[this.quality].dprCap));
    this.three.setSize(w, h, false);
    if (camera) {
      camera.aspect = w / Math.max(1, h);
      camera.updateProjectionMatrix();
    }
  }

  render(scene: THREE.Scene, camera: THREE.PerspectiveCamera): void {
    const w = this.canvas.clientWidth, h = this.canvas.clientHeight;
    const aspect = w / Math.max(1, h);
    if (Math.abs(camera.aspect - aspect) > 1e-3) {
      camera.aspect = aspect;
      camera.updateProjectionMatrix();
    }
    this.three.render(scene, camera);
  }

  dispose(): void {
    window.removeEventListener('resize', this.onResize);
    this.three.dispose();
  }
}

/** Disposes geometries, materials and textures under an object. */
export function disposeObject(root: THREE.Object3D): void {
  root.traverse((o) => {
    const mesh = o as THREE.Mesh;
    mesh.geometry?.dispose();
    const mats = Array.isArray(mesh.material) ? mesh.material : mesh.material ? [mesh.material] : [];
    for (const m of mats) {
      for (const v of Object.values(m)) if (v instanceof THREE.Texture) v.dispose();
      m.dispose();
    }
  });
}

import * as THREE from 'three';

export interface LodLevel {
  geometry: THREE.BufferGeometry;
  material: THREE.Material | THREE.Material[];
  /** Used up to this many metres from the camera. */
  until: number;
  castShadow?: boolean;
}

/** What the fields need to know about the camera to choose their detail. */
export interface Viewpoint {
  x: number;
  y: number;
  z: number;
  /** Direction the camera looks in. */
  dx: number;
  dy: number;
  dz: number;
  /** Cosine of the widest angle from that direction that can still be on screen. */
  cosView: number;
  /** 1 for full detail; lower swaps to simpler models sooner. */
  quality: number;
}

/** Things this close are always drawn, so what stands beside the camera still throws a shadow. */
const ALWAYS = 9;

/** Stage of a copy that is not drawn at all. */
export const HIDDEN = 255;

/**
 * Thousands of copies of one thing, each drawn with the version that suits its distance. Copies
 * outside the view are skipped. Plants also come in growth stages: `levels` then lists every
 * distance version of the first stage, followed by those of the next.
 */
export class LodField {
  readonly group = new THREE.Group();
  readonly count: number;
  private readonly meshes: (THREE.InstancedMesh | null)[];
  private readonly matrices: Float32Array;
  private readonly colors: Float32Array | null;
  private readonly stageOf: Uint8Array;
  private readonly perStage: number;

  constructor(
    private readonly levels: LodLevel[],
    matrices: THREE.Matrix4[],
    colors?: THREE.Color[],
    stages = 1,
  ) {
    this.count = matrices.length;
    this.stageOf = new Uint8Array(this.count);
    this.perStage = levels.length / stages;
    this.matrices = new Float32Array(this.count * 16);
    matrices.forEach((m, i) => m.toArray(this.matrices, i * 16));
    this.colors = colors ? new Float32Array(this.count * 3) : null;
    colors?.forEach((c, i) => c.toArray(this.colors!, i * 3));

    // Growth stages take turns, so each gets its memory when it is first drawn.
    this.meshes = levels.map((level) => (stages === 1 ? this.makeMesh(level) : null));
  }

  private makeMesh(level: LodLevel): THREE.InstancedMesh {
    const mesh = new THREE.InstancedMesh(level.geometry, level.material, Math.max(1, this.count));
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    if (this.colors) {
      const size = Math.max(1, this.count) * 3;
      mesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(size), 3);
      mesh.instanceColor.setUsage(THREE.DynamicDrawUsage);
    }
    mesh.count = 0;
    mesh.castShadow = level.castShadow ?? true;
    mesh.receiveShadow = true;
    // Copies are already picked by view below.
    mesh.frustumCulled = false;
    mesh.matrixAutoUpdate = false;
    this.group.add(mesh);
    return mesh;
  }

  setMatrix(index: number, matrix: THREE.Matrix4): void {
    matrix.toArray(this.matrices, index * 16);
  }

  /** Shows a copy in one growth stage, at `scale` times the size in `base`. */
  setStage(index: number, stage: number, base: Float32Array, scale: number): void {
    this.stageOf[index] = stage;
    if (stage === HIDDEN) return;
    const o = index * 16;
    for (let k = 0; k < 12; k++) this.matrices[o + k] = base[o + k] * scale;
  }

  /** The matrices as they are now, to scale from later. */
  snapshot(): Float32Array {
    return this.matrices.slice();
  }

  /** Takes the copies out of the scene. The models themselves are shared, so they stay. */
  dispose(): void {
    this.group.removeFromParent();
    for (const mesh of this.meshes) mesh?.dispose();
  }

  update(view: Viewpoint): void {
    const { matrices, colors, meshes, levels, stageOf, perStage } = this;
    const { x, y, z, dx, dy, dz, cosView, quality } = view;
    const limits = levels.map((l) => (l.until * quality) ** 2);
    const counts = new Array<number>(levels.length).fill(0);

    for (let i = 0; i < this.count; i++) {
      if (stageOf[i] === HIDDEN) continue;
      const o = i * 16;
      const first = stageOf[i] * perStage;
      const px = matrices[o + 12] - x;
      const py = matrices[o + 13] - y;
      const pz = matrices[o + 14] - z;
      const d2 = px * px + py * py + pz * pz;
      if (d2 > limits[first + perStage - 1]) continue;
      if (d2 > ALWAYS * ALWAYS && px * dx + py * dy + pz * dz < cosView * Math.sqrt(d2)) continue;
      let level = first;
      while (d2 > limits[level]) level++;
      const mesh = (meshes[level] ??= this.makeMesh(levels[level]));
      const n = counts[level]++;
      const target = mesh.instanceMatrix.array as Float32Array;
      for (let k = 0; k < 16; k++) target[n * 16 + k] = matrices[o + k];
      if (colors) {
        const c = mesh.instanceColor!.array as Float32Array;
        c[n * 3] = colors[i * 3];
        c[n * 3 + 1] = colors[i * 3 + 1];
        c[n * 3 + 2] = colors[i * 3 + 2];
      }
    }

    meshes.forEach((mesh, l) => {
      if (!mesh) return;
      const n = counts[l];
      mesh.count = n;
      mesh.visible = n > 0;
      if (!n) return;
      // Only the part in use goes to the graphics card.
      mesh.instanceMatrix.clearUpdateRanges();
      mesh.instanceMatrix.addUpdateRange(0, n * 16);
      mesh.instanceMatrix.needsUpdate = true;
      if (mesh.instanceColor) {
        mesh.instanceColor.clearUpdateRanges();
        mesh.instanceColor.addUpdateRange(0, n * 3);
        mesh.instanceColor.needsUpdate = true;
      }
    });
  }
}

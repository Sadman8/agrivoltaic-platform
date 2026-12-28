import * as THREE from 'three';
import type { GroundPoint, SiteLayout } from '../../types/platform';
import type { SceneAssets } from '../assets';
import { LodField, type Viewpoint } from '../LodField';
import type { MaterialSet } from '../materials';

const FENCE_BAY = 3;
/** Half the width of the gate that closes the track, posts included. */
const GATE_HALF = 3.05;

/** What stands in the yard: model, metres east and south of the yard's middle, and turn. */
const PROPS: [model: string, east: number, south: number, turnDeg: number][] = [
  ['cabin', -9, -4.5, 0],
  ['transformer', -0.6, -5, 0],
  ['tank', 8, -4, 0],
  ['tractor', -9.5, 5.5, 62],
  ['crates', -2.5, 1.6, -12],
];

interface Fencing {
  /** Straight lengths of fence. */
  runs: [GroundPoint, GroundPoint][];
  /** Where the track goes through, west to east. */
  gates: number[];
}

/** Follows the outline of the field and leaves a gate wherever the track crosses it. */
export function fenceAround(outline: GroundPoint[]): Fencing {
  const runs: Fencing['runs'] = [];
  const gates: number[] = [];
  // First cut the outline where it enters or leaves the strip that the gates need.
  const points: GroundPoint[] = [];
  outline.forEach((a, i) => {
    const b = outline[(i + 1) % outline.length];
    points.push(a);
    const cuts = [-GATE_HALF, GATE_HALF]
      .filter((z) => (a.z - z) * (b.z - z) < 0)
      .map((z) => (z - a.z) / (b.z - a.z))
      .sort((p, q) => p - q);
    for (const t of cuts) points.push({ x: a.x + (b.x - a.x) * t, z: a.z + (b.z - a.z) * t });
  });
  const clear = (p: GroundPoint) => Math.abs(p.z) >= GATE_HALF - 0.001;
  const start = points.findIndex(clear);
  let last = points[start];
  let inGap = false;
  for (let i = 1; i <= points.length; i++) {
    const p = points[(start + i) % points.length];
    const middle = (points[(start + i - 1) % points.length].z + p.z) / 2;
    if (Math.abs(middle) < GATE_HALF) inGap = true;
    if (!clear(p)) continue;
    if (!inGap) runs.push([last, p]);
    else if (last.z * p.z > 0) {
      // It only came near the track and turned back.
      runs.push([last, p]);
    } else {
      const x = (last.x + p.x) / 2;
      gates.push(x);
      runs.push([last, { x, z: last.z }], [{ x, z: p.z }, p]);
    }
    last = p;
    inGap = false;
  }
  return { runs: runs.filter(([a, b]) => Math.hypot(a.x - b.x, a.z - b.z) > 0.3), gates };
}

/** Farm buildings and machines, plus the fence and gates around the field. */
export class YardBuilder {
  readonly group = new THREE.Group();
  private readonly fence: LodField;

  constructor(layout: SiteLayout, assets: SceneAssets, materials: MaterialSet) {
    const { yard, outline } = layout.site;
    const { runs, gates } = fenceAround(outline);
    const place = (name: string, x: number, y: number, z: number, turn: number) => {
      const model = assets.models.get(name)!;
      const mesh = new THREE.Mesh(model.geometry, materials.for(model));
      mesh.position.set(x, y, z);
      mesh.rotation.y = turn;
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      this.group.add(mesh);
    };
    const cx = (yard.minX + yard.maxX) / 2;
    const cz = (yard.minZ + yard.maxZ) / 2;
    for (const [name, east, south, turn] of PROPS) {
      place(name, cx + east, 0.05, cz + south, (turn * Math.PI) / 180);
    }
    for (const x of gates) place('gate', x, 0.02, 0, Math.PI / 2);

    const bays: THREE.Matrix4[] = [];
    const q = new THREE.Quaternion();
    const up = new THREE.Vector3(0, 1, 0);
    for (const [{ x: x0, z: z0 }, { x: x1, z: z1 }] of runs) {
      const length = Math.hypot(x1 - x0, z1 - z0);
      const n = Math.max(1, Math.round(length / FENCE_BAY));
      q.setFromAxisAngle(up, Math.atan2(-(z1 - z0), x1 - x0));
      const scale = new THREE.Vector3(length / n / FENCE_BAY, 1, 1);
      for (let i = 0; i < n; i++) {
        const t = i / n;
        const at = new THREE.Vector3(x0 + (x1 - x0) * t, 0, z0 + (z1 - z0) * t);
        bays.push(new THREE.Matrix4().compose(at, q, scale));
      }
    }
    const model = assets.models.get('fence')!;
    this.fence = new LodField(
      [{ geometry: model.geometry, material: materials.for(model), until: Infinity }],
      bays,
    );
    this.group.add(this.fence.group);
  }

  update(view: Viewpoint): void {
    this.fence.update(view);
  }
}

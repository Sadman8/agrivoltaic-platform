import * as THREE from 'three';
import type { SiteLayout } from '../../types/platform';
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

/** Farm buildings and machines, plus the fence and gates around the field. */
export class YardBuilder {
  readonly group = new THREE.Group();
  private readonly fence: LodField;

  constructor(layout: SiteLayout, assets: SceneAssets, materials: MaterialSet) {
    const { yard, boundary: b } = layout.site;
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
    for (const x of [b.minX, b.maxX]) place('gate', x, 0.02, 0, Math.PI / 2);

    // Around the field clockwise from the north-west corner, leaving room for the two gates.
    const runs: [number, number, number, number][] = [
      [b.minX, b.minZ, b.maxX, b.minZ],
      [b.maxX, b.minZ, b.maxX, -GATE_HALF],
      [b.maxX, GATE_HALF, b.maxX, b.maxZ],
      [b.maxX, b.maxZ, b.minX, b.maxZ],
      [b.minX, b.maxZ, b.minX, GATE_HALF],
      [b.minX, -GATE_HALF, b.minX, b.minZ],
    ];
    const bays: THREE.Matrix4[] = [];
    const q = new THREE.Quaternion();
    const up = new THREE.Vector3(0, 1, 0);
    for (const [x0, z0, x1, z1] of runs) {
      const length = Math.hypot(x1 - x0, z1 - z0);
      const n = Math.round(length / FENCE_BAY);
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

import * as THREE from 'three';
import { BAY_LENGTH } from '../../data/fieldBuilder';
import { COLORS } from '../../maps/layerSync';
import type { SiteLayout } from '../../types/platform';
import type { SceneAssets } from '../assets';
import { LodField, type Viewpoint } from '../LodField';
import type { MaterialSet } from '../materials';

const POSTS_PER_ROW = 5;
const AXIS = new THREE.Vector3(0, 0, 1);
const ONE = new THREE.Vector3(1, 1, 1);

/** Where the posts stand along a row, in metres from its middle. Always half-way along a bay. */
export function postOffsets(rowLength: number): number[] {
  const bays = Math.round(rowLength / BAY_LENGTH);
  return Array.from({ length: POSTS_PER_ROW }, (_, i) => {
    const bay = Math.round((i / (POSTS_PER_ROW - 1)) * (bays - 1));
    return (bay + 0.5 - bays / 2) * BAY_LENGTH;
  });
}

/**
 * Raised single-axis trackers. A row is made of bays: two framed modules with their clamps, rail,
 * junction boxes, cables and a piece of the turning tube. Bays turn together with the sun.
 */
export class SolarArrayBuilder {
  readonly group = new THREE.Group();
  /** Invisible flat boxes, one per bay, that tell which row is under the pointer. */
  readonly pickTarget: THREE.InstancedMesh;
  private readonly bays: LodField;
  private readonly ends: LodField;
  private readonly fixed: LodField[] = [];
  private readonly marker = new THREE.Group();
  private readonly baysPerRow: number;
  private angle = Number.NaN;
  private selectedId: string | null = null;

  constructor(
    private readonly layout: SiteLayout,
    assets: SceneAssets,
    materials: MaterialSet,
  ) {
    const { rows, tracker } = layout;
    this.baysPerRow = Math.round(tracker.length / BAY_LENGTH);
    const model = (name: string) => {
      const m = assets.models.get(name)!;
      return { geometry: m.geometry, material: materials.for(m) };
    };
    const blank = (n: number) => Array.from({ length: n }, () => new THREE.Matrix4());

    this.bays = new LodField(
      [
        { ...model('bay_0'), until: 17 },
        { ...model('bay_1'), until: 60 },
        { ...model('bay_2'), until: Infinity },
      ],
      blank(rows.length * this.baysPerRow),
    );
    this.ends = new LodField([{ ...model('tubeEnd'), until: 60 }], blank(rows.length * 2));

    const heads: THREE.Matrix4[] = [];
    const shafts: THREE.Matrix4[] = [];
    const feet: THREE.Matrix4[] = [];
    const drives: THREE.Matrix4[] = [];
    const offsets = postOffsets(tracker.length);
    // The shaft model is one metre tall; its top sits just under the bearing.
    const shaftHeight = tracker.hubHeight - 0.16;
    for (const { center } of rows) {
      for (const [i, along] of offsets.entries()) {
        const z = center.z + along;
        heads.push(new THREE.Matrix4().makeTranslation(center.x, tracker.hubHeight, z));
        feet.push(new THREE.Matrix4().makeTranslation(center.x, 0, z));
        shafts.push(
          new THREE.Matrix4().makeScale(1, shaftHeight, 1).setPosition(center.x, 0, z),
        );
        if (i === (POSTS_PER_ROW - 1) / 2) {
          drives.push(new THREE.Matrix4().makeTranslation(center.x, tracker.hubHeight, z + 0.24));
        }
      }
    }
    const pair = (name: string, near: number, matrices: THREE.Matrix4[]) =>
      new LodField(
        [
          { ...model(`${name}_0`), until: near },
          { ...model(`${name}_1`), until: Infinity },
        ],
        matrices,
      );
    this.fixed.push(
      pair('postHead', 24, heads),
      pair('postShaft', 40, shafts),
      pair('postFoot', 24, feet),
      new LodField([{ ...model('drive'), until: 55 }], drives),
    );

    this.pickTarget = new THREE.InstancedMesh(
      new THREE.BoxGeometry(tracker.width, 0.12, BAY_LENGTH),
      new THREE.MeshBasicMaterial({ visible: false }),
      this.bays.count,
    );

    this.buildMarker();
    this.group.add(this.bays.group, this.ends.group, ...this.fixed.map((f) => f.group));
    this.group.add(this.pickTarget, this.marker);
    this.setTilt(0);
  }

  /** Turns every row to the given angle (radians, positive faces east). */
  setTilt(angle: number): void {
    if (Math.abs(angle - this.angle) < 0.0005) return;
    this.angle = angle;
    const { rows, tracker } = this.layout;
    const q = new THREE.Quaternion().setFromAxisAngle(AXIS, -angle);
    const m = new THREE.Matrix4();
    const pos = new THREE.Vector3();
    rows.forEach(({ center }, r) => {
      pos.set(center.x, tracker.hubHeight, 0);
      for (let i = 0; i < this.baysPerRow; i++) {
        pos.z = center.z + (i + 0.5 - this.baysPerRow / 2) * BAY_LENGTH;
        m.compose(pos, q, ONE);
        this.bays.setMatrix(r * this.baysPerRow + i, m);
        this.pickTarget.setMatrixAt(r * this.baysPerRow + i, m);
      }
      for (const [i, side] of [-1, 1].entries()) {
        pos.z = center.z + (side * this.baysPerRow * BAY_LENGTH) / 2;
        this.ends.setMatrix(r * 2 + i, m.compose(pos, q, ONE));
      }
    });
    this.pickTarget.computeBoundingSphere();
    this.placeMarker();
  }

  update(view: Viewpoint): void {
    this.bays.update(view);
    this.ends.update(view);
    for (const field of this.fixed) field.update(view);
  }

  rowIdForInstance(instanceId: number): string {
    return this.layout.rows[Math.floor(instanceId / this.baysPerRow)].id;
  }

  setSelected(id: string | null): void {
    this.selectedId = id;
    this.placeMarker();
  }

  /** Amber frame around the selected row; the panels inside it stay fully visible. */
  private buildMarker(): void {
    const { width, length } = this.layout.tracker;
    const amber = new THREE.MeshBasicMaterial({ color: COLORS.select, toneMapped: false });
    const bar = (w: number, l: number, x: number, z: number) => {
      const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, 0.16, l), amber);
      mesh.position.set(x, 0.15, z);
      this.marker.add(mesh);
    };
    const t = 0.16;
    for (const s of [-1, 1]) {
      bar(t, length + t * 2, s * (width / 2 + t / 2), 0);
      bar(width, t, 0, s * (length / 2 + t / 2));
    }
    this.marker.visible = false;
  }

  private placeMarker(): void {
    const row = this.layout.rows.find((r) => r.id === this.selectedId);
    this.marker.visible = !!row;
    if (!row) return;
    this.marker.position.set(row.center.x, this.layout.tracker.hubHeight, row.center.z);
    this.marker.quaternion.setFromAxisAngle(AXIS, -this.angle);
  }
}

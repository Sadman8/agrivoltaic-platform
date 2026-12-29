import * as THREE from 'three';
import { panelAt, panelOffset } from '../../data/panelHealth';
import { BAY_LENGTH, MODEL_WIDTH, postOffsets } from '../../data/panels';
import { COLORS } from '../../maps/layerSync';
import type { PanelRow, SiteLayout } from '../../types/platform';
import type { SceneAssets } from '../assets';
import { LodField, type Viewpoint } from '../LodField';
import type { MaterialSet } from '../materials';

const AXIS = new THREE.Vector3(0, 0, 1);
const OFF = new THREE.Color('#ff5a4a');
const WET = new THREE.Color('#4fb4ff');
const MOST_BARS = 400;

/**
 * Raised single-axis trackers. A row is made of bays: two framed modules with their clamps, rail,
 * junction boxes, cables and a piece of the turning tube. Every row has its own height, length and
 * angle.
 */
export class SolarArrayBuilder {
  readonly group = new THREE.Group();
  /** Invisible flat boxes, one per bay, that tell which row is under the pointer. */
  pickTarget!: THREE.InstancedMesh;
  private readonly boxGeometry: THREE.BoxGeometry;
  private readonly boxMaterial = new THREE.MeshBasicMaterial({ visible: false });
  private rows: PanelRow[] = [];
  /** Place of each row's first bay in the list of all bays. */
  private firstBay: number[] = [];
  private bays!: LodField;
  private ends!: LodField;
  private fixed: LodField[] = [];
  private angles: number[] = [];
  private readonly marker = new THREE.Group();
  private readonly markerSides: THREE.Mesh[] = [];
  private readonly panelMarker = new THREE.Group();
  private selectedId: string | null = null;
  private selectedPanel: number | undefined;
  /** A coloured bar at both ends of a row that is off or being washed. */
  private readonly bars: THREE.InstancedMesh;
  private marks: (THREE.Color | null)[] = [];
  private readonly width: number;
  /** Panels of another size are the same model, stretched across the row. */
  private readonly stretch: THREE.Vector3;
  private readonly seeThrough: boolean;

  constructor(
    layout: SiteLayout,
    private readonly assets: SceneAssets,
    private readonly materials: MaterialSet,
  ) {
    const { width, through } = layout.tracker;
    this.width = width;
    this.stretch = new THREE.Vector3(width / MODEL_WIDTH, 1, 1);
    this.seeThrough = through > 0;
    this.boxGeometry = new THREE.BoxGeometry(MODEL_WIDTH, 0.12, BAY_LENGTH);
    this.buildMarker(width);
    this.bars = new THREE.InstancedMesh(
      new THREE.BoxGeometry(width + 0.1, 0.16, 0.16),
      new THREE.MeshBasicMaterial({ toneMapped: false }),
      MOST_BARS,
    );
    this.bars.count = 0;
    this.bars.frustumCulled = false;
    this.group.add(this.marker, this.bars);
    this.setRows(layout.rows);
  }

  /** Builds the rows, in place of the ones that were there. */
  setRows(rows: PanelRow[]): void {
    for (const field of [this.bays, this.ends, ...this.fixed]) field?.dispose();
    this.pickTarget?.removeFromParent();
    this.pickTarget?.dispose();

    this.rows = rows;
    this.angles = rows.map(() => Number.NaN);
    this.firstBay = [];
    let count = 0;
    for (const { bays } of rows) {
      this.firstBay.push(count);
      count += bays;
    }

    const model = (name: string) => {
      const m = this.assets.models.get(name)!;
      return { geometry: m.geometry, material: this.materials.for(m, { seeThrough: this.seeThrough }) };
    };
    const blank = (n: number) => Array.from({ length: n }, () => new THREE.Matrix4());
    this.bays = new LodField(
      [
        { ...model('bay_0'), until: 17 },
        { ...model('bay_1'), until: 60 },
        { ...model('bay_2'), until: Infinity },
      ],
      blank(count),
    );
    this.ends = new LodField([{ ...model('tubeEnd'), until: 60 }], blank(rows.length * 2));

    const heads: THREE.Matrix4[] = [];
    const shafts: THREE.Matrix4[] = [];
    const feet: THREE.Matrix4[] = [];
    const drives: THREE.Matrix4[] = [];
    for (const { center, height, bays } of rows) {
      const offsets = postOffsets(bays);
      for (const [i, along] of offsets.entries()) {
        const z = center.z + along;
        heads.push(new THREE.Matrix4().makeTranslation(center.x, height, z));
        feet.push(new THREE.Matrix4().makeTranslation(center.x, 0, z));
        // The shaft model is one metre tall; its top sits just under the bearing.
        shafts.push(new THREE.Matrix4().makeScale(1, height - 0.16, 1).setPosition(center.x, 0, z));
        if (i === Math.floor((offsets.length - 1) / 2)) {
          drives.push(new THREE.Matrix4().makeTranslation(center.x, height, z + 0.24));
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
    this.fixed = [
      pair('postHead', 24, heads),
      pair('postShaft', 40, shafts),
      pair('postFoot', 24, feet),
      new LodField([{ ...model('drive'), until: 55 }], drives),
    ];

    this.pickTarget = new THREE.InstancedMesh(this.boxGeometry, this.boxMaterial, Math.max(1, count));
    this.pickTarget.count = count;
    this.group.add(this.bays.group, this.ends.group, ...this.fixed.map((f) => f.group));
    this.group.add(this.pickTarget);
  }

  /** Turns each row to its own angle (radians, positive faces east). */
  setTilt(angles: number[]): void {
    const q = new THREE.Quaternion();
    const m = new THREE.Matrix4();
    const pos = new THREE.Vector3();
    let turned = false;
    this.rows.forEach(({ center, height, bays }, r) => {
      if (Math.abs(angles[r] - this.angles[r]) < 0.0005) return;
      turned = true;
      this.angles[r] = angles[r];
      q.setFromAxisAngle(AXIS, -angles[r]);
      pos.set(center.x, height, 0);
      for (let i = 0; i < bays; i++) {
        pos.z = center.z + (i + 0.5 - bays / 2) * BAY_LENGTH;
        m.compose(pos, q, this.stretch);
        this.bays.setMatrix(this.firstBay[r] + i, m);
        this.pickTarget.setMatrixAt(this.firstBay[r] + i, m);
      }
      for (const [i, side] of [-1, 1].entries()) {
        pos.z = center.z + (side * bays * BAY_LENGTH) / 2;
        this.ends.setMatrix(r * 2 + i, m.compose(pos, q, this.stretch));
      }
    });
    if (turned) this.pickTarget.computeBoundingSphere();
    this.placeMarker();
    this.placeBars();
  }

  /** Marks rows that make no power, by their ids. */
  setMarks(off: string[], wet: string[]): void {
    this.marks = this.rows.map(({ id }) => (wet.includes(id) ? WET : off.includes(id) ? OFF : null));
    this.placeBars();
  }

  showMarks(on: boolean): void {
    this.bars.visible = on;
  }

  private placeBars(): void {
    const m = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const one = new THREE.Vector3(1, 1, 1);
    let n = 0;
    this.rows.forEach(({ center, height, length }, r) => {
      const color = this.marks[r];
      if (!color || Number.isNaN(this.angles[r])) return;
      q.setFromAxisAngle(AXIS, -this.angles[r]);
      for (const side of [-1, 1]) {
        if (n >= MOST_BARS) return;
        this.bars.setMatrixAt(n, m.compose(new THREE.Vector3(center.x, height, center.z + side * (length / 2 + 0.2)), q, one));
        this.bars.setColorAt(n++, color);
      }
    });
    this.bars.count = n;
    this.bars.instanceMatrix.needsUpdate = true;
    if (this.bars.instanceColor) this.bars.instanceColor.needsUpdate = true;
  }

  update(view: Viewpoint): void {
    this.bays.update(view);
    this.ends.update(view);
    for (const field of this.fixed) field.update(view);
  }

  /** The row and the panel at a point on the glass. */
  panelUnder(instanceId: number, point: THREE.Vector3): { id: string; panel: number } {
    let r = this.firstBay.length - 1;
    while (this.firstBay[r] > instanceId) r--;
    const row = this.rows[r];
    const bay = instanceId - this.firstBay[r];
    const middle = panelOffset(row, bay * 2 + 1).dz;
    return { id: row.id, panel: panelAt(row, point.x - row.center.x, middle) };
  }

  setSelected(id: string | null, panel?: number): void {
    this.selectedId = id;
    this.selectedPanel = panel;
    this.placeMarker();
  }

  /** Amber frame around the selected row; the panels inside it stay fully visible. */
  private buildMarker(width: number): void {
    const amber = new THREE.MeshBasicMaterial({ color: COLORS.select, toneMapped: false });
    const t = 0.16;
    // Two long sides, then two ends. The sides are stretched to the length of the row.
    for (const s of [-1, 1]) {
      const mesh = new THREE.Mesh(new THREE.BoxGeometry(t, t, 1), amber);
      mesh.position.set(s * (width / 2 + t / 2), 0.15, 0);
      this.markerSides.push(mesh);
    }
    for (let i = 0; i < 2; i++) {
      const mesh = new THREE.Mesh(new THREE.BoxGeometry(width, t, t), amber);
      mesh.position.set(0, 0.15, 0);
      this.markerSides.push(mesh);
    }
    this.marker.add(...this.markerSides);
    // A thinner white frame around one panel.
    const white = new THREE.MeshBasicMaterial({ color: '#ffffff', toneMapped: false });
    const [w, l, s] = [width / 2, BAY_LENGTH, 0.09];
    for (const side of [-1, 1]) {
      const long = new THREE.Mesh(new THREE.BoxGeometry(w, s, s), white);
      long.position.set(0, 0.17, (side * l) / 2);
      const short = new THREE.Mesh(new THREE.BoxGeometry(s, s, l), white);
      short.position.set((side * w) / 2, 0.17, 0);
      this.panelMarker.add(long, short);
    }
    this.marker.add(this.panelMarker);
    this.marker.visible = false;
  }

  private placeMarker(): void {
    const r = this.rows.findIndex((row) => row.id === this.selectedId);
    this.marker.visible = r >= 0;
    if (r < 0) return;
    const { center, height, length, moduleCount } = this.rows[r];
    const panel = this.selectedPanel && Math.min(this.selectedPanel, moduleCount);
    this.panelMarker.visible = !!panel;
    if (panel) {
      const { dx, dz } = panelOffset(this.rows[r], panel, this.width);
      this.panelMarker.position.set(dx, 0, dz);
    }
    const [west, east, north, south] = this.markerSides;
    west.scale.z = east.scale.z = length + 0.32;
    north.position.z = -length / 2 - 0.08;
    south.position.z = length / 2 + 0.08;
    this.marker.position.set(center.x, height, center.z);
    this.marker.quaternion.setFromAxisAngle(AXIS, -(this.angles[r] || 0));
  }
}

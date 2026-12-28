import * as THREE from 'three';
import { CROPS } from '../../data/crops';
import { seededRandom } from '../../maps/groundPainter';
import { COLORS } from '../../maps/layerSync';
import type { CropKind, CropZone, SiteLayout, ZoneGrowth } from '../../types/platform';
import type { SceneAssets } from '../assets';
import { HIDDEN, LodField, type Viewpoint } from '../LodField';
import type { MaterialSet } from '../materials';
import { postOffsets } from './SolarArrayBuilder';

const BED_SPACING = 1.4;
/** Height of the raised beds above the paths between them. */
const BED_HEIGHT = 0.17;
const PATH_HEIGHT = 0.03;
/** One copy of the soil picture covers this many metres. */
const SOIL_TILE = 1.7;

interface Planting {
  /** Plant lines on each bed, as metres from its middle. */
  lines: number[];
  /** Metres between plants along a line. */
  spacing: number;
  size: number;
  /** Distances at which the plant switches to a simpler version. */
  detail: [number, number, number];
}

const PLANTING: Record<CropKind, Planting> = {
  lettuce: { lines: [-0.3, 0.3], spacing: 0.42, size: 0.92, detail: [5.5, 17, 48] },
  spinach: { lines: [-0.31, 0, 0.31], spacing: 0.34, size: 0.82, detail: [5, 17, 45] },
  strawberry: { lines: [-0.27, 0.27], spacing: 0.4, size: 1, detail: [6, 14, 45] },
  broccoli: { lines: [-0.31, 0.31], spacing: 0.58, size: 0.98, detail: [6, 20, 55] },
  potato: { lines: [0], spacing: 0.42, size: 1.15, detail: [6, 13, 50] },
  bean: { lines: [-0.24, 0.24], spacing: 0.46, size: 1.05, detail: [6, 13, 55] },
};

/**
 * The models of each crop, from sowing to harvest. `width` is how wide a model is beside the
 * full-grown one, and plants change to the next model once they are `until` as wide.
 */
const STAGES = [
  { name: 'seedling', width: 0.27, until: 0.34, near: 0.7 },
  { name: 'young', width: 0.66, until: Infinity, near: 0.85 },
  { name: 'full', width: 1, until: Infinity, near: 1 },
] as const;
/** A bean seedling is much shorter than the canes it will climb. */
const BEAN_WIDTHS = [0.1, 0.52, 1];
const BEAN_SPROUT_UNTIL = 0.2;

/** Across one bed: flat path, sloping shoulder, rounded top. x runs from 0 to 1. */
const PROFILE: [x: number, height: number, shade: number][] = [
  [0, 0, 0.62],
  [0.1, 0.02, 0.7],
  [0.19, 0.62, 0.92],
  [0.29, 0.95, 1.04],
  [0.5, 1, 1],
  [0.71, 0.95, 1.04],
  [0.81, 0.62, 0.92],
  [0.9, 0.02, 0.7],
];

/** Long raised beds, a little uneven, with a damp dark stripe under every drip line. */
function buildBeds(zone: CropZone, beds: number): THREE.BufferGeometry {
  const { minX, maxX, minZ, maxZ } = zone.bounds;
  const pitch = (maxX - minX) / beds;
  const depth = maxZ - minZ;
  const steps = Math.round(depth / 0.9);
  const { lines } = PLANTING[zone.plant];
  const rnd = seededRandom(zone.id.length * 31 + Math.round(minX) + 500);
  const across: [number, number, number][] = [];
  for (let b = 0; b < beds; b++) {
    for (const [x, h, s] of PROFILE) across.push([(b + x) * pitch, h, s]);
  }
  across.push([beds * pitch, 0, 0.62]);

  const cols = across.length;
  const position = new Float32Array(cols * (steps + 1) * 3);
  const uv = new Float32Array(cols * (steps + 1) * 2);
  const color = new Float32Array(cols * (steps + 1) * 3);
  let n = 0;
  for (let j = 0; j <= steps; j++) {
    const z = minZ + (j / steps) * depth;
    // Beds fade into the ground at both ends.
    const end = Math.min(1, Math.min(j, steps - j) / 1.2);
    for (const [ax, h, s] of across) {
      const x = minX + ax;
      const inBed = (ax / pitch) % 1;
      const damp = lines.some((l) => Math.abs((inBed - 0.5) * pitch - l) < 0.16) ? 0.8 : 1;
      const bump = (rnd() - 0.5) * 0.028;
      position.set([x + bump, PATH_HEIGHT + (BED_HEIGHT - PATH_HEIGHT) * h * end + bump * 0.7, z], n * 3);
      uv.set([x / SOIL_TILE, -z / SOIL_TILE], n * 2);
      const v = s * damp * (0.94 + rnd() * 0.12);
      color.set([v, v, v], n * 3);
      n++;
    }
  }
  const index: number[] = [];
  for (let j = 0; j < steps; j++) {
    for (let i = 0; i < cols - 1; i++) {
      const a = j * cols + i;
      index.push(a, a + cols, a + 1, a + 1, a + cols, a + cols + 1);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(position, 3));
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  g.setAttribute('color', new THREE.BufferAttribute(color, 3));
  g.setIndex(index);
  g.computeVertexNormals();
  return g;
}

interface ZoneMeshes {
  zone: CropZone;
  plants: LodField;
  /** Bamboo canes for beans; they stand at full height from planting day. */
  canes: LodField | null;
  /** Every plant at full size. */
  fullSize: Float32Array;
  /** How far each plant runs ahead of its neighbours or behind them, from -1 to 1. */
  vigour: Float32Array;
  tint: THREE.Color;
  shown: string;
  grown: string;
}

/** Raised soil beds, drip watering and real plant models, coloured by crop or by a reading. */
export class CropZoneBuilder {
  readonly group = new THREE.Group();
  /** Invisible flat picking targets, one per zone, with the zone id in `userData`. */
  readonly pickTargets: THREE.Mesh[] = [];
  private readonly zones: ZoneMeshes[] = [];
  private readonly extras: LodField[] = [];
  private readonly plantGroup = new THREE.Group();
  private readonly marker = new THREE.Group();

  constructor(
    private readonly layout: SiteLayout,
    private readonly assets: SceneAssets,
    private readonly materials: MaterialSet,
  ) {
    const soil = materials.ground('soil', 1.1);
    for (const zone of layout.zones) this.addZone(zone, soil);

    const gold = new THREE.MeshBasicMaterial({ color: COLORS.select, toneMapped: false });
    for (let i = 0; i < 4; i++) {
      this.marker.add(new THREE.Mesh(new THREE.BoxGeometry(1, 0.3, 1), gold));
    }
    this.marker.visible = false;
    this.group.add(this.plantGroup, this.marker);
  }

  private addZone(zone: CropZone, soil: THREE.Material): void {
    const { minX, maxX, minZ, maxZ } = zone.bounds;
    const width = maxX - minX;
    const depth = maxZ - minZ;
    const beds = Math.round(width / BED_SPACING);
    const pitch = width / beds;

    const ground = new THREE.Mesh(buildBeds(zone, beds), soil);
    ground.receiveShadow = true;
    this.group.add(ground);

    const target = new THREE.Mesh(
      new THREE.PlaneGeometry(width, depth).rotateX(-Math.PI / 2),
      new THREE.MeshBasicMaterial({ visible: false }),
    );
    target.position.set((minX + maxX) / 2, BED_HEIGHT, (minZ + maxZ) / 2);
    target.userData.zoneId = zone.id;
    this.pickTargets.push(target);
    this.group.add(target);

    this.addPlants(zone, beds, pitch);
    this.addWatering(zone, beds, pitch);
  }

  private addPlants(zone: CropZone, beds: number, pitch: number): void {
    const { minX, minZ, maxZ } = zone.bounds;
    const { lines, spacing, size, detail } = PLANTING[zone.plant];
    const blocked = this.obstacles();
    const rnd = seededRandom(zone.id.charCodeAt(1) * 97);
    const perLine = Math.floor((maxZ - minZ - 1.6) / spacing);
    const matrices: THREE.Matrix4[] = [];
    const colors: THREE.Color[] = [];
    const vigour: number[] = [];
    const turn = new THREE.Quaternion();
    const lean = new THREE.Euler();
    for (let b = 0; b < beds; b++) {
      for (const [l, line] of lines.entries()) {
        for (let i = 0; i < perLine; i++) {
          const x = minX + (b + 0.5) * pitch + line + (rnd() - 0.5) * 0.06;
          // Neighbouring lines are planted in a zigzag.
          const z = minZ + 0.8 + (i + 0.5 + (l % 2) * 0.5) * spacing + (rnd() - 0.5) * 0.08;
          const s = size * (0.78 + rnd() * 0.4);
          lean.set((rnd() - 0.5) * 0.14, rnd() * 6.283, (rnd() - 0.5) * 0.14);
          const tone = 0.84 + rnd() * 0.32;
          const warm = (rnd() - 0.5) * 0.12;
          if (blocked(x, z)) continue;
          matrices.push(
            new THREE.Matrix4().compose(
              new THREE.Vector3(x, BED_HEIGHT - 0.012, z),
              turn.setFromEuler(lean),
              new THREE.Vector3(s, s * (0.9 + rnd() * 0.2), s),
            ),
          );
          colors.push(new THREE.Color(tone * (1 + warm), tone, tone * (1 - warm)));
          vigour.push(rnd() * 2 - 1);
        }
      }
    }
    const tint = new THREE.Color(zone.color);
    const leaf = this.materials.leaf(tint);
    const model = (name: string) => this.assets.models.get(name)!.geometry;
    const plants = new LodField(
      STAGES.flatMap((stage) =>
        [0, 1, 2, 3].map((d) => ({
          geometry: model(`${zone.plant}_${stage.name}_${d}`),
          material: leaf,
          // Small plants can turn into simple shapes sooner.
          until: detail[d] ? detail[d] * stage.near : Infinity,
        })),
      ),
      matrices,
      colors,
      STAGES.length,
    );
    this.plantGroup.add(plants.group);

    let canes: LodField | null = null;
    if (zone.plant === 'bean') {
      canes = new LodField(
        [0, 1, 2].map((d) => ({
          geometry: model(`cane_${d}`),
          material: leaf,
          until: [6, 30, Infinity][d],
        })),
        matrices,
      );
      this.plantGroup.add(canes.group);
    }
    this.zones.push({
      zone,
      plants,
      canes,
      fullSize: plants.snapshot(),
      vigour: Float32Array.from(vigour),
      tint,
      shown: zone.color,
      grown: '',
    });
  }

  /** Brings every plant to its size for the day; returns true if anything changed. */
  setGrowth(growthOf: (zone: CropZone) => ZoneGrowth): boolean {
    let changed = false;
    for (const entry of this.zones) {
      const { standing, age, size } = growthOf(entry.zone);
      const key = `${standing},${age.toFixed(4)},${size.toFixed(4)}`;
      if (entry.grown === key) continue;
      entry.grown = key;
      changed = true;
      if (entry.canes) entry.canes.group.visible = standing;

      const { plants, fullSize, vigour } = entry;
      const bean = entry.zone.plant === 'bean';
      const { bearsFrom } = CROPS[entry.zone.plant];
      const sproutUntil = bean ? BEAN_SPROUT_UNTIL : STAGES[0].until;
      for (let i = 0; i < plants.count; i++) {
        if (!standing) {
          plants.setStage(i, HIDDEN, fullSize, 0);
          continue;
        }
        // Early on, some plants are clearly ahead of others; later they even out.
        const wide = Math.min(1, size * (1 + vigour[i] * 0.16 * (1.3 - size)));
        let stage = wide < sproutUntil ? 0 : 1;
        if (stage && age + vigour[i] * 0.05 >= bearsFrom) stage = 2;
        const width = bean ? BEAN_WIDTHS[stage] : STAGES[stage].width;
        plants.setStage(i, stage, fullSize, wide / width);
      }
    }
    return changed;
  }

  /** Black drip lines along the beds, fed by a header pipe at the road end. */
  private addWatering(zone: CropZone, beds: number, pitch: number): void {
    const { minX, minZ, maxZ } = zone.bounds;
    const drip = this.assets.models.get('drip')!;
    const pipe = this.assets.models.get('header')!;
    const tubes: THREE.Matrix4[] = [];
    const lines = PLANTING[zone.plant].lines.length > 1 ? [-0.16, 0.16] : [0.14];
    for (let b = 0; b < beds; b++) {
      for (const line of lines) {
        const x = minX + (b + 0.5) * pitch + line;
        for (let z = minZ + 1.2; z < maxZ - 0.9; z++) {
          tubes.push(new THREE.Matrix4().makeTranslation(x, BED_HEIGHT + 0.004, z));
        }
      }
    }
    // The header runs along whichever end of the beds is nearer the road in the middle.
    const roadEnd = Math.abs(minZ) < Math.abs(maxZ) ? minZ - 0.12 : maxZ + 0.12;
    const headers: THREE.Matrix4[] = [];
    for (let x = minX + 1; x < zone.bounds.maxX; x += 2) {
      headers.push(new THREE.Matrix4().makeTranslation(x, 0.02, roadEnd));
    }
    const near = (model: typeof drip, until: number, at: THREE.Matrix4[]) =>
      new LodField([{ geometry: model.geometry, material: this.materials.for(model), until }], at);
    for (const field of [near(drip, 24, tubes), near(pipe, 60, headers)]) {
      this.extras.push(field);
      this.plantGroup.add(field.group);
    }
  }

  /** Nothing is planted where a post or a sensor stands. */
  private obstacles(): (x: number, z: number) => boolean {
    const { rows, sensors, tracker } = this.layout;
    const spots = sensors.map((s) => [s.position.x, s.position.z, 0.62]);
    for (const { center } of rows) {
      for (const along of postOffsets(tracker.length)) spots.push([center.x, center.z + along, 0.4]);
    }
    return (x, z) => spots.some(([sx, sz, r]) => (x - sx) ** 2 + (z - sz) ** 2 < r * r);
  }

  update(view: Viewpoint): void {
    if (!this.plantGroup.visible) return;
    for (const { plants, canes } of this.zones) {
      plants.update(view);
      if (canes?.group.visible) canes.update(view);
    }
    for (const field of this.extras) field.update(view);
  }

  /** Recolours each crop; returns true if any colour changed. */
  setColors(colorFor: (zone: CropZone) => string): boolean {
    let changed = false;
    for (const entry of this.zones) {
      const next = colorFor(entry.zone);
      if (entry.shown === next) continue;
      entry.shown = next;
      entry.tint.set(next);
      changed = true;
    }
    return changed;
  }

  /** Plants would cover the daily-light picture on the ground, so they can be hidden alone. */
  setPlantsVisible(visible: boolean): void {
    this.plantGroup.visible = visible;
  }

  setSelected(id: string | null): void {
    const entry = this.zones.find((z) => z.zone.id === id);
    this.marker.visible = !!entry;
    if (!entry) return;
    const { minX, maxX, minZ, maxZ } = entry.zone.bounds;
    const t = 0.3;
    const [north, south, west, east] = this.marker.children;
    const cx = (minX + maxX) / 2;
    const cz = (minZ + maxZ) / 2;
    north.position.set(cx, 0.2, minZ - t);
    south.position.set(cx, 0.2, maxZ + t);
    north.scale.set(maxX - minX + t * 3, 1, t);
    south.scale.copy(north.scale);
    west.position.set(minX - t, 0.2, cz);
    east.position.set(maxX + t, 0.2, cz);
    west.scale.set(t, 1, maxZ - minZ + t * 3);
    east.scale.copy(west.scale);
  }
}

import * as THREE from 'three';
import { FREE_COLORS } from '../../data/freeAreas';
import { slabOf } from '../../data/panels';
import { boundsOf, isInside } from '../../geo/shapes';
import { seededRandom } from '../../maps/groundPainter';
import { COLORS } from '../../maps/layerSync';
import type { FreeArea, GroundPoint, RowSetup, SiteLayout } from '../../types/platform';
import type { SceneAssets } from '../assets';
import { discard } from '../kit';
import { LodField, type Viewpoint } from '../LodField';
import type { MaterialSet } from '../materials';

/** Just above the raised beds. */
const TOP = 0.2;
const GRAVEL_TILE = 2.1;

const flat = (shape: GroundPoint[]): THREE.Shape => new THREE.Shape(shape.map((p) => new THREE.Vector2(p.x, -p.z)));

/** A sheet on the ground in the form of a shape. */
function sheet(shape: GroundPoint[], tile = 1): THREE.BufferGeometry {
  const g = new THREE.ShapeGeometry(flat(shape)).rotateX(-Math.PI / 2);
  const uv = g.getAttribute('uv');
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) / tile, uv.getY(i) / tile);
  g.setAttribute('color', new THREE.BufferAttribute(new Float32Array(uv.count * 3).fill(1), 3));
  return g;
}

/** A shape pulled up from the ground. */
const block = (shape: GroundPoint[], high: number): THREE.BufferGeometry =>
  new THREE.ExtrudeGeometry(flat(shape), { depth: high, bevelEnabled: false }).rotateX(-Math.PI / 2);

/** The same shape, a little bigger or smaller around its middle. */
function wider(shape: GroundPoint[], by: number): GroundPoint[] {
  const b = boundsOf(shape);
  const [x, z] = [(b.minX + b.maxX) / 2, (b.minZ + b.maxZ) / 2];
  return shape.map((p) => {
    const d = Math.hypot(p.x - x, p.z - z) || 1;
    return { x: x + (p.x - x) * (1 + by / d), z: z + (p.z - z) * (1 + by / d) };
  });
}

/** A band along the edge of a shape. */
function band(shape: GroundPoint[], wide: number, closed = true): THREE.BufferGeometry {
  const parts: THREE.Shape[] = [];
  shape.forEach((a, i) => {
    if (!closed && i === shape.length - 1) return;
    const b = shape[(i + 1) % shape.length];
    const d = Math.hypot(b.x - a.x, b.z - a.z);
    if (d < 0.01) return;
    const [ux, uz] = [((b.x - a.x) / d) * (wide / 2), ((b.z - a.z) / d) * (wide / 2)];
    parts.push(flat([
      { x: a.x - ux - uz, z: a.z - uz + ux }, { x: b.x + ux - uz, z: b.z + uz + ux },
      { x: b.x + ux + uz, z: b.z + uz - ux }, { x: a.x - ux + uz, z: a.z - uz - ux },
    ]));
  });
  return new THREE.ShapeGeometry(parts).rotateX(-Math.PI / 2);
}

/** Ponds, paths, trees and houses that a person drew in the field. */
export class FreeBuilder {
  readonly group = new THREE.Group();
  private readonly fields: LodField[] = [];
  private readonly own: THREE.Material[] = [];

  constructor({ site }: SiteLayout, private readonly assets: SceneAssets, private readonly materials: MaterialSet) {
    for (const area of site.free ?? []) this.build(area);
  }

  private add(geometry: THREE.BufferGeometry, material: THREE.Material, y: number, shadow = false): void {
    const mesh = new THREE.Mesh(geometry, material);
    mesh.position.y = y;
    mesh.castShadow = shadow;
    mesh.receiveShadow = true;
    this.own.push(material);
    this.group.add(mesh);
  }

  private build({ id, kind, shape }: FreeArea): void {
    const plain = (color: string, roughness = 0.9) => new THREE.MeshStandardMaterial({ color, roughness });
    switch (kind) {
      case 'open':
        this.add(band(shape, 0.12), plain(FREE_COLORS.open), TOP);
        break;
      case 'path':
        this.add(sheet(shape, GRAVEL_TILE), this.materials.ground('gravel', 1), TOP);
        break;
      case 'pond':
        this.add(sheet(wider(shape, 0.5), GRAVEL_TILE), this.materials.ground('soil', 1), TOP);
        this.add(sheet(shape), new THREE.MeshStandardMaterial({ color: '#2d6b80', roughness: 0.08, metalness: 0.25 }), TOP + 0.02);
        break;
      case 'house':
        this.add(block(shape, 2.7), plain('#d8c7a2'), 0, true);
        this.add(block(wider(shape, 0.55), 0.22), plain('#96493a', 0.75), 2.7, true);
        break;
      case 'tree':
        this.add(band(shape, 0.12), plain('#6b7f45'), TOP);
        this.plant(id, shape);
    }
  }

  private plant(id: string, shape: GroundPoint[]): void {
    const rnd = seededRandom([...id].reduce((s, c) => (s * 31 + c.charCodeAt(0)) % 99991, 7));
    const b = boundsOf(shape);
    const spots: GroundPoint[] = [];
    for (let i = 0; i < 400 && spots.length < 60; i++) {
      const p = { x: b.minX + rnd() * (b.maxX - b.minX), z: b.minZ + rnd() * (b.maxZ - b.minZ) };
      if (isInside(shape, p.x, p.z) && !spots.some((q) => Math.hypot(p.x - q.x, p.z - q.z) < 4)) spots.push(p);
    }
    const up = new THREE.Vector3(0, 1, 0);
    const matrices = spots.map((p) => {
      const s = 0.55 + rnd() * 0.25;
      return new THREE.Matrix4().compose(new THREE.Vector3(p.x, 0, p.z), new THREE.Quaternion().setFromAxisAngle(up, rnd() * 6.283), new THREE.Vector3(s, s, s));
    });
    const crown = this.materials.foliage(new THREE.Color('#5f7a3c'));
    const level = (part: string, d: number, until: number, material?: THREE.Material) => {
      const model = this.assets.models.get(`oak_${part}_${d}`)!;
      return { geometry: model.geometry, material: material ?? this.materials.for(model), until };
    };
    for (const field of [
      new LodField([level('wood', 0, 60), level('wood', 1, 620)], matrices),
      new LodField([level('leaves', 0, 90, crown), level('leaves', 1, Infinity, crown)], matrices, matrices.map(() => new THREE.Color(0.85 + rnd() * 0.25, 1, 0.9))),
    ]) {
      this.fields.push(field);
      this.group.add(field.group);
    }
  }

  update(view: Viewpoint): void {
    for (const field of this.fields) field.update(view);
  }

  dispose(): void {
    // The trees use models that belong to everyone.
    for (const field of this.fields) field.dispose();
    discard(this.group);
    for (const material of this.own) material.dispose();
  }
}

export interface Drawn {
  /** What is being drawn, or the area that is chosen. */
  area: GroundPoint[] | null;
  closed: boolean;
  ghost: { rows: RowSetup[]; wrong: Record<string, string> } | null;
}

const FITS = new THREE.Color('#3fd46c');
const WRONG = new THREE.Color('#ff3b2e');
const MOST = 300;

/** The outline of the chosen area, and the places where its rows would stand. */
export class DesignMarks {
  readonly group = new THREE.Group();
  /** Seen through the panels, because the ground lies below them. */
  private readonly line = new THREE.MeshBasicMaterial({ color: COLORS.select, depthTest: false, transparent: true, toneMapped: false });
  private readonly fill = new THREE.MeshBasicMaterial({ color: COLORS.select, depthTest: false, transparent: true, opacity: 0.13, toneMapped: false });
  private readonly outline = new THREE.Group();
  private readonly ghosts: THREE.InstancedMesh;

  constructor(private readonly width: number) {
    this.ghosts = new THREE.InstancedMesh(
      new THREE.BoxGeometry(1, 0.14, 1),
      new THREE.MeshBasicMaterial({ transparent: true, opacity: 0.62, toneMapped: false }),
      MOST,
    );
    this.ghosts.count = 0;
    this.ghosts.frustumCulled = false;
    this.group.add(this.outline, this.ghosts);
  }

  show({ area, closed, ghost }: Drawn): void {
    discard(this.outline, false);
    if (area && area.length > 1) {
      const edge = new THREE.Mesh(band(area, 0.4, closed), this.line);
      edge.renderOrder = 6;
      edge.position.y = 0.3;
      this.outline.add(edge);
      if (closed && area.length > 2) {
        const inner = new THREE.Mesh(sheet(area), this.fill);
        inner.renderOrder = 5;
        inner.position.y = 0.29;
        this.outline.add(inner);
      }
    }
    const rows = ghost?.rows.slice(0, MOST) ?? [];
    const m = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const up = new THREE.Vector3(0, 1, 0);
    rows.forEach((row, i) => {
      q.setFromAxisAngle(up, -THREE.MathUtils.degToRad(row.turn ?? 0));
      this.ghosts.setMatrixAt(i, m.compose(new THREE.Vector3(row.x, row.height + 0.15, row.z), q, new THREE.Vector3(this.width, 1, slabOf(row).length)));
      this.ghosts.setColorAt(i, ghost!.wrong[row.id] ? WRONG : FITS);
    });
    this.ghosts.count = rows.length;
    this.ghosts.instanceMatrix.needsUpdate = true;
    if (this.ghosts.instanceColor) this.ghosts.instanceColor.needsUpdate = true;
  }
}

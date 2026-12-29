import * as THREE from 'three';
import { FLOOR, LOW_HOUSE } from '../../data/houseHeights';
import { areaOf, isInside } from '../../geo/shapes';
import type { GroundPoint, GroundRect, House, SiteLayout, Surroundings } from '../../types/platform';
import { CITY, cityWall, tinRoof, VILLAGE, villageWall } from '../houseTextures';
import type { MaterialSet } from '../materials';

/** Closer than this, houses get a parapet, a water tank and a stair house on the roof, in metres. */
const DETAIL = 420;
/** Closer than this, roads get a surface of their own on top of the painted ground. */
const ROAD_DETAIL = 520;
const PARAPET = 0.85;

const PLASTER = ['#f0e9d8', '#e4dccb', '#d9e0dc', '#efd9bd', '#e2c9b0', '#cfd8df', '#ecdfa9', '#d8b8a2', '#f3f1ec', '#c9cbb4'];
const TIN_WALL = ['#c3c9cb', '#a9b7bd', '#8fb0b3', '#97b08f', '#b39c84', '#c8b18f', '#a98a72'];
const TIN_ROOF = ['#c6ccce', '#b4bcc0', '#c2c6c4', '#a9583f', '#9c4d3a', '#8a7565', '#5f87a0', '#cfd3d2'];

/** Gathers corners and triangles, and makes one model of them. */
class Shell {
  private readonly position: number[] = [];
  private readonly normal: number[] = [];
  private readonly uv: number[] = [];
  private readonly color: number[] = [];
  private readonly index: number[] = [];

  corner(x: number, y: number, z: number, n: readonly number[], u: number, v: number, c: THREE.Color): number {
    this.position.push(x, y, z);
    this.normal.push(n[0], n[1], n[2]);
    this.uv.push(u, v);
    this.color.push(c.r, c.g, c.b);
    return this.position.length / 3 - 1;
  }

  triangle(a: number, b: number, c: number): void {
    this.index.push(a, b, c);
  }

  /** A four-sided face; the corners go around it and it shows on both sides. */
  face(p: readonly (readonly [number, number, number])[], uv: readonly (readonly [number, number])[], c: THREE.Color): void {
    const [a, b, , d] = p;
    const e = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
    const f = [d[0] - a[0], d[1] - a[1], d[2] - a[2]];
    let n = [e[1] * f[2] - e[2] * f[1], e[2] * f[0] - e[0] * f[2], e[0] * f[1] - e[1] * f[0]];
    const long = Math.hypot(...n) || 1;
    n = n.map((v) => v / long);
    const [i0, i1, i2, i3] = p.map((q, i) => this.corner(q[0], q[1], q[2], n, uv[i][0], uv[i][1], c));
    this.triangle(i0, i1, i2);
    this.triangle(i0, i2, i3);
  }

  /** A flat shape that faces up, with holes. */
  flat(rings: GroundPoint[][], y: number, c: THREE.Color, tile: number): void {
    const dots = rings.map((r) => r.map((p) => new THREE.Vector2(p.x, p.z)));
    const faces = THREE.ShapeUtils.triangulateShape(dots[0], dots.slice(1));
    const ids = dots.flat().map((p) => this.corner(p.x, y, p.y, [0, 1, 0], p.x / tile, -p.y / tile, c));
    const all = dots.flat();
    for (const [i, j, k] of faces) {
      const [p, q, r] = [all[i], all[j], all[k]];
      const up = (q.y - p.y) * (r.x - p.x) - (q.x - p.x) * (r.y - p.y) > 0;
      if (up) this.triangle(ids[i], ids[j], ids[k]);
      else this.triangle(ids[i], ids[k], ids[j]);
    }
  }

  mesh(material: THREE.Material, castShadow = true): THREE.Mesh | null {
    if (!this.index.length) return null;
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.position, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.normal, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.color, 3));
    g.setIndex(this.index);
    const mesh = new THREE.Mesh(g, material);
    mesh.castShadow = castShadow;
    mesh.receiveShadow = true;
    return mesh;
  }
}

/** The outline turned so that its walls face outwards. */
function outwards(outline: GroundPoint[]): GroundPoint[] {
  let turn = 0;
  outline.forEach((p, i) => {
    const q = outline[(i + 1) % outline.length];
    turn += p.x * q.z - q.x * p.z;
  });
  return turn > 0 ? outline : [...outline].reverse();
}

interface Box {
  x: number;
  z: number;
  /** Direction of the long side. */
  dx: number;
  dz: number;
  long: number;
  wide: number;
}

/** The tightest rectangle around a house, turned the way the house stands. */
function boxAround(outline: GroundPoint[]): Box {
  let best: (Box & { area: number }) | null = null;
  outline.forEach((a, i) => {
    const b = outline[(i + 1) % outline.length];
    const length = Math.hypot(b.x - a.x, b.z - a.z);
    if (length < 0.5) return;
    const [dx, dz] = [(b.x - a.x) / length, (b.z - a.z) / length];
    let [u0, u1, v0, v1] = [Infinity, -Infinity, Infinity, -Infinity];
    for (const p of outline) {
      const u = p.x * dx + p.z * dz;
      const v = -p.x * dz + p.z * dx;
      u0 = Math.min(u0, u);
      u1 = Math.max(u1, u);
      v0 = Math.min(v0, v);
      v1 = Math.max(v1, v);
    }
    const area = (u1 - u0) * (v1 - v0);
    if (best && area >= best.area) return;
    const [u, v] = [(u0 + u1) / 2, (v0 + v1) / 2];
    const along = u1 - u0 >= v1 - v0;
    best = {
      area,
      x: u * dx - v * dz,
      z: u * dz + v * dx,
      dx: along ? dx : -dz,
      dz: along ? dz : dx,
      long: Math.max(u1 - u0, v1 - v0),
      wide: Math.min(u1 - u0, v1 - v0),
    };
  });
  return best ?? { x: outline[0].x, z: outline[0].z, dx: 1, dz: 0, long: 1, wide: 1 };
}

const pick = <T>(list: readonly T[], luck: number): T => list[Math.floor(luck * list.length) % list.length];

/** The real houses, roads, ponds and rivers around a field. */
export class SurroundingsBuilder {
  readonly group = new THREE.Group();
  private readonly own: THREE.Material[] = [];
  private readonly textures: THREE.Texture[] = [];
  private readonly windows: THREE.MeshStandardMaterial;

  constructor(layout: SiteLayout, around: Surroundings, materials: MaterialSet) {
    const city = new Shell();
    const village = new Shell();
    const tin = new Shell();
    const plain = new Shell();
    for (const house of around.houses) {
      if (house.height > LOW_HOUSE) this.tallHouse(house, city, plain);
      else this.lowHouse(house, village, tin, plain);
    }

    const { map, lights } = cityWall();
    this.windows = new THREE.MeshStandardMaterial({
      map, vertexColors: true, roughness: 0.82, emissive: '#ffffff', emissiveMap: lights, emissiveIntensity: 0,
    });
    const tinWalls = villageWall();
    const tinTop = tinRoof();
    this.textures.push(map, lights, tinWalls, tinTop);
    this.add(
      city.mesh(this.keep(this.windows)),
      village.mesh(this.keep(new THREE.MeshStandardMaterial({ map: tinWalls, vertexColors: true, roughness: 0.62, metalness: 0.1 }))),
      tin.mesh(this.keep(new THREE.MeshStandardMaterial({
        map: tinTop, vertexColors: true, roughness: 0.42, metalness: 0.35, side: THREE.DoubleSide,
      }))),
      plain.mesh(this.keep(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9, side: THREE.DoubleSide }))),
    );
    this.buildWater(layout, around);
    this.buildRoads(layout, around, materials);
  }

  /** Windows light up when it gets dark; 0 is off and 1 is full. */
  setLamps(on: number): void {
    this.windows.emissiveIntensity = on * 0.95;
  }

  dispose(): void {
    this.group.removeFromParent();
    this.group.traverse((o) => {
      if (o instanceof THREE.Mesh) o.geometry.dispose();
    });
    for (const m of this.own) m.dispose();
    for (const t of this.textures) t.dispose();
  }

  private keep<M extends THREE.Material>(material: M): M {
    this.own.push(material);
    return material;
  }

  private add(...meshes: (THREE.Mesh | null)[]): void {
    for (const mesh of meshes) if (mesh) this.group.add(mesh);
  }

  private walls(shell: Shell, ring: GroundPoint[], height: number, bay: number, look: typeof CITY, floors: number, shift: number, color: THREE.Color): void {
    ring.forEach((a, i) => {
      const b = ring[(i + 1) % ring.length];
      const length = Math.hypot(b.x - a.x, b.z - a.z);
      if (length < 0.05) return;
      const n = [(b.z - a.z) / length, 0, -(b.x - a.x) / length];
      // Whole bays only, so no window is cut in half at a corner.
      const bays = Math.max(1, Math.round(length / bay));
      const u0 = (shift + i * 2) / look.bays;
      const u1 = u0 + bays / look.bays;
      const top = floors / look.floors;
      const i0 = shell.corner(a.x, 0, a.z, n, u0, 0, color);
      const i1 = shell.corner(b.x, 0, b.z, n, u1, 0, color);
      const i2 = shell.corner(b.x, height, b.z, n, u1, top, color);
      const i3 = shell.corner(a.x, height, a.z, n, u0, top, color);
      shell.triangle(i0, i3, i1);
      shell.triangle(i1, i3, i2);
    });
  }

  /** Plastered walls with windows, and a flat roof with what usually stands on it. */
  private tallHouse({ outline, bounds, height, luck }: House, city: Shell, plain: Shell): void {
    const ring = outwards(outline);
    const color = new THREE.Color(pick(PLASTER, luck)).multiplyScalar(0.88 + 0.14 * ((luck * 7) % 1));
    const floors = Math.max(1, Math.round(height / FLOOR));
    this.walls(city, ring, height, 3.3, CITY, floors, Math.floor(luck * 64), color);
    const roof = new THREE.Color('#a9a59b').multiplyScalar(0.85 + 0.25 * ((luck * 13) % 1));
    plain.flat([ring], height, roof, 1);
    const away = Math.hypot((bounds.minX + bounds.maxX) / 2, (bounds.minZ + bounds.maxZ) / 2);
    if (away > DETAIL) return;
    const top = height + PARAPET;
    ring.forEach((a, i) => {
      const b = ring[(i + 1) % ring.length];
      plain.face([[a.x, height, a.z], [a.x, top, a.z], [b.x, top, b.z], [b.x, height, b.z]], [[0, 0], [0, 1], [1, 1], [1, 0]], color);
    });
    const area = areaOf(outline);
    const box = boxAround(outline);
    if (area > 55) this.stairHouse(box, ring, height, plain, color, luck);
    if (area > 26) this.waterTank(box, ring, height, plain, luck);
  }

  private stairHouse(box: Box, ring: GroundPoint[], y: number, plain: Shell, color: THREE.Color, luck: number): void {
    const side = luck > 0.5 ? 1 : -1;
    const [u, v] = [side * Math.max(0, box.long / 2 - 2.2), (luck > 0.25 && luck < 0.75 ? 1 : -1) * Math.max(0, box.wide / 2 - 1.9)];
    const at = { x: box.x + u * box.dx - v * box.dz, z: box.z + u * box.dz + v * box.dx };
    this.block(plain, box, at, 1.55, 1.25, y, 2.5, ring, color);
  }

  /** A block on a roof, if its corners stand on the roof. */
  private block(shell: Shell, box: Box, at: GroundPoint, halfLong: number, halfWide: number, y: number, tall: number, ring: GroundPoint[], color: THREE.Color): void {
    const corners = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([a, b]): GroundPoint => ({
      x: at.x + a * halfLong * box.dx - b * halfWide * box.dz,
      z: at.z + a * halfLong * box.dz + b * halfWide * box.dx,
    }));
    if (!corners.every((p) => isInside(ring, p.x, p.z))) return;
    const around = outwards(corners);
    around.forEach((a, i) => {
      const b = around[(i + 1) % 4];
      shell.face([[a.x, y, a.z], [a.x, y + tall, a.z], [b.x, y + tall, b.z], [b.x, y, b.z]], [[0, 0], [0, 1], [1, 1], [1, 0]], color);
    });
    shell.flat([around], y + tall, color, 1);
  }

  private waterTank(box: Box, ring: GroundPoint[], y: number, plain: Shell, luck: number): void {
    const u = (luck > 0.5 ? -1 : 1) * Math.max(0, box.long / 2 - 1.6);
    const v = (luck * 3) % 1 > 0.5 ? box.wide / 4 : -box.wide / 4;
    const at = { x: box.x + u * box.dx - v * box.dz, z: box.z + u * box.dz + v * box.dx };
    const r = 0.62;
    if (!isInside(ring, at.x - r, at.z) || !isInside(ring, at.x + r, at.z) || !isInside(ring, at.x, at.z + r) || !isInside(ring, at.x, at.z - r)) return;
    this.block(plain, box, at, 0.75, 0.75, y, 0.55, ring, new THREE.Color('#b5b0a5'));
    const black = new THREE.Color((luck * 5) % 1 > 0.75 ? '#3b5d86' : '#26282a');
    const base = y + 0.55;
    const n = 10;
    // Straight sides, a sloping shoulder and a lid.
    const rings: [number, number][] = [[r, base], [r, base + 1.05], [r * 0.45, base + 1.32], [r * 0.3, base + 1.42]];
    for (let i = 0; i < n; i++) {
      const spot = (k: number, [radius, h]: [number, number]): [number, number, number] => {
        const a = (k / n) * Math.PI * 2;
        return [at.x + Math.cos(a) * radius, h, at.z + Math.sin(a) * radius];
      };
      for (let k = 0; k + 1 < rings.length; k++) {
        plain.face([spot(i, rings[k]), spot(i, rings[k + 1]), spot(i + 1, rings[k + 1]), spot(i + 1, rings[k])], [[0, 0], [0, 1], [1, 1], [1, 0]], black);
      }
    }
    plain.flat([Array.from({ length: n }, (_, k) => {
      const a = (k / n) * Math.PI * 2;
      return { x: at.x + Math.cos(a) * r * 0.3, z: at.z + Math.sin(a) * r * 0.3 };
    })], base + 1.42, black, 1);
  }

  /** Tin or mud walls below a sloping tin roof that sticks out on all sides. */
  private lowHouse({ outline, height, luck }: House, village: Shell, tin: Shell, plain: Shell): void {
    const ring = outwards(outline);
    const color = new THREE.Color(pick(TIN_WALL, (luck * 11) % 1));
    const roof = new THREE.Color(pick(TIN_ROOF, luck));
    const box = boxAround(outline);
    const tidy = areaOf(outline) / (box.long * box.wide) > 0.74;
    if (!tidy) {
      // An odd shape gets a flat roof, as houses that grew room by room often have.
      this.walls(village, ring, height, 2.4, VILLAGE, 1, Math.floor(luck * 60), color);
      plain.flat([ring], height + 0.02, new THREE.Color('#a39d90'), 1);
      return;
    }
    const rise = Math.min(1.7, box.wide * 0.24);
    const eave = Math.max(2.1, height - rise * 0.5);
    this.walls(village, ring, eave, 2.4, VILLAGE, 1, Math.floor(luck * 60), color);
    const over = 0.45;
    const [hl, hw] = [box.long / 2, box.wide / 2];
    const at = (u: number, v: number, y: number): [number, number, number] => [
      box.x + u * box.dx - v * box.dz, y, box.z + u * box.dz + v * box.dx,
    ];
    const drop = (over / hw) * rise;
    const slope = Math.hypot(hw + over, rise + drop) / 2;
    const run = (hl + over) / 1;
    for (const s of [-1, 1]) {
      const low = eave - drop;
      const corners = [at(-hl - over, 0, eave + rise), at(hl + over, 0, eave + rise), at(hl + over, s * (hw + over), low), at(-hl - over, s * (hw + over), low)];
      const uv: [number, number][] = [[0, slope], [run, slope], [run, 0], [0, 0]];
      // Both sides have to face up.
      if (s > 0) tin.face([corners[0], corners[3], corners[2], corners[1]], [uv[0], uv[3], uv[2], uv[1]], roof);
      else tin.face(corners, uv, roof);
      // The three-cornered end above the wall.
      const end = [at(s * hl, -hw, eave), at(s * hl, hw, eave), at(s * hl, 0, eave + rise), at(s * hl, 0, eave + rise)];
      tin.face(end, [[0, 0], [hw, 0], [hw / 2, 1], [hw / 2, 1]], color);
    }
  }

  /** Water with small waves, left out where the field and its yard are. */
  private buildWater({ site: { boundary, yard } }: SiteLayout, around: Surroundings): void {
    const shell = new Shell();
    const white = new THREE.Color('#ffffff');
    for (const rings of around.water) shell.flat(rings, 0.03, white, 1);
    const ribbon = (line: GroundPoint[], width: number) => {
      const edges = sides(line, width / 2);
      for (let i = 0; i + 1 < line.length; i++) {
        const [a, b, c, d] = [edges[i][0], edges[i][1], edges[i + 1][1], edges[i + 1][0]];
        shell.flat([[a, b, c, d]], 0.025, white, 1);
      }
    };
    for (const { line, width } of around.streams) ribbon(line, width);
    const material = this.keep(new THREE.MeshStandardMaterial({
      color: '#4c6a5c', roughness: 0.12, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
    }));
    const box = (r: GroundRect) => new THREE.Vector4(r.minX - 6, r.minZ - 6, r.maxX + 6, r.maxZ + 6);
    material.onBeforeCompile = (shader) => {
      shader.uniforms.uKeepOut = { value: [box(boundary), box(yard)] };
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\nvarying vec2 vGround;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nvGround = position.xz;');
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', '#include <common>\nuniform vec4 uKeepOut[ 2 ];\nvarying vec2 vGround;')
        .replace(
          '#include <map_fragment>',
          `#include <map_fragment>
          for ( int i = 0; i < 2; i ++ ) {
            if ( all( greaterThan( vGround, uKeepOut[ i ].xy ) ) && all( lessThan( vGround, uKeepOut[ i ].zw ) ) ) discard;
          }`,
        )
        .replace(
          '#include <normal_fragment_maps>',
          `#include <normal_fragment_maps>
          float calm = 1.0 / ( 1.0 + length( vViewPosition ) * 0.02 );
          vec2 wave = vec2( sin( vGround.x * 2.1 + sin( vGround.y * 1.3 ) * 1.7 ), cos( vGround.y * 2.4 + sin( vGround.x * 0.9 ) * 1.9 ) );
          wave += 0.6 * vec2( cos( vGround.x * 5.3 + vGround.y * 3.1 ), sin( vGround.y * 4.7 - vGround.x * 2.3 ) );
          normal = normalize( normal + ( viewMatrix * vec4( wave.x, 0.0, wave.y, 0.0 ) ).xyz * 0.03 * calm );`,
        );
    };
    const mesh = shell.mesh(material, false);
    this.add(mesh);
  }

  /** Roads near the field, with worn edges. Further away the painted ground is enough. */
  private buildRoads({ site }: SiteLayout, around: Surroundings, materials: MaterialSet): void {
    const position: number[] = [];
    const uv: number[] = [];
    const color: number[] = [];
    const index: number[] = [];
    const inside = (r: GroundRect, p: GroundPoint, pad: number) =>
      p.x > r.minX - pad && p.x < r.maxX + pad && p.z > r.minZ - pad && p.z < r.maxZ + pad;
    const skip = (p: GroundPoint) =>
      Math.hypot(p.x, p.z) > ROAD_DETAIL || inside(site.boundary, p, 1) || inside(site.yard, p, 1);
    const order = [...around.ways].sort((a, b) => a.width - b.width);
    order.forEach(({ line, width, paved, kind }, w) => {
      if (kind === 'rail') return;
      const steps = finer(line, 6);
      const tint = new THREE.Color(paved ? '#6b6a68' : kind === 'path' ? '#c4b08a' : '#c2ab86');
      const across = [-1, -0.82, 0, 0.82, 1];
      const edges = across.map((t) => sides(steps, (Math.abs(t) * width) / 2).map((e) => e[t < 0 ? 0 : 1]));
      // Wider roads lie a little higher, so crossings do not flicker.
      const y = 0.035 + (w / order.length) * 0.03;
      let before = -1;
      steps.forEach((p, i) => {
        if (skip(p)) {
          before = -1;
          return;
        }
        const first = position.length / 3;
        across.forEach((t, k) => {
          const e = edges[k][i];
          position.push(e.x, y, e.z);
          uv.push(e.x / 2.1, -e.z / 2.1);
          const worn = 0.92 + 0.12 * Math.sin(p.x * 0.7 + k * 1.9 + p.z * 0.5);
          color.push(tint.r * worn, tint.g * worn, tint.b * worn, Math.abs(t) === 1 ? 0 : 1);
        });
        if (before >= 0) {
          for (let k = 0; k + 1 < across.length; k++) {
            index.push(before + k, before + k + 1, first + k, before + k + 1, first + k + 1, first + k);
          }
        }
        before = first;
      });
    });
    if (!index.length) return;
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    g.setAttribute('color', new THREE.Float32BufferAttribute(color, 4));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(position.map((_, i) => (i % 3 === 1 ? 1 : 0)), 3));
    g.setIndex(index);
    const material = this.keep(materials.ground('gravel', 0.8));
    material.transparent = true;
    material.depthWrite = false;
    material.polygonOffset = true;
    material.polygonOffsetFactor = -3;
    material.polygonOffsetUnits = -3;
    const mesh = new THREE.Mesh(g, material);
    mesh.receiveShadow = true;
    this.add(mesh);
  }
}

/** The two edges of a ribbon along a line, corner by corner. */
function sides(line: GroundPoint[], half: number): [GroundPoint, GroundPoint][] {
  return line.map((p, i) => {
    const a = line[Math.max(0, i - 1)];
    const b = line[Math.min(line.length - 1, i + 1)];
    const long = Math.hypot(b.x - a.x, b.z - a.z) || 1;
    const [nx, nz] = [-(b.z - a.z) / long, (b.x - a.x) / long];
    return [
      { x: p.x - nx * half, z: p.z - nz * half },
      { x: p.x + nx * half, z: p.z + nz * half },
    ];
  });
}

/** The same line with a point at least every few metres. */
function finer(line: GroundPoint[], step: number): GroundPoint[] {
  const out: GroundPoint[] = [line[0]];
  for (let i = 1; i < line.length; i++) {
    const [a, b] = [line[i - 1], line[i]];
    const n = Math.max(1, Math.ceil(Math.hypot(b.x - a.x, b.z - a.z) / step));
    for (let k = 1; k <= n; k++) out.push({ x: a.x + ((b.x - a.x) * k) / n, z: a.z + ((b.z - a.z) * k) / n });
  }
  return out;
}

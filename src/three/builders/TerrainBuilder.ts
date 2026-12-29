import * as THREE from 'three';
import type { DailyLight } from '../../geo/shadeModel';
import { countrysideSize, paintCountryside, seededRandom, trackEnds } from '../../maps/groundPainter';
import { paintDailyLight } from '../../maps/layerSync';
import { areaOf, boundsOf, gapToLine, isInside } from '../../geo/shapes';
import type { GroundPoint, GroundRect, SiteLayout } from '../../types/platform';
import type { SceneAssets } from '../assets';
import { LodField, type Viewpoint } from '../LodField';
import type { MaterialSet } from '../materials';

const GRASS_TILE = 2.4;
const GRAVEL_TILE = 2.1;

type Spot = [x: number, z: number, size: number];

/**
 * Ground height: level on the farm, gentle hills in the distance. With the real map around the
 * field, all of it is drawn level, as most of Bangladesh is.
 */
export function heightAt(layout: SiteLayout, x: number, z: number): number {
  if (layout.site.around) return 0;
  const away = THREE.MathUtils.smoothstep(Math.hypot(x, z), 170, 480);
  const roll =
    Math.sin(x * 0.011 + 1.3) * Math.cos(z * 0.009) +
    0.5 * Math.sin(x * 0.023 - z * 0.017) +
    0.7;
  return away * roll * 13;
}

function inside(r: GroundRect, x: number, z: number, pad = 0): boolean {
  return x > r.minX - pad && x < r.maxX + pad && z > r.minZ - pad && z < r.maxZ + pad;
}

/** Countryside, tracks, grass, wild flowers, trees and the daily-light overlay. */
export class TerrainBuilder {
  readonly group = new THREE.Group();
  private readonly heatmap: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial>;
  private readonly fields: LodField[] = [];
  /** Models and pictures that only this ground uses. */
  private readonly sheets: THREE.Mesh[] = [];

  constructor(
    private readonly layout: SiteLayout,
    private readonly assets: SceneAssets,
    private readonly materials: MaterialSet,
    anisotropy: number,
  ) {
    const { boundary: b, yard } = layout.site;
    this.addSheet(this.buildLand(anisotropy));
    const gravel = materials.ground('gravel', 1);
    gravel.transparent = true;
    gravel.depthWrite = false;
    gravel.polygonOffset = true;
    gravel.polygonOffsetFactor = -2;
    this.addSheet(this.buildTrack(gravel), this.buildYardGround(yard, gravel));
    this.plantGrass();
    if (layout.site.around) this.plantWoods();
    else this.plantTrees();
    this.scatterStones();

    this.heatmap = new THREE.Mesh(
      new THREE.PlaneGeometry(b.maxX - b.minX, b.maxZ - b.minZ).rotateX(-Math.PI / 2),
      // Counts as see-through only so that it is drawn after, and over, the gravel.
      new THREE.MeshBasicMaterial({ toneMapped: false, transparent: true }),
    );
    this.heatmap.renderOrder = 1;
    this.heatmap.position.set((b.minX + b.maxX) / 2, 0.24, (b.minZ + b.maxZ) / 2);
    this.heatmap.visible = false;
    this.addSheet(this.heatmap);
  }

  private addSheet(...sheets: THREE.Mesh[]): void {
    this.sheets.push(...sheets);
    this.group.add(...sheets);
  }

  private heightAt(x: number, z: number): number {
    return heightAt(this.layout, x, z);
  }

  dispose(): void {
    this.group.removeFromParent();
    for (const field of this.fields) field.dispose();
    for (const { geometry, material } of this.sheets) {
      geometry.dispose();
      const m = material as THREE.MeshStandardMaterial;
      // The gravel picture is shared with the rest of the scene.
      if (m.map && m.map !== this.materials.textures.gravel) m.map.dispose();
      m.dispose();
    }
  }

  update(view: Viewpoint): void {
    for (const field of this.fields) field.update(view);
  }

  setHeatmapVisible(visible: boolean): void {
    this.heatmap.visible = visible;
  }

  setDailyLight(light: DailyLight): void {
    const texture = new THREE.CanvasTexture(paintDailyLight(light));
    texture.colorSpace = THREE.SRGBColorSpace;
    this.heatmap.material.map?.dispose();
    this.heatmap.material.map = texture;
    this.heatmap.material.needsUpdate = true;
  }

  /** The painted aerial picture gives the colour from afar; a grass picture adds the blades. */
  private buildLand(anisotropy: number): THREE.Mesh {
    const size = countrysideSize(this.layout);
    const geometry = new THREE.PlaneGeometry(size, size, 140, 140);
    geometry.rotateX(-Math.PI / 2);
    const pos = geometry.attributes.position;
    for (let i = 0; i < pos.count; i++) pos.setY(i, this.heightAt(pos.getX(i), pos.getZ(i)));
    geometry.computeVertexNormals();

    const map = new THREE.CanvasTexture(paintCountryside(this.layout));
    map.colorSpace = THREE.SRGBColorSpace;
    map.anisotropy = anisotropy;
    const { grass, grass_n } = this.materials.textures;
    grass_n.repeat.setScalar(size / GRASS_TILE);
    const material = new THREE.MeshStandardMaterial({ map, normalMap: grass_n, roughness: 1 });
    material.normalScale.set(0.7, 0.7);
    material.onBeforeCompile = (shader) => {
      shader.uniforms.uBlades = { value: grass };
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', '#include <common>\nuniform sampler2D uBlades;')
        .replace(
          '#include <map_fragment>',
          `#include <map_fragment>
          float away = smoothstep( 20.0, 220.0, length( vViewPosition ) );
          vec3 mean = textureLod( uBlades, vNormalMapUv, 10.0 ).rgb;
          vec3 fine = texture2D( uBlades, vNormalMapUv ).rgb / mean;
          vec3 broad = texture2D( uBlades, vNormalMapUv * 0.117 + 0.31 ).rgb / mean;
          diffuseColor.rgb *= vec3( 0.80, 0.78, 0.76 ) * mix( mix( fine, broad, 0.35 ), vec3( 1.0 ), 0.08 + 0.55 * away );`,
        );
    };
    const land = new THREE.Mesh(geometry, material);
    land.receiveShadow = true;
    return land;
  }

  /** Field track through the middle: two worn wheel ruts, a grassy crown and ragged edges. */
  private buildTrack(material: THREE.Material): THREE.Mesh {
    const { road } = this.layout.site;
    const half = (road.maxZ - road.minZ) / 2;
    const across = [-1.18, -1.02, -0.86, -0.62, -0.46, -0.3, -0.12, 0.12, 0.3, 0.46, 0.62, 0.86, 1.02, 1.18];
    const [minX, maxX] = this.layout.site.around ? trackEnds(this.layout) : [-330, 330];
    const steps = Math.round(maxX - minX);
    const rnd = seededRandom(5);
    return this.buildPatch(material, across.length, steps + 1, (i, j) => {
      const u = across[i];
      const a = Math.abs(u);
      const x = minX + j;
      const edge = i === 0 || i === across.length - 1;
      const alpha = edge ? 0 : a > 1 ? 0.35 + rnd() * 0.5 : a > 0.8 ? 0.85 + rnd() * 0.15 : 1;
      const rut = a > 0.4 && a < 0.7 ? 1 : 0;
      const z = u * half + (rnd() - 0.5) * (a > 0.8 ? 0.5 : 0.12);
      return {
        x,
        y: this.heightAt(x, z) + 0.045 - rut * 0.03 + (a < 0.2 ? 0.025 : 0) + rnd() * 0.008,
        z,
        shade: (rut ? 0.8 : 0.98) + (rnd() - 0.5) * 0.1,
        // Grass takes hold between the ruts.
        alpha: a < 0.2 ? 0.5 + rnd() * 0.45 : alpha,
      };
    });
  }

  private buildYardGround(yard: GroundRect, material: THREE.Material): THREE.Mesh {
    const nx = Math.round((yard.maxX - yard.minX) / 1.2);
    const nz = Math.round((yard.maxZ - yard.minZ) / 1.2);
    const rnd = seededRandom(17);
    return this.buildPatch(material, nx + 1, nz + 1, (i, j) => {
      const rim = Math.min(i, nx - i, j, nz - j);
      const loose = rim > 0 && rim < nx ? 0.5 : 0;
      return {
        x: yard.minX + ((yard.maxX - yard.minX) * i) / nx + (rnd() - 0.5) * loose,
        y: 0.05 + rnd() * 0.012,
        z: yard.minZ + ((yard.maxZ - yard.minZ) * j) / nz + (rnd() - 0.5) * loose,
        shade: 0.88 + rnd() * 0.16,
        alpha: rim === 0 ? 0 : rim === 1 ? 0.45 + rnd() * 0.5 : 1,
      };
    });
  }

  /** A sheet of ground whose colour strength and height are set corner by corner. */
  private buildPatch(
    material: THREE.Material,
    cols: number,
    rows: number,
    at: (i: number, j: number) => { x: number; y: number; z: number; shade: number; alpha: number },
  ): THREE.Mesh {
    const n = cols * rows;
    const position = new Float32Array(n * 3);
    const uv = new Float32Array(n * 2);
    const color = new Float32Array(n * 4);
    for (let j = 0, k = 0; j < rows; j++) {
      for (let i = 0; i < cols; i++, k++) {
        const p = at(i, j);
        position.set([p.x, p.y, p.z], k * 3);
        uv.set([p.x / GRAVEL_TILE, -p.z / GRAVEL_TILE], k * 2);
        color.set([p.shade, p.shade, p.shade, p.alpha], k * 4);
      }
    }
    const index: number[] = [];
    for (let j = 0; j < rows - 1; j++) {
      for (let i = 0; i < cols - 1; i++) {
        const a = j * cols + i;
        index.push(a, a + 1, a + cols, a + 1, a + cols + 1, a + cols);
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(position, 3));
    g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    g.setAttribute('color', new THREE.BufferAttribute(color, 4));
    g.setIndex(index);
    g.computeVertexNormals();
    // The track is laid out along the other axis than the yard, so face everything upwards.
    if (g.attributes.normal.getY(Math.floor(n / 2)) < 0) {
      g.setIndex(index.map((_, i) => index[i - (i % 3) + (2 - (i % 3))]));
      g.computeVertexNormals();
    }
    const mesh = new THREE.Mesh(g, material);
    mesh.receiveShadow = true;
    return mesh;
  }

  private plantGrass(): void {
    const { boundary: b, yard, road } = this.layout.site;
    const { zones, sensors } = this.layout;
    const beds = zones.flatMap((zone) => zone.strips);
    const rnd = seededRandom(41);
    const tufts: THREE.Matrix4[] = [];
    const tuftColors: THREE.Color[] = [];
    const flowers: THREE.Matrix4[] = [];
    const flowerColors: THREE.Color[] = [];
    const petals = ['#f4f1e4', '#f2cf3f', '#d9534a', '#8f7fd0'].map((c) => new THREE.Color(c));
    const taken = this.takenGround();
    const free = (x: number, z: number): boolean =>
      !taken(x, z) &&
      !beds.some((bed) => inside(bed, x, z, 0.1)) &&
      !inside(yard, x, z, -1.1) &&
      Math.abs(z - (road.minZ + road.maxZ) / 2) > 3.1 &&
      !sensors.some((s) => Math.hypot(s.position.x - x, s.position.z - z) < 0.5);

    const up = new THREE.Vector3(0, 1, 0);
    const q = new THREE.Quaternion();
    const place = (x: number, z: number, s: number): THREE.Matrix4 =>
      new THREE.Matrix4().compose(
        new THREE.Vector3(x, this.heightAt(x, z) - 0.01, z),
        q.setFromAxisAngle(up, rnd() * 6.283),
        new THREE.Vector3(s, s * (0.75 + rnd() * 0.6), s),
      );
    const margin = 22;
    for (let i = 0; i < 46000; i++) {
      const x = b.minX - margin + rnd() * (b.maxX - b.minX + margin * 2);
      const z = b.minZ - margin + rnd() * (b.maxZ - b.minZ + margin * 2);
      if (!free(x, z)) continue;
      const clump = Math.sin(x * 0.31 + 1.7) * Math.cos(z * 0.27) + Math.sin(x * 0.11 - z * 0.13);
      if (clump < -0.7 && rnd() < 0.7) continue;
      if (rnd() < (clump > 0.9 ? 0.09 : 0.018)) {
        flowers.push(place(x, z, 0.75 + rnd() * 0.5));
        flowerColors.push(petals[Math.floor(rnd() ** 1.5 * petals.length)]);
      } else {
        tufts.push(place(x, z, 0.7 + rnd() * 0.75));
        const t = 0.78 + rnd() * 0.44;
        const dry = rnd() ** 3 * 0.5;
        tuftColors.push(new THREE.Color(t * (1 + dry), t * (1 + dry * 0.35), t * (1 - dry * 0.3)));
      }
    }
    const model = (name: string) => this.assets.models.get(name)!.geometry;
    const blade = this.materials.leaf(new THREE.Color('#7f9450'));
    const petal = this.materials.leaf(new THREE.Color('#ffffff'));
    this.add(
      new LodField(
        [
          { geometry: model('grass_0'), material: blade, until: 15, castShadow: false },
          { geometry: model('grass_1'), material: blade, until: 62, castShadow: false },
        ],
        tufts,
        tuftColors,
      ),
      new LodField(
        [
          { geometry: model('wildflower_0'), material: petal, until: 12, castShadow: false },
          { geometry: model('wildflower_1'), material: petal, until: 55, castShadow: false },
        ],
        flowers,
        flowerColors,
      ),
    );
  }

  /** Tells whether a real house, road or pond is at a spot near the field. */
  private takenGround(): (x: number, z: number) => boolean {
    const { around, boundary: b } = this.layout.site;
    if (!around) return () => false;
    const near = (points: GroundPoint[], pad: number) => {
      const r = boundsOf(points);
      return r.maxX > b.minX - pad && r.minX < b.maxX + pad && r.maxZ > b.minZ - pad && r.minZ < b.maxZ + pad;
    };
    const shapes = [
      ...around.houses.map((h) => h.outline),
      ...around.water.map(([outline]) => outline),
    ].filter((s) => near(s, 60));
    const lines = around.ways.filter((w) => near(w.line, 60));
    return (x, z) =>
      shapes.some((s) => isInside(s, x, z)) ||
      lines.some(({ line, width }) =>
        line.slice(1).some((q, i) => gapToLine({ x, z }, line[i], q) < width / 2 + 0.3),
      );
  }

  /** Trees, but only where the real map has a wood. */
  private plantWoods(): void {
    const { around, boundary: b, yard } = this.layout.site;
    const rnd = seededRandom(23);
    const most = 1400;
    const reach = 700;
    const spots: Spot[] = [];
    const woods = around!.woods.map((rings) => ({ rings, box: boundsOf(rings[0]), area: areaOf(rings[0]) }));
    for (const { rings, box, area } of woods) {
      const n = Math.min(most, area / 55);
      const [w, d] = [box.maxX - box.minX, box.maxZ - box.minZ];
      for (let i = 0; i < n * ((w * d) / area) && spots.length < most; i++) {
        const x = box.minX + rnd() * w;
        const z = box.minZ + rnd() * d;
        if (Math.hypot(x, z) > reach || !isInside(rings[0], x, z) || rings.slice(1).some((r) => isInside(r, x, z))) continue;
        if (inside(b, x, z, 7) || inside(yard, x, z, 7)) continue;
        if (around!.houses.some((h) => inside(h.bounds, x, z, 1.5))) continue;
        spots.push([x, z, 0.75 + rnd() * 0.6]);
      }
    }
    if (spots.length) this.addTrees([['oak', spots, '#55783a']], rnd);
  }

  /** Hedgerows by the farm, poplars along the track, an olive grove and trees further away. */
  private plantTrees(): void {
    const { boundary: b, yard } = this.layout.site;
    const rnd = seededRandom(23);
    const oaks: Spot[] = [];
    const poplars: Spot[] = [];
    const olives: Spot[] = [];
    for (let x = b.minX - 14; x < b.maxX + 12; x += 7.5) {
      if (rnd() > 0.2) oaks.push([x + rnd() * 3, b.minZ - 13 - rnd() * 5, 0.8 + rnd() * 0.5]);
    }
    for (let z = b.minZ; z < b.maxZ + 6; z += 8) {
      if (Math.abs(z) > 9 && rnd() > 0.35) oaks.push([b.minX - 13 - rnd() * 5, z, 0.7 + rnd() * 0.5]);
    }
    for (let i = 0; i < 16; i++) {
      for (const side of [-1, 1]) {
        const x = b.maxX + 16 + i * 9 + rnd();
        const z = side * (6.5 + rnd());
        // Room for the farmyard, when it stands beside the field.
        if (inside(yard, x, z, 5)) continue;
        poplars.push([x, z, 0.8 + rnd() * 0.35]);
      }
    }
    for (let i = 0; i < 20; i++) {
      for (let j = 0; j < 10; j++) {
        if (rnd() < 0.05) continue;
        olives.push([-70 + i * 9 + rnd() * 1.4, b.minZ - 42 - j * 9 + rnd() * 1.4, 0.75 + rnd() * 0.45]);
      }
    }
    for (let i = 0; i < 230; i++) {
      const x = (rnd() - 0.5) * 900;
      const z = (rnd() - 0.5) * 900;
      if (inside(b, x, z, 26) || inside(yard, x, z, 12) || Math.abs(z) < 12) continue;
      if (x > -84 && x < 116 && z < b.minZ && z > b.minZ - 140) continue;
      const spot: Spot = [x, z, 0.85 + rnd() * 0.6];
      (rnd() < 0.72 ? oaks : poplars).push(spot);
    }

    this.addTrees(
      [
        ['oak', oaks, '#5f7a3c'],
        ['poplar', poplars, '#6f8c44'],
        ['olive', olives, '#8c9a72'],
      ],
      rnd,
    );
  }

  private addTrees(kinds: [name: string, spots: Spot[], tint: string][], rnd: () => number): void {
    const q = new THREE.Quaternion();
    const up = new THREE.Vector3(0, 1, 0);
    for (const [name, spots, tint] of kinds) {
      const matrices = spots.map(([x, z, s]) =>
        new THREE.Matrix4().compose(
          new THREE.Vector3(x, this.heightAt(x, z), z),
          q.setFromAxisAngle(up, rnd() * 6.283),
          new THREE.Vector3(s, s * (0.9 + rnd() * 0.2), s),
        ),
      );
      const colors = spots.map(() => {
        const t = 0.82 + rnd() * 0.36;
        return new THREE.Color(t * (0.94 + rnd() * 0.14), t, t * 0.96);
      });
      const crown = this.materials.foliage(new THREE.Color(tint));
      const level = (part: string, d: number, until: number, material?: THREE.Material) => {
        const model = this.assets.models.get(`${name}_${part}_${d}`)!;
        return { geometry: model.geometry, material: material ?? this.materials.for(model), until };
      };
      this.add(
        new LodField([level('wood', 0, 60), level('wood', 1, 620)], matrices),
        new LodField([level('leaves', 0, 90, crown), level('leaves', 1, Infinity, crown)], matrices, colors),
      );
    }
  }

  private scatterStones(): void {
    const { road, yard } = this.layout.site;
    const rnd = seededRandom(77);
    const sets: THREE.Matrix4[][] = [[], [], []];
    const e = new THREE.Euler();
    const q = new THREE.Quaternion();
    for (let i = 0; i < 900; i++) {
      const byRoad = rnd() < 0.75;
      const x = byRoad ? road.minX + rnd() * (road.maxX - road.minX) : yard.minX + rnd() * (yard.maxX - yard.minX);
      const side = rnd() < 0.5 ? -1 : 1;
      const z = byRoad
        ? side * (2.4 + rnd() * 1.3)
        : (side < 0 ? yard.minZ : yard.maxZ) + (rnd() - 0.5) * 1.6;
      const s = 0.16 + rnd() ** 3 * 0.95;
      e.set(rnd(), rnd() * 6.283, rnd() * 0.6);
      sets[i % 3].push(
        new THREE.Matrix4().compose(
          new THREE.Vector3(x, 0.035, z),
          q.setFromEuler(e),
          new THREE.Vector3(s, s, s),
        ),
      );
    }
    sets.forEach((matrices, i) => {
      const model = this.assets.models.get(`stone_${i}`)!;
      const material = this.materials.for(model);
      this.add(new LodField([{ geometry: model.geometry, material, until: 42 }], matrices));
    });
  }

  private add(...fields: LodField[]): void {
    for (const field of fields) {
      this.fields.push(field);
      this.group.add(field.group);
    }
  }
}

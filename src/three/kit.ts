import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { CSS2DObject } from 'three/addons/renderers/CSS2DRenderer.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { Spot } from '../data/equipment';

type Turn = [x: number, y: number, z: number];

/** Puts small coloured parts together into one model, so a detailed machine is drawn in one go. */
export class Shape {
  private readonly parts: THREE.BufferGeometry[] = [];

  add(geometry: THREE.BufferGeometry, color: string, x = 0, y = 0, z = 0, turn: Turn = [0, 0, 0], scale: Turn = [1, 1, 1]): this {
    const g = geometry.index ? geometry.toNonIndexed() : geometry;
    g.applyMatrix4(new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(...turn)), new THREE.Vector3(...scale)));
    const c = new THREE.Color(color);
    const n = g.getAttribute('position').count;
    const colors = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) c.toArray(colors, i * 3);
    g.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    for (const name of Object.keys(g.attributes)) if (!['position', 'normal', 'color'].includes(name)) g.deleteAttribute(name);
    this.parts.push(g);
    return this;
  }

  box(w: number, h: number, d: number, color: string, x = 0, y = 0, z = 0, turn?: Turn): this {
    const round = Math.min(w, h, d) * 0.18;
    return this.add(new RoundedBoxGeometry(w, h, d, 2, Math.min(round, 0.03)), color, x, y, z, turn);
  }

  /** A cylinder that stands upright until it is turned. */
  rod(r: number, h: number, color: string, x = 0, y = 0, z = 0, turn?: Turn, top = r, sides = 18): this {
    return this.add(new THREE.CylinderGeometry(top, r, h, sides), color, x, y, z, turn);
  }

  ball(r: number, color: string, x = 0, y = 0, z = 0, scale?: Turn, turn?: Turn): this {
    return this.add(new THREE.SphereGeometry(r, 20, 14), color, x, y, z, turn, scale);
  }

  ring(r: number, thick: number, color: string, x = 0, y = 0, z = 0, turn?: Turn): this {
    return this.add(new THREE.TorusGeometry(r, thick, 8, 28), color, x, y, z, turn);
  }

  /** A limb with round ends, upright until it is turned. */
  limb(r: number, h: number, color: string, x = 0, y = 0, z = 0, turn?: Turn, scale?: Turn): this {
    return this.add(new THREE.CapsuleGeometry(r, h, 6, 14), color, x, y, z, turn, scale);
  }

  /** A bent cable or pipe. */
  hose(points: Turn[], r: number, color: string): this {
    const curve = new THREE.CatmullRomCurve3(points.map((p) => new THREE.Vector3(...p)));
    return this.add(new THREE.TubeGeometry(curve, points.length * 8, r, 8), color);
  }

  build(): THREE.BufferGeometry {
    const all = mergeGeometries(this.parts);
    for (const p of this.parts) p.dispose();
    this.parts.length = 0;
    return all;
  }
}

/** Takes a thing out of the scene with all its parts; `self` false keeps the empty group. */
export function discard(object: THREE.Object3D, self = true): void {
  object.traverse((o) => {
    if (o instanceof CSS2DObject) o.element.remove();
    if (o instanceof THREE.Mesh || o instanceof THREE.LineSegments) o.geometry.dispose();
  });
  if (self) object.removeFromParent();
  else object.clear();
}

/** Two materials for all machines: painted things, and bare metal. */
export const paint = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.58, metalness: 0.08 });
export const metal = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.34, metalness: 0.62 });

export function made(shape: Shape, material: THREE.Material = paint, shadow = true): THREE.Mesh {
  const mesh = new THREE.Mesh(shape.build(), material);
  mesh.castShadow = mesh.receiveShadow = shadow;
  return mesh;
}

/** A small light of its own colour. */
export class Lamp {
  readonly mesh: THREE.Mesh;
  private readonly light = new THREE.MeshStandardMaterial({ roughness: 0.4 });

  constructor(radius: number, x = 0, y = 0, z = 0) {
    this.mesh = new THREE.Mesh(new THREE.SphereGeometry(radius, 14, 10), this.light);
    this.mesh.position.set(x, y, z);
  }

  set(color: string, bright = 1.6): void {
    this.light.color.set(color);
    this.light.emissive.set(color);
    this.light.emissiveIntensity = bright;
  }
}

/** A little display with one or two lines. */
export class Screen {
  readonly mesh: THREE.Mesh;
  private readonly canvas = document.createElement('canvas');
  private readonly map: THREE.CanvasTexture;
  private shown = '';

  constructor(w: number, h: number) {
    [this.canvas.width, this.canvas.height] = [256, Math.round((256 * h) / w)];
    this.map = new THREE.CanvasTexture(this.canvas);
    this.map.colorSpace = THREE.SRGBColorSpace;
    this.mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ map: this.map, toneMapped: false }));
  }

  /** Returns true when the text is new. */
  set(big: string, small: string, on: boolean): boolean {
    const key = `${big}|${small}|${on}`;
    if (key === this.shown) return false;
    this.shown = key;
    const { width: w, height: h } = this.canvas;
    const ctx = this.canvas.getContext('2d')!;
    ctx.fillStyle = on ? '#a9c79a' : '#39413a';
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = on ? '#13211a' : '#2b322c';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = `600 ${h * 0.5}px "IBM Plex Mono", monospace`;
    ctx.fillText(on ? big : '- - -', w / 2, h * 0.4, w * 0.92);
    ctx.font = `500 ${h * 0.2}px "IBM Plex Sans", sans-serif`;
    ctx.fillText(small, w / 2, h * 0.81, w * 0.92);
    this.map.needsUpdate = true;
    return true;
  }
}

/** Straight pieces of cable or pipe between points, all drawn together. */
export function runs(lines: Spot[][], radius: number, color: string, aside = 0, metalness = 0): THREE.Group {
  const group = new THREE.Group();
  const pieces = lines.flatMap((points) =>
    points.slice(1).flatMap((b, i) => (Math.hypot(b.x - points[i].x, b.y - points[i].y, b.z - points[i].z) > 0.005 ? [[points[i], b] as const] : [])),
  );
  const look = new THREE.MeshStandardMaterial({ color, roughness: 0.6, metalness });
  const rods = new THREE.InstancedMesh(new THREE.CylinderGeometry(radius, radius, 1, 8, 1, true), look, pieces.length);
  const bends = new THREE.InstancedMesh(new THREE.SphereGeometry(radius * 1.02, 8, 6), look, pieces.length);
  const [m, q, up, dir] = [new THREE.Matrix4(), new THREE.Quaternion(), new THREE.Vector3(0, 1, 0), new THREE.Vector3()];
  pieces.forEach(([a, b], i) => {
    dir.set(b.x - a.x, b.y - a.y, b.z - a.z);
    const length = dir.length();
    q.setFromUnitVectors(up, dir.normalize());
    const mid = new THREE.Vector3((a.x + b.x) / 2 + aside, (a.y + b.y) / 2, (a.z + b.z) / 2 + aside);
    rods.setMatrixAt(i, m.compose(mid, q, new THREE.Vector3(1, length, 1)));
    bends.setMatrixAt(i, m.makeTranslation(b.x + aside, b.y, b.z + aside));
  });
  for (const mesh of [rods, bends]) {
    mesh.castShadow = mesh.receiveShadow = true;
    group.add(mesh);
  }
  return group;
}

/* Moving light */

export interface Stream {
  color: string;
  /** Metres a second; 0 for a steady glow. */
  speed: number;
  /** Metres from one drop of light to the next, and how long each is. */
  gap: number;
  tail: number;
  /** 0 hides the line. */
  strength: number;
  /** Glow between the drops. */
  base: number;
  /** Shows only this part of the line, in metres from its start. */
  from?: number;
  until?: number;
}

const VERTEX = /* glsl */ `
  attribute vec3 aFrom; attribute vec3 aTo; attribute vec2 aFar; attribute vec3 aColor; attribute vec4 aFlow; attribute vec3 aBase;
  uniform vec2 uSize; uniform float uWide;
  varying float vFar; varying float vSide; varying vec3 vColor; varying vec4 vFlow; varying vec3 vBase;
  void main() {
    vec4 a = modelViewMatrix * vec4( aFrom, 1.0 );
    vec4 b = modelViewMatrix * vec4( aTo, 1.0 );
    vec2 far = aFar;
    const float near = -0.12;
    if ( aFlow.w <= 0.0 || ( a.z > near && b.z > near ) ) { gl_Position = vec4( 2.0, 2.0, 2.0, 1.0 ); return; }
    if ( a.z > near ) { float t = ( near - b.z ) / ( a.z - b.z ); a = mix( b, a, t ); far.x = mix( far.y, far.x, t ); }
    if ( b.z > near ) { float t = ( near - a.z ) / ( b.z - a.z ); b = mix( a, b, t ); far.y = mix( far.x, far.y, t ); }
    vec4 ca = projectionMatrix * a;
    vec4 cb = projectionMatrix * b;
    vec2 dir = ( cb.xy / cb.w - ca.xy / ca.w ) * uSize;
    dir = length( dir ) > 0.0001 ? normalize( dir ) : vec2( 1.0, 0.0 );
    vec4 at = mix( ca, cb, position.x );
    float px = clamp( uWide * projectionMatrix[1][1] * uSize.y * 0.5 / at.w, 2.4, 22.0 );
    at.xy += vec2( -dir.y, dir.x ) * position.y * px / uSize * 2.0 * at.w;
    at.z -= 0.0006 * at.w;
    gl_Position = at;
    vFar = mix( far.x, far.y, position.x ); vSide = position.y; vColor = aColor; vFlow = aFlow; vBase = aBase;
  }`;
const FRAGMENT = /* glsl */ `
  uniform float uTime; uniform float uOpacity;
  varying float vFar; varying float vSide; varying vec3 vColor; varying vec4 vFlow; varying vec3 vBase;
  void main() {
    if ( vFar < vBase.y || vFar > vBase.z ) discard;
    float phase = fract( ( vFar - uTime * vFlow.x ) / vFlow.y );
    if ( vFlow.x < 0.0 ) phase = 1.0 - phase;
    float drop = vFlow.x == 0.0 ? 0.0 : smoothstep( 1.0 - vFlow.z / vFlow.y, 0.97, phase ) * ( 1.0 - smoothstep( 0.97, 1.0, phase ) );
    float edge = 1.0 - vSide * vSide;
    float core = smoothstep( 0.35, 1.0, edge );
    gl_FragColor = vec4( mix( vColor, vec3( 1.0 ), drop * core * 0.7 ), ( vBase.x + drop ) * vFlow.w * edge * uOpacity );
    if ( gl_FragColor.a < 0.012 ) discard;
    #include <colorspace_fragment>
  }`;

/** Lines with drops of light that move along them, wide enough to be seen from far away. */
export class FlowLines {
  readonly group = new THREE.Group();
  private readonly geometry = new THREE.InstancedBufferGeometry();
  private readonly spans: [first: number, count: number][] = [];
  private readonly shown: string[] = [];
  private readonly moving: boolean[] = [];
  private readonly shared = { uTime: { value: 0 }, uSize: { value: new THREE.Vector2(1, 1) } };
  private readonly color = new THREE.Color();

  constructor(lines: Spot[][], wide: number) {
    const [from, to, far]: number[][] = [[], [], []];
    for (const points of lines) {
      const first = far.length / 2;
      let done = 0;
      for (let i = 1; i < points.length; i++) {
        const [a, b] = [points[i - 1], points[i]];
        const step = Math.hypot(b.x - a.x, b.y - a.y, b.z - a.z);
        from.push(a.x, a.y, a.z);
        to.push(b.x, b.y, b.z);
        far.push(done, done + step);
        done += step;
      }
      this.spans.push([first, far.length / 2 - first]);
    }
    const n = far.length / 2;
    const g = this.geometry;
    g.instanceCount = n;
    g.setAttribute('position', new THREE.Float32BufferAttribute([0, -1, 0, 1, -1, 0, 1, 1, 0, 0, 1, 0], 3));
    g.setIndex([0, 1, 2, 0, 2, 3]);
    g.setAttribute('aFrom', new THREE.InstancedBufferAttribute(new Float32Array(from), 3));
    g.setAttribute('aTo', new THREE.InstancedBufferAttribute(new Float32Array(to), 3));
    g.setAttribute('aFar', new THREE.InstancedBufferAttribute(new Float32Array(far), 2));
    g.setAttribute('aColor', new THREE.InstancedBufferAttribute(new Float32Array(n * 3), 3));
    g.setAttribute('aFlow', new THREE.InstancedBufferAttribute(new Float32Array(n * 4), 4));
    g.setAttribute('aBase', new THREE.InstancedBufferAttribute(new Float32Array(n * 3), 3));
    // Once for what is in sight, and once very faint through leaves, panels and walls.
    for (const [depthTest, opacity] of [[true, 1], [false, 0.22]] as const) {
      const material = new THREE.ShaderMaterial({
        vertexShader: VERTEX, fragmentShader: FRAGMENT, transparent: true, depthWrite: false, depthTest, side: THREE.DoubleSide,
        uniforms: { ...this.shared, uWide: { value: wide }, uOpacity: { value: opacity } },
      });
      const mesh = new THREE.Mesh(g, material);
      mesh.frustumCulled = false;
      mesh.renderOrder = 20;
      this.group.add(mesh);
    }
  }

  /** Returns true when the line looks different now. */
  set(line: number, s: Stream | null): boolean {
    const key = s ? [s.color, s.speed, s.gap, s.tail, s.strength, s.base, s.from, s.until].join() : '';
    if (key === (this.shown[line] ?? '')) return false;
    this.shown[line] = key;
    this.moving[line] = !!s && s.speed !== 0 && s.strength > 0;
    const [first, count] = this.spans[line];
    const { aColor, aFlow, aBase } = this.geometry.attributes as Record<string, THREE.InstancedBufferAttribute>;
    this.color.set(s?.color ?? '#000000');
    for (let i = first; i < first + count; i++) {
      aColor.setXYZ(i, this.color.r, this.color.g, this.color.b);
      aFlow.setXYZW(i, s?.speed ?? 0, s?.gap ?? 1, s?.tail ?? 1, s?.strength ?? 0);
      aBase.setXYZ(i, s?.base ?? 0, s?.from ?? -1, s?.until ?? 1e6);
    }
    aColor.needsUpdate = aFlow.needsUpdate = aBase.needsUpdate = true;
    return true;
  }

  get moves(): boolean {
    return this.group.visible && this.moving.some(Boolean);
  }

  at(seconds: number, width: number, height: number): void {
    // Starts again now and then, because the graphics card counts large numbers roughly.
    this.shared.uTime.value = seconds % 3600;
    this.shared.uSize.value.set(width, height);
  }
}

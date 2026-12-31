import { toGround, toRowAxes } from '../../geo/rowShape';
import * as THREE from 'three';
import { CSS2DObject } from 'three/addons/renderers/CSS2DRenderer.js';
import { CAM_REACH, CAM_VIEW, CELL, camOn, camsOf, coverage, mainGate, type Cam } from '../../data/cameras';
import type { Controls } from '../../data/control';
import { panelSpot } from '../../data/equipment';
import { KINDS, sortOf, STOPS_BEFORE, troubleSpot, washerAt, washHit, type Trouble } from '../../data/trouble';
import { aimsAt, TALL, walkersAt, WALK_NAMES, type Aim } from '../../data/watch';
import { say } from '../../i18n/language';
import type { PanelRow, SiteLayout } from '../../types/platform';
import { discard, Lamp, made, metal, Shape } from '../kit';
import { branch, figureOf, ladder, person, type Figure } from './figures';

const DEG = Math.PI / 180;
const HALF = Math.PI / 2;
const DROPS = 260;
/** The washing machine stops this far before something, in metres. */

/** Something a camera can put a box around. */
export interface Subject {
  id: string;
  name: string;
  box: THREE.Box3;
  at: THREE.Vector3;
}

interface CamPart {
  cam: Cam;
  root: THREE.Group;
  neck: THREE.Group;
  head: THREE.Group;
  lamp: Lamp;
  wedge: THREE.Mesh;
}

/** Cameras, the washing machine, and everything that comes by or gets in the way. */
export class WatchBuilder {
  readonly group = new THREE.Group();
  readonly targets: THREE.Mesh[] = [];
  private readonly cameras = new THREE.Group();
  private readonly doings = new THREE.Group();
  private parts: CamPart[] = [];
  private cams: Cam[] | null = null;
  private aims: Record<string, Aim> = {};
  private controls: Controls | null = null;
  private angles: Record<string, number> = {};
  private selected: string | null = null;
  private readonly washer = new THREE.Group();
  private readonly tilting = new THREE.Group();
  private readonly brush: THREE.Mesh;
  private readonly warner = new Lamp(0.06, 0, 0.42, 0.1);
  private readonly drops: THREE.Points;
  private readonly fountain: THREE.Points;
  private readonly puddle: THREE.Mesh;
  private readonly beacon = new THREE.Group();
  private readonly beaconLamp = new Lamp(0.09, 0, 2.62, 0);
  private readonly walkers = new Map<string, Figure>();
  private readonly troubles = new Map<string, { root: THREE.Group; label: HTMLDivElement; figure?: Figure; target: THREE.Mesh; tilts: boolean }>();
  private readonly hidden = new THREE.MeshBasicMaterial({ visible: false });
  private readonly overlay: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial>;
  private overlayFor: Cam[] | null = null;
  private lastAim = 0;

  constructor(private layout: SiteLayout) {
    const w = layout.tracker.width;
    this.brush = this.buildWasher(w);
    this.drops = spray(DROPS);
    this.fountain = spray(DROPS);
    this.puddle = new THREE.Mesh(new THREE.CircleGeometry(1, 40).rotateX(-HALF), new THREE.MeshStandardMaterial({ color: '#2e2115', roughness: 0.22, transparent: true, opacity: 0.82 }));
    this.puddle.position.y = 0.035;
    this.fountain.visible = this.puddle.visible = this.washer.visible = false;
    this.tilting.add(this.drops);
    this.washer.add(this.tilting);

    // A post with a light and a siren beside the gate.
    const gate = mainGate(layout);
    const post = made(new Shape().rod(0.05, 2.5, '#8f989e', 0, 1.25, 0).box(0.26, 0.2, 0.2, '#e6e9ea', 0, 2.3, 0).add(new THREE.ConeGeometry(0.11, 0.2, 20, 1, true), '#c8201a', 0, 2.1, -0.16, [HALF, 0, 0]).rod(0.1, 0.03, '#2a2f33', 0, 2.52, 0));
    this.beacon.add(post, this.beaconLamp.mesh);
    this.beacon.position.set(gate + (gate > 0 ? -1.4 : 1.4), 0, -4.2);
    this.doings.add(this.washer, this.fountain, this.puddle, this.beacon);

    this.overlay = new THREE.Mesh(new THREE.PlaneGeometry(1, 1).rotateX(-HALF), new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false, toneMapped: false }));
    this.overlay.position.y = 0.16;
    this.overlay.renderOrder = 6;
    this.overlay.visible = false;
    this.group.add(this.cameras, this.doings, this.overlay);
  }

  setLayout(layout: SiteLayout): void {
    this.layout = layout;
    this.overlayFor = null;
    if (this.controls) this.update(this.controls);
  }

  /** Takes over what the control panel says. */
  update(c: Controls): void {
    this.controls = c;
    const cams = camsOf(c, this.layout);
    if (cams !== this.cams) this.placeCams(cams);
    for (const { cam, lamp } of this.parts) lamp.set(camOn(c, cam) ? '#48d06a' : '#6b757d', camOn(c, cam) ? 1.6 : 0.1);
    this.placeTroubles(c.troubles);
    this.lastAim = 0;
    if (this.overlay.visible) this.paintOverlay();
  }

  /** The panels turn, and what lies on them turns along. In radians, by row. */
  setTilt(angles: Record<string, number>): void {
    this.angles = angles;
    this.tiltTroubles();
  }

  /** The angle of every row now. */
  get tilts(): Record<string, number> {
    return this.angles;
  }

  setLayers(cameras: boolean, covered: boolean): void {
    this.cameras.visible = cameras;
    this.overlay.visible = covered;
    if (covered) this.paintOverlay();
  }

  setSelected(type: string | null, id: string | null): void {
    this.selected = type === 'camera' ? id : null;
    this.lastAim = 0;
  }

  /** Hides what a real camera would not show. */
  setNotes(on: boolean): void {
    for (const { wedge, cam } of this.parts) wedge.visible = on && this.shows(cam);
  }

  /** Moves everything on; returns true while something moves. */
  animate(now: number, step: number): boolean {
    const c = this.controls;
    if (!c) return false;
    const t = now / 1000;
    let moves = false;

    if (now - this.lastAim > 200) {
      this.aims = aimsAt(c, this.layout, now);
      this.lastAim = now;
      for (const { cam, wedge } of this.parts) wedge.visible = this.shows(cam);
    }
    for (const { cam, neck, head } of this.parts) {
      const aim = this.aims[cam.id];
      if (!aim) continue;
      const left = ((((-aim.bearing * DEG - neck.rotation.y) % (2 * Math.PI)) + 3 * Math.PI) % (2 * Math.PI)) - Math.PI;
      const down = -aim.down * DEG - head.rotation.x;
      const share = Math.min(1, step * 3.2);
      neck.rotation.y += left * share;
      head.rotation.x += down * share;
      if (Math.abs(left) + Math.abs(down) > 0.004) moves = true;
    }

    moves = this.moveWasher(c, now, step) || moves;
    moves = this.moveWalkers(c, now, t) || moves;
    for (const { figure } of this.troubles.values()) {
      figure?.step(t, false);
      if (figure) moves = true;
    }
    const leak = c.troubles.find((x) => x.kind === 'leak');
    const spot = leak && troubleSpot(leak, this.layout);
    const running = !!leak && (c.pump?.zones[leak.target] ?? '') > new Date(now).toISOString();
    this.puddle.visible = !!spot;
    this.fountain.visible = !!spot && running;
    if (spot) {
      this.puddle.position.set(spot.x, 0.035, spot.z);
      const since = Math.max(0, now - Date.parse(leak!.at)) / 60_000;
      this.puddle.scale.setScalar(Math.min(2.2, running || leak!.found ? 0.8 + since * 0.3 : 0.4));
      this.fountain.position.set(spot.x, 0.1, spot.z);
      if (running) {
        blow(this.fountain, t, (i, k) => {
          const a = i * 2.4;
          const far = 0.25 + (i % 7) * 0.09;
          return [Math.cos(a) * far * k, 1.5 * k * (1 - k) * (0.6 + (i % 5) * 0.12), Math.sin(a) * far * k];
        });
        moves = true;
      }
    }

    const alarm = !!c.siren && Date.parse(c.siren) > now;
    const flash = alarm && Math.floor(t * 4) % 2 === 0;
    this.beaconLamp.set(flash ? '#ff2a1a' : '#5d1a16', flash ? 6 : 0.1);
    return moves || alarm;
  }

  /** What can be seen now and is worth a box in a picture. */
  subjects(now: number): Subject[] {
    const c = this.controls;
    if (!c) return [];
    const list: Subject[] = [];
    const add = (id: string, name: string, object: THREE.Object3D) => {
      object.updateWorldMatrix(true, true);
      const box = new THREE.Box3().setFromObject(object, true);
      list.push({ id, name, box, at: box.getCenter(new THREE.Vector3()) });
    };
    for (const w of walkersAt(c, this.layout, now)) {
      const figure = this.walkers.get(w.visit.id);
      if (figure) add(w.visit.id, WALK_NAMES[w.as], figure.body);
    }
    if (this.washer.visible) add('wash', 'Washing machine', this.brush);
    for (const t of c.troubles) {
      const part = this.troubles.get(t.id);
      if (part && sortOf(t) === 'wash') add(t.id, { branch: 'Branch', tool: 'Ladder', person: 'Person' }[t.kind as 'branch' | 'tool' | 'person'], part.figure?.body ?? part.root.children[0]);
      if (part && t.kind === 'cut') add(t.id, 'Cut cable', part.root.children[0]);
      if (t.kind === 'leak' && this.puddle.visible) add(t.id, 'Leak', this.puddle);
    }
    return list;
  }

  aimOf(id: string): Aim | null {
    return this.aims[id] ?? null;
  }

  private shows(cam: Cam): boolean {
    return cam.id === this.selected || !!this.aims[cam.id]?.on;
  }

  /* Cameras */

  private placeCams(cams: Cam[]): void {
    for (const { root } of this.parts) discard(root);
    this.targets.length = 0;
    this.cams = cams;
    this.overlayFor = null;
    this.parts = cams.map((cam) => {
      const root = new THREE.Group();
      root.position.set(cam.x, 0, cam.z);
      const h = cam.height;
      root.add(made(new Shape().rod(0.055, h, '#9aa3a8', 0, h / 2, 0, undefined, 0.04).rod(0.13, 0.04, '#7d878d', 0, 0.02, 0).box(0.2, 0.28, 0.13, '#e6e9ea', 0, Math.min(1.6, h * 0.6), 0.09).rod(0.075, 0.06, '#d9dedf', 0, h + 0.02, 0), metal));
      const neck = new THREE.Group();
      neck.position.y = h - 0.06;
      neck.rotation.y = -cam.bearing * DEG;
      const head = new THREE.Group();
      head.position.set(0, -0.09, -0.14);
      head.rotation.x = -Math.atan2(h - 0.6, 20);
      const eye = new Shape().rod(0.062, 0.3, '#eef1f1', 0, 0, -0.06, [HALF, 0, 0]).box(0.15, 0.016, 0.38, '#cfd5d7', 0, 0.075, -0.08).rod(0.056, 0.012, '#111417', 0, 0, -0.215, [HALF, 0, 0]).rod(0.026, 0.02, '#1c2a4a', 0, 0, -0.222, [HALF, 0, 0]);
      for (let i = 0; i < 10; i++) eye.ball(0.0055, '#5a1614', Math.cos(i * 0.628) * 0.043, Math.sin(i * 0.628) * 0.043, -0.222);
      head.add(made(eye));
      const lamp = new Lamp(0.012, 0, -0.055, -0.2);
      head.add(lamp.mesh);
      neck.add(made(new Shape().box(0.05, 0.05, 0.16, '#cfd5d7', 0, -0.03, -0.07)), head);
      const wedge = new THREE.Mesh(sector(), new THREE.MeshBasicMaterial({ color: '#36cfc0', vertexColors: true, transparent: true, depthWrite: false, side: THREE.DoubleSide, toneMapped: false }));
      wedge.position.y = 0.2 - h + 0.06;
      wedge.renderOrder = 7;
      wedge.visible = false;
      neck.add(wedge);
      const target = new THREE.Mesh(new THREE.CylinderGeometry(0.5, 0.5, h + 0.5, 8), this.hidden);
      target.position.y = (h + 0.5) / 2;
      target.userData.cameraId = cam.id;
      this.targets.push(target);
      root.add(neck, target);
      this.cameras.add(root);
      return { cam, root, neck, head, lamp, wedge };
    });
  }

  /** Green where a camera sees a person, red where none does. */
  private paintOverlay(): void {
    if (!this.cams || this.overlayFor === this.cams) return;
    this.overlayFor = this.cams;
    const { cells } = coverage(this.cams, this.layout);
    const xs = cells.map((p) => p.x);
    const zs = cells.map((p) => p.z);
    const [x0, z0] = [Math.min(...xs), Math.min(...zs)];
    const [nx, nz] = [Math.round((Math.max(...xs) - x0) / CELL) + 1, Math.round((Math.max(...zs) - z0) / CELL) + 1];
    const canvas = document.createElement('canvas');
    const px = 12;
    [canvas.width, canvas.height] = [nx * px, nz * px];
    const ctx = canvas.getContext('2d')!;
    for (const p of cells) {
      const [i, k] = [Math.round((p.x - x0) / CELL), Math.round((p.z - z0) / CELL)];
      ctx.fillStyle = p.seen > 1 ? 'rgba(20,190,170,.62)' : p.seen ? 'rgba(20,190,170,.38)' : 'rgba(225,50,40,.5)';
      ctx.fillRect(i * px, k * px, px, px);
      // Stripes, so that nobody has to tell the colours apart.
      if (!p.seen) {
        ctx.strokeStyle = 'rgba(255,235,230,.85)';
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        ctx.moveTo(i * px, (k + 1) * px);
        ctx.lineTo((i + 1) * px, k * px);
        ctx.stroke();
      }
    }
    this.overlay.material.map?.dispose();
    const map = new THREE.CanvasTexture(canvas);
    map.colorSpace = THREE.SRGBColorSpace;
    map.magFilter = THREE.LinearFilter;
    this.overlay.material.map = map;
    this.overlay.material.needsUpdate = true;
    this.overlay.scale.set(nx * CELL, 1, nz * CELL);
    this.overlay.position.set(x0 + ((nx - 1) * CELL) / 2, 0.16, z0 + ((nz - 1) * CELL) / 2);
  }

  /* The washing machine */

  private buildWasher(w: number): THREE.Mesh {
    const s = new Shape();
    const half = w / 2;
    for (const z of [-0.34, 0.34]) s.box(w + 0.3, 0.07, 0.06, '#e0682a', 0, 0.24, z);
    for (const x of [-half - 0.1, half + 0.1]) {
      s.box(0.12, 0.2, 0.86, '#2f363b', x, 0.2, 0);
      for (const z of [-0.32, 0.32]) s.rod(0.07, 0.07, '#17191c', x * 0.985, 0.09, z, [0, 0, HALF]).rod(0.035, 0.08, '#b9c2c5', x * 0.985, 0.09, z, [0, 0, HALF]);
      s.box(0.05, 0.09, 1.02, '#17191c', x, 0.13, 0);
    }
    s.box(0.5, 0.17, 0.42, '#eceff0', -half * 0.5, 0.36, 0).box(0.42, 0.02, 0.36, '#1d3566', -half * 0.5, 0.455, 0).box(0.26, 0.15, 0.3, '#2f363b', half * 0.55, 0.35, 0);
    // The water pipe with its nozzles in front of the brush.
    s.rod(0.022, w * 0.96, '#2566a8', 0, 0.2, 0.26, [0, 0, HALF]);
    for (let i = 0; i < 9; i++) s.rod(0.012, 0.05, '#b9c2c5', -half * 0.88 + (i * w * 0.88) / 8, 0.165, 0.26);
    s.hose([[half * 0.55, 0.42, 0.1], [half * 0.8, 0.62, 0.3], [half + 0.25, 0.3, 0.6], [half + 0.35, -0.6, 0.9]], 0.02, '#2566a8');
    // Its own camera, on a mast, looks along the glass in front of it.
    s.rod(0.016, 0.85, '#9aa3a8', 0, 0.68, -0.34).box(0.09, 0.08, 0.17, '#eef1f1', 0, 1.12, -0.3).rod(0.03, 0.02, '#111417', 0, 1.12, -0.21, [HALF, 0, 0]);
    this.tilting.add(made(s), this.warner.mesh);
    const roller = new Shape().rod(0.05, w, '#b9c2c5', 0, 0, 0, [0, 0, HALF]);
    const rounds = Math.round(w * 9);
    for (let i = 0; i < rounds; i++) {
      const [x, a] = [-half + 0.06 + (i * (w - 0.12)) / (rounds - 1), i * 0.7];
      for (let k = 0; k < 4; k++) roller.box(0.05, 0.075, 0.03, k % 2 ? '#2a7fd1' : '#f1f3f2', x, Math.cos(a + k * HALF) * 0.08, Math.sin(a + k * HALF) * 0.08, [a + k * HALF, 0, 0]);
    }
    const brush = made(roller);
    brush.position.y = 0.13;
    this.tilting.add(brush);
    return brush;
  }

  private moveWasher(c: Controls, now: number, step: number): boolean {
    const at = washerAt(c, now);
    const row = at && this.layout.rows.find((r) => r.id === at.row);
    this.washer.visible = !!row;
    if (!row) return false;
    const held = !!c.wash?.held;
    const block = c.wash?.held ? c.troubles.find((x) => x.id === c.wash!.held!.by) : washHit(c)?.trouble;
    const wall = block?.target === row.id ? alongOf(row, troubleSpot(block, this.layout)) - STOPS_BEFORE : Infinity;
    const spot = toGround(row.center, row.turn, 0, Math.min(wall, (at.share - 0.5) * (row.length - 1)));
    this.washer.position.set(spot.x, row.height, spot.z);
    this.washer.rotation.y = -THREE.MathUtils.degToRad(row.turn);
    this.tilting.rotation.z = -(this.angles[row.id] ?? 0);
    this.drops.visible = !held;
    const blink = Math.floor(now / 350) % 2 === 0;
    this.warner.set(held ? '#ff3b2e' : '#ffb020', held ? (blink ? 5 : 0.3) : 1.6);
    if (!held) {
      this.brush.rotation.x += step * 9;
      const w = this.layout.tracker.width;
      blow(this.drops, now / 1000, (i, k) => [((i * 0.618) % 1 - 0.5) * w * 0.94, 0.16 + 0.5 * k * (1 - k) - k * 0.12, 0.26 + k * (0.25 + (i % 5) * 0.09)]);
    }
    return true;
  }

  /* Visitors */

  private moveWalkers(c: Controls, now: number, t: number): boolean {
    const list = walkersAt(c, this.layout, now);
    for (const [id, figure] of this.walkers) {
      if (list.some((w) => w.visit.id === id)) continue;
      discard(figure.body);
      this.walkers.delete(id);
    }
    for (const w of list) {
      let figure = this.walkers.get(w.visit.id);
      if (!figure) {
        figure = figureOf(w.as);
        const label = document.createElement('div');
        label.className = 'trouble-label';
        label.textContent = say(WALK_NAMES[w.as]);
        const tag = new CSS2DObject(label);
        tag.position.y = TALL[w.as] * 2 + 0.5;
        figure.body.add(tag);
        this.walkers.set(w.visit.id, figure);
        this.doings.add(figure.body);
      }
      figure.step(t, w.moving);
      figure.body.position.x = w.x;
      figure.body.position.z = w.z;
      figure.body.rotation.y = -w.bearing * DEG;
    }
    return list.length > 0;
  }

  /* What gets in the way */

  private placeTroubles(list: Trouble[]): void {
    for (const [id, { root, target }] of this.troubles) {
      if (list.some((t) => t.id === id)) continue;
      discard(root);
      this.targets.splice(this.targets.indexOf(target), 1);
      this.troubles.delete(id);
    }
    for (const t of list) {
      if (!this.troubles.has(t.id)) this.addTrouble(t);
      const { label } = this.troubles.get(t.id)!;
      label.textContent = say(KINDS[t.kind].label);
      label.classList.toggle('is-new', t.found === null);
    }
    // Cameras come and go with their targets, so these are put back at the end of the list.
    for (const { target } of this.troubles.values()) if (!this.targets.includes(target)) this.targets.push(target);
    this.tiltTroubles();
  }

  private addTrouble(t: Trouble): void {
    const spot = troubleSpot(t, this.layout);
    const root = new THREE.Group();
    let figure: Figure | undefined;
    let tilts = false;
    let high = 0.6;
    if (spot) {
      const row = this.layout.rows.find((r) => r.id === t.target);
      const half = this.layout.tracker.width / 2;
      // First around, then over: a branch leans together with its row.
      root.rotation.order = 'YXZ';
      if (row && sortOf(t) === 'wash') root.rotation.y = -THREE.MathUtils.degToRad(row.turn);
      root.position.set(spot.x, spot.y, spot.z);
      switch (t.kind) {
        case 'branch': {
          const mesh = branch();
          mesh.position.y = 0.1;
          mesh.rotation.y = 0.5;
          root.add(mesh);
          tilts = true;
          break;
        }
        case 'tool': {
          const mesh = ladder(row!.height);
          mesh.position.set(-half - 0.45, 0, 0);
          root.position.y = 0;
          root.add(mesh);
          high = row!.height + 0.9;
          break;
        }
        case 'person':
          figure = person('#d98a1f', true);
          root.position.y = 0;
          figure.body.position.x = half * 0.92;
          root.add(figure.body);
          high = 2.2;
          break;
        case 'cut': {
          const s = new Shape();
          for (const side of [-1, 1]) {
            s.hose([[0, -0.02, side * 0.5], [0.05, 0.03, side * 0.28], [0.12 * side, 0.17, side * 0.13]], 0.02, '#8c2720');
            for (let i = 0; i < 5; i++) s.rod(0.003, 0.09, '#d08a3c', 0.12 * side + Math.cos(i) * 0.012, 0.21, side * 0.11 + Math.sin(i) * 0.012, [0.2 * Math.sin(i), 0, 0.2 * Math.cos(i)]);
          }
          root.add(made(s));
          break;
        }
        case 'fuse':
          root.add(made(new Shape().ball(0.09, '#1c1815', 0.12, 0.02, 0.1, [1.2, 1.4, 0.35]).box(0.07, 0.03, 0.03, '#d9c9a8', 0.2, -1.36, 0.16)));
          break;
        case 'clog':
          root.add(made(new Shape().ball(0.075, '#5a4630', -0.2, -0.24, 0, [1.7, 1, 1]).ball(0.045, '#6d7a3a', -0.28, -0.2, 0.03).ball(0.04, '#7d6a4c', -0.12, -0.2, -0.03)));
          break;
        case 'stuck':
          root.add(made(new Shape().ball(0.055, '#8b8a86', 0.05, 0.12, 0.05, [1.2, 0.85, 1]).ring(0.09, 0.012, '#c8201a', 0, 0.1, 0, [HALF, 0, 0])));
          break;
        case 'dirty':
          root.add(made(new Shape().ball(0.09, '#6b5540', 0.02, 0.08, 0.07, [1.2, 0.8, 0.35]).ball(0.06, '#7d6850', -0.05, -0.04, 0.07, [1, 1.2, 0.35]).ball(0.03, '#efeee6', 0.03, 0.14, 0.09)));
          break;
        case 'loose':
          root.add(made(new Shape().hose([[0.05, 0.05, 0.05], [0.24, 0, 0.12], [0.3, -0.35, 0.16], [0.2, -0.6, 0.14]], 0.011, '#17191c').rod(0.02, 0.07, '#3b4247', 0.19, -0.65, 0.14).rod(0.007, 0.03, '#d9b24a', 0.185, -0.7, 0.14)));
          break;
        default:
          break;
      }
    }
    const label = document.createElement('div');
    label.className = 'trouble-label';
    const tag = new CSS2DObject(label);
    tag.position.y = high + 0.35;
    const target = new THREE.Mesh(new THREE.SphereGeometry(0.7, 8, 6), this.hidden);
    target.position.y = high / 2;
    target.userData.troubleId = t.id;
    this.targets.push(target);
    root.add(tag, target);
    this.doings.add(root);
    this.troubles.set(t.id, { root, label, figure, target, tilts });
  }

  private tiltTroubles(): void {
    for (const t of this.controls?.troubles ?? []) {
      const part = this.troubles.get(t.id);
      const row = part?.tilts && this.layout.rows.find((r) => r.id === t.target);
      if (!part || !row) continue;
      const { y, z, x } = panelSpot(row, t.spot, this.layout.tracker.width);
      part.root.position.set(x, y, z);
      part.root.rotation.z = -(this.angles[row.id] ?? 0);
    }
  }
}

const alongOf = (row: PanelRow, at: { x: number; z: number } | null): number => (at ? toRowAxes(row.center, row.turn, at.x, at.z).v : Infinity);

/** The piece of ground in front of a camera, fading with the distance. */
function sector(): THREE.BufferGeometry {
  const parts = 24;
  const [pos, col, index]: number[][] = [[0, 0, 0], [1, 1, 1, 0.2], []];
  for (let i = 0; i <= parts; i++) {
    const a = ((i / parts - 0.5) * CAM_VIEW * Math.PI) / 180;
    pos.push(Math.sin(a) * CAM_REACH, 0, -Math.cos(a) * CAM_REACH);
    col.push(1, 1, 1, 0.03);
    if (i) index.push(0, i, i + 1);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 4));
  g.setIndex(index);
  return g;
}

function spray(count: number): THREE.Points {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(count * 3), 3));
  const points = new THREE.Points(g, new THREE.PointsMaterial({ color: '#dff1ff', size: 0.035, transparent: true, opacity: 0.85, depthWrite: false }));
  points.frustumCulled = false;
  return points;
}

/** Every drop flies its own way again and again; `k` goes from 0 to 1 on each flight. */
function blow(points: THREE.Points, t: number, way: (i: number, k: number) => [number, number, number]): void {
  const at = points.geometry.getAttribute('position') as THREE.BufferAttribute;
  for (let i = 0; i < at.count; i++) at.setXYZ(i, ...way(i, (t * 1.7 + i * 0.381) % 1));
  at.needsUpdate = true;
}

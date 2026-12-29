import * as THREE from 'three';
import { CSS2DObject } from 'three/addons/renderers/CSS2DRenderer.js';
import { OWN_SENSORS, unheard, waterNow, type Controls } from '../../data/control';
import { equipmentOf, lengthOf, type Equipment, type Spot } from '../../data/equipment';
import type { Flow } from '../../data/powerFlow';
import { sensorsOf, valueAt } from '../../data/sensors';
import { cutAt, sortOf } from '../../data/trouble';
import { COLORS, STATUS_COLORS } from '../../maps/layerSync';
import { say } from '../../i18n/language';
import type { SiteLayout, TelemetryFrame } from '../../types/platform';
import { FlowLines, Lamp, made, metal, paint, runs, Screen, Shape, type Stream } from '../kit';

const DARK = '#2a2f33';
const GREY = '#8f989e';
const LIGHT = '#d9dedf';
const BLUE = '#2566a8';
const BRASS = '#b08a3c';
const HALF = Math.PI / 2;

/** Colours of the moving light. */
export const FLOW_COLORS = { solar: '#ffc23d', battery: '#58d38c', pump: '#ff9a4d', grid: '#c79bff', water: '#3fb4ff', message: '#7ef0e2', broken: '#ff5a4d' };

/** Everything between the panels, the machines and the beds: cables, pipes, valves and their sensors. */
export class MachineBuilder {
  readonly group = new THREE.Group();
  readonly targets: THREE.Mesh[] = [];
  private readonly wires = new THREE.Group();
  private readonly pipes = new THREE.Group();
  private readonly ownSensors = new THREE.Group();
  private readonly places: Equipment;
  private readonly power: FlowLines;
  private readonly water: FlowLines;
  private readonly messages: FlowLines;
  private readonly senders: string[];
  private readonly own: { id: string; lamp: Lamp; tag: CSS2DObject; label: HTMLDivElement; at: THREE.Vector3; shown: string }[] = [];
  private readonly valves: { zone: string; lamp: Lamp; handle: THREE.Object3D }[] = [];
  private fuses: THREE.InstancedMesh | null = null;
  private readonly screens = new Map<string, Screen>();
  private readonly needle = new THREE.Group();
  private readonly wheel = new THREE.Group();
  private readonly bars: Lamp[] = [];
  private readonly flood: THREE.Mesh;
  private readonly marker: THREE.Mesh;
  private readonly waterLines: { zone: string; feed: boolean }[] = [];
  private spin = 0;
  /** Metres of pipe up to each valve. */
  private readonly feeds: Record<string, number> = {};

  constructor(private readonly layout: SiteLayout) {
    const e = (this.places = equipmentOf(layout));
    this.group.add(this.wires, this.pipes, this.ownSensors);

    /* Cables: red and black for every row, thicker ones between the machines. */
    const rows = e.cables.map((x) => x.points);
    const thick = [e.toBattery, e.toPump, e.toGrid];
    this.wires.add(runs(rows, 0.017, '#8c2720', -0.02), runs(rows, 0.017, '#17191c', 0.02), runs(thick, 0.032, '#1c1f22'));
    this.power = new FlowLines([...rows, ...thick], 0.11);
    this.wires.add(this.power.group);
    this.addFuses();
    this.addCombiner(e);
    this.addBattery(e.battery);
    this.addBox(e.box);
    this.addPole(e.pole);

    /* Pipes: one blue main, and thinner ones to the beds. */
    this.pipes.add(runs(e.water.map((w) => w.feed), 0.055, BLUE), runs(e.water.flatMap((w) => w.spread), 0.03, '#1b2a3a'));
    const lines: Spot[][] = [];
    for (const w of e.water) {
      lines.push(w.feed);
      this.feeds[w.zone] = lengthOf(w.feed);
      this.waterLines.push({ zone: w.zone, feed: true });
      for (const way of w.spread) {
        lines.push(way);
        this.waterLines.push({ zone: w.zone, feed: false });
      }
    }
    this.water = new FlowLines(lines, 0.17);
    this.pipes.add(this.water.group);
    this.addPump(e.pump);
    for (const w of e.water) this.addValve(w.zone, w.valve);

    /* Sensors of the machines, and the messages of all sensors. */
    this.addOwnSensors(e);
    const from = [
      ...layout.sensors.map((s) => ({ id: s.id, at: { ...s.position, y: s.kind === 'weather' ? 4.4 : 1.9 } })),
      ...Object.entries(e.own).map(([id, p]) => ({ id, at: { x: p.x, y: p.y + 0.5, z: p.z } })),
    ];
    this.senders = from.map((s) => s.id);
    this.messages = new FlowLines(from.map((s) => arc(s.at, { ...e.box, y: 2.45 })), 0.13);
    this.ownSensors.add(this.messages.group);

    const { boundary: b } = layout.site;
    this.flood = new THREE.Mesh(
      new THREE.PlaneGeometry(b.maxX - b.minX, b.maxZ - b.minZ).rotateX(-HALF),
      new THREE.MeshStandardMaterial({ color: '#7d7258', roughness: 0.14, metalness: 0.1, transparent: true, opacity: 0.66 }),
    );
    this.flood.position.set((b.minX + b.maxX) / 2, 0, (b.minZ + b.maxZ) / 2);
    this.flood.visible = false;
    this.marker = new THREE.Mesh(new THREE.RingGeometry(0.55, 0.68, 40).rotateX(-HALF), new THREE.MeshBasicMaterial({ color: COLORS.select, toneMapped: false }));
    this.marker.visible = false;
    this.group.add(this.flood, this.marker);
  }

  /* What it looks like now */

  /** Returns true when something changed on screen. */
  update(c: Controls, frame: TelemetryFrame, flow: Flow, charge: number | null, now: string): boolean {
    const { layout } = this;
    const { cables } = this.places;
    let changed = false;
    const most = Math.max(1, ...layout.rows.map((r) => r.ratedKw));
    const color = new THREE.Color();
    cables.forEach(({ row, points }, i) => {
      const kw = frame.rowKw[row] ?? 0;
      const broken = c.troubles.find((t) => t.target === row && sortOf(t) === 'wire');
      const look: Stream | null = broken
        ? { color: FLOW_COLORS.broken, speed: 0, gap: 1, tail: 1, strength: 0.75, base: 0.8, until: broken.kind === 'cut' ? cutAt(broken.spot, points) : lengthOf(points.slice(0, 2)) * 0.45 }
        : streamOf(FLOW_COLORS.solar, kw / most);
      changed = this.power.set(i, look) || changed;
      color.set(broken ? '#ff3b2e' : kw > 0.01 ? '#48d06a' : '#3a4045');
      this.fuses?.setColorAt(i, color);
    });
    if (this.fuses?.instanceColor) this.fuses.instanceColor.needsUpdate = changed;
    const n = cables.length;
    const full = Math.max(1, layout.rows.reduce((s, r) => s + r.ratedKw, 0));
    const { flow: litres, pressure, beds } = waterNow(c, layout, now);
    changed = this.power.set(n, flow.battery ? streamOf(FLOW_COLORS.battery, Math.abs(flow.battery) / full, flow.battery < 0) : null) || changed;
    changed = this.power.set(n + 1, c.pump ? streamOf(FLOW_COLORS.pump, 0.4) : null) || changed;
    const grid = flow.toGrid - flow.fromGrid;
    changed = this.power.set(n + 2, Math.abs(grid) > 0.05 ? streamOf(FLOW_COLORS.grid, Math.abs(grid) / full, grid < 0) : null) || changed;

    const open = (zone: string) => (c.pump?.zones[zone] ?? '') > now;
    this.waterLines.forEach(({ zone, feed }, i) => {
      const trouble = c.troubles.find((t) => t.target === zone && sortOf(t) === 'water');
      const l = beds[zone] ?? 0;
      let look: Stream | null = null;
      if (open(zone) && (l || feed)) {
        // Water stands still in front of a blockage, and hardly any comes after a leak.
        look = !l ? { color: FLOW_COLORS.broken, speed: 0, gap: 1, tail: 1, strength: 0.8, base: 0.8, from: this.feeds[zone] - 2.6 }
          : { color: FLOW_COLORS.water, speed: feed ? 3.2 : 2, gap: 4, tail: 2.6, strength: trouble && !feed ? 0.25 : 0.95, base: 0.35 };
      }
      changed = this.water.set(i, look) || changed;
    });
    for (const { zone, lamp, handle } of this.valves) {
      const trouble = c.troubles.find((t) => t.target === zone && sortOf(t) === 'water' && t.found);
      lamp.set(trouble ? '#ff3b2e' : open(zone) ? '#3fb4ff' : c.closed.includes(zone) ? '#e59a12' : '#48d06a', 1.3);
      handle.rotation.y = c.closed.includes(zone) ? 0 : HALF;
    }
    this.spin = litres ? 7 : 0;
    this.needle.rotation.z = 2.2 - Math.min(1, (unheard(c, OWN_SENSORS.pressure) ? 0 : pressure) / 4) * 4.4;

    const kept = charge === null ? 0 : charge;
    this.bars.forEach((bar, i) => bar.set(charge !== null && kept > (i + 0.2) / this.bars.length ? '#48d06a' : '#2b3135', charge !== null && kept > (i + 0.2) / this.bars.length ? 1.4 : 0));

    changed = this.showSensors(c, frame, now) || changed;
    this.senders.forEach((id, i) => {
      const silent = unheard(c, id) || !sensorsOf(layout).find((s) => s.id === id)?.works;
      const asked = c.got[id] !== undefined && Date.parse(now) - Date.parse(c.got[id]) < 4000;
      const far = 6 + (i % 5) * 2.2;
      changed = this.messages.set(i, silent ? null : asked
        ? { color: '#ffffff', speed: 34, gap: 9, tail: 4, strength: 1, base: 0.3 }
        : { color: FLOW_COLORS.message, speed: 9, gap: far * 4, tail: 2.4, strength: 0.9, base: 0.05 }) || changed;
    });

    const deep = c.readings.level / 100;
    if (this.flood.visible !== deep > 0 || Math.abs(this.flood.position.y - deep) > 0.001) {
      this.flood.visible = deep > 0;
      this.flood.position.y = Math.max(0.03, deep);
      changed = true;
    }
    return changed;
  }

  private showSensors(c: Controls, frame: TelemetryFrame, now: string): boolean {
    let changed = false;
    const all = sensorsOf(this.layout);
    for (const part of this.own) {
      const sensor = all.find((s) => s.id === part.id)!;
      const off = c.sensorsOff.includes(part.id);
      const silent = unheard(c, part.id);
      const trouble = c.troubles.find((t) => t.target === part.id);
      // The meter shows what the field in view makes at that hour.
      const value = part.id === OWN_SENSORS.power && !trouble ? frame.powerKw : valueAt(sensor, now, c, this.layout);
      const text = off ? 'Off' : silent && trouble?.kind !== 'wrong' ? 'Broken' : `${value.toFixed(sensor.digits)} ${sensor.unit}`;
      const color = off ? '#6b757d' : trouble ? STATUS_COLORS.offline : STATUS_COLORS.nominal;
      const key = `${text}${color}`;
      if (key !== part.shown) {
        part.shown = key;
        part.lamp.set(color, off ? 0.1 : 1.6);
        part.label.textContent = say(text);
        part.label.style.setProperty('--status', color);
        changed = true;
      }
      const screen = this.screens.get(part.id);
      if (screen?.set(value.toFixed(sensor.digits), sensor.unit, !off && !(silent && trouble?.kind !== 'wrong'))) changed = true;
    }
    return changed;
  }

  /** Moves the light; returns true while something moves. */
  animate(seconds: number, step: number, camera: THREE.Vector3, width: number, height: number): boolean {
    for (const lines of [this.power, this.water, this.messages]) lines.at(seconds, width, height);
    for (const part of this.own) part.tag.visible = this.ownSensors.visible && part.at.distanceTo(camera) < 34;
    if (this.spin && this.pipes.visible) this.wheel.rotation.z -= this.spin * step;
    return (this.wires.visible && this.power.moves) || (this.pipes.visible && this.water.moves) || (this.ownSensors.visible && this.messages.moves);
  }

  setLayers(wires: boolean, pipes: boolean, sensors: boolean, messages: boolean): void {
    this.wires.visible = wires;
    this.pipes.visible = pipes;
    this.ownSensors.visible = sensors;
    this.messages.group.visible = messages;
  }

  /** The light is there for people; a camera on the land does not see it. */
  setGlow(on: boolean): void {
    this.power.group.visible = this.water.group.visible = on;
  }

  setSelected(id: string | null): void {
    const part = this.own.find((p) => p.id === id);
    this.marker.visible = !!part;
    if (part) this.marker.position.set(part.at.x, 0.06, part.at.z);
  }

  /* Models */

  private addFuses(): void {
    const { cables } = this.places;
    if (!cables.length) return;
    const box = new Shape().box(0.26, 0.36, 0.15, LIGHT, 0, 1.4, 0).box(0.2, 0.26, 0.02, '#b9c2c5', 0, 1.4, 0.08).rod(0.018, 0.1, DARK, 0, 1.18, 0).rod(0.03, 1.4, GREY, 0, 0.7, -0.05).build();
    const boxes = new THREE.InstancedMesh(box, paint, cables.length);
    const lamps = new THREE.InstancedMesh(new THREE.SphereGeometry(0.032, 10, 8), new THREE.MeshBasicMaterial({ toneMapped: false }), cables.length);
    const m = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    cables.forEach(({ points: [top] }, i) => {
      const out = top.z < 0 ? 1 : -1;
      q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), out > 0 ? 0 : Math.PI);
      boxes.setMatrixAt(i, m.compose(new THREE.Vector3(top.x + 0.12, 0, top.z), q, new THREE.Vector3(1, 1, 1)));
      lamps.setMatrixAt(i, m.makeTranslation(top.x + 0.12, 1.5, top.z + out * 0.1));
      lamps.setColorAt(i, new THREE.Color('#3a4045'));
    });
    boxes.castShadow = boxes.receiveShadow = true;
    this.fuses = lamps;
    this.wires.add(boxes, lamps);
  }

  /** Where the cables of all rows come together, on the north wall of the cabin. */
  private addCombiner({ cabin }: Equipment): void {
    const s = new Shape();
    for (const x of [-0.75, 0.15, 1.05]) {
      s.box(0.78, 0.6, 0.2, LIGHT, x, 1.62, 0).box(0.68, 0.5, 0.02, '#c7ced1', x, 1.62, -0.105).box(0.05, 0.14, 0.03, DARK, x + 0.27, 1.62, -0.13);
      s.add(new THREE.ConeGeometry(0.07, 0.12, 3), '#f2b21c', x - 0.12, 1.72, -0.12, [HALF, Math.PI, 0]);
      for (let i = 0; i < 5; i++) s.rod(0.022, 0.1, DARK, x - 0.28 + i * 0.14, 1.28, 0);
    }
    s.box(2.9, 0.07, 0.14, GREY, 0.15, 1.2, 0.02);
    const mesh = made(s);
    mesh.position.set(cabin.x, 0, cabin.z - 3.2);
    this.wires.add(mesh);
  }

  private addBattery(at: Spot): void {
    const s = new Shape().box(1.3, 0.12, 0.8, '#a9a69d', 0, 0.06, 0).box(1.1, 1.45, 0.6, '#e6e9ea', 0, 0.86, 0).box(0.52, 1.3, 0.03, '#d3d8da', -0.27, 0.86, 0.31).box(0.52, 1.3, 0.03, '#d3d8da', 0.27, 0.86, 0.31);
    for (let i = 0; i < 6; i++) for (const x of [-0.27, 0.27]) s.box(0.36, 0.018, 0.02, '#8d979c', x, 0.36 + i * 0.045, 0.33);
    s.box(0.03, 0.2, 0.05, DARK, -0.05, 0.95, 0.34).box(0.03, 0.2, 0.05, DARK, 0.05, 0.95, 0.34).box(1.16, 0.05, 0.68, '#c2c9cc', 0, 1.61, 0);
    s.add(new THREE.ConeGeometry(0.08, 0.14, 3), '#f2b21c', -0.27, 1.34, 0.335, [HALF, Math.PI, 0]);
    const mesh = made(s);
    mesh.position.set(at.x, 0, at.z);
    for (let i = 0; i < 5; i++) {
      const lamp = new Lamp(0.024, 0.13 + i * 0.07, 1.36, 0.33);
      this.bars.push(lamp);
      mesh.add(lamp.mesh);
    }
    this.wires.add(mesh);
  }

  /** The box that gets all messages and switches everything. */
  private addBox(at: Spot): void {
    const s = new Shape().rod(0.05, 2, GREY, -0.3, 1, 0).rod(0.05, 2, GREY, 0.3, 1, 0).box(0.95, 0.75, 0.3, '#dfe4e5', 0, 1.5, 0).box(0.85, 0.65, 0.02, '#cdd4d6', 0, 1.5, 0.155).box(1.12, 0.05, 0.5, '#7d878d', 0, 1.93, 0.04, [0.12, 0, 0]);
    s.rod(0.012, 0.6, DARK, 0.42, 2.2, 0).ball(0.02, DARK, 0.42, 2.5, 0);
    s.rod(0.05, 0.05, '#f2c21c', 0.3, 1.32, 0.18, [HALF, 0, 0]).rod(0.036, 0.06, '#c8201a', 0.3, 1.32, 0.22, [HALF, 0, 0]);
    for (let i = 0; i < 4; i++) s.rod(0.02, 0.09, DARK, -0.25 + i * 0.16, 1.09, 0);
    const mesh = made(s);
    mesh.position.set(at.x, 0, at.z);
    const screen = new Screen(0.36, 0.22);
    screen.mesh.position.set(-0.16, 1.58, 0.17);
    screen.set('OK', 'Control box', true);
    const lamp = new Lamp(0.022, 0.3, 1.62, 0.17);
    lamp.set('#48d06a');
    mesh.add(screen.mesh, lamp.mesh);
    this.group.add(mesh);
  }

  /** The pole of the power company, with the wires that lead away. */
  private addPole(at: Spot): void {
    const s = new Shape().rod(0.16, 8.4, '#8a8578', 0, 4.2, 0, undefined, 0.11).box(1.9, 0.1, 0.1, '#5e6468', 0, 7.7, 0).box(0.36, 0.5, 0.2, LIGHT, 0, 1.5, 0.22).rod(0.02, 5.6, DARK, 0.1, 4.6, 0.12);
    for (const x of [-0.8, 0, 0.8]) {
      s.rod(0.045, 0.2, '#6b3b2a', x, 7.85, 0).ring(0.05, 0.016, '#7d4a36', x, 7.84, 0, [HALF, 0, 0]);
      const wire: [number, number, number][] = [];
      for (let i = 0; i <= 8; i++) wire.push([x, 7.96 - Math.sin((i / 8) * Math.PI) * 1.1, -i * 6]);
      s.hose(wire, 0.014, DARK);
    }
    s.rod(0.16, 8.4, '#8a8578', 0, 4.2, -48, undefined, 0.11).box(1.9, 0.1, 0.1, '#5e6468', 0, 7.7, -48);
    const mesh = made(s);
    mesh.position.set(at.x, 0, at.z);
    this.wires.add(mesh);
  }

  private addPump(at: Spot): void {
    const s = new Shape().box(1.5, 0.12, 0.7, '#a9a69d', 0.2, 0.06, 0).box(0.9, 0.05, 0.36, DARK, 0.32, 0.15, 0);
    // Motor with cooling ribs, and the pump house in front of it.
    s.rod(0.15, 0.52, '#1f5fa0', 0.42, 0.37, 0, [0, 0, HALF]);
    for (let i = 0; i < 9; i++) s.ring(0.155, 0.008, '#184d83', 0.22 + i * 0.05, 0.37, 0, [0, HALF, 0]);
    s.rod(0.14, 0.1, '#30363a', 0.72, 0.37, 0, [0, 0, HALF]).box(0.17, 0.11, 0.13, '#30363a', 0.42, 0.56, 0);
    s.rod(0.19, 0.14, '#27598c', 0.05, 0.35, 0, [0, 0, HALF]).ring(0.13, 0.05, '#27598c', 0.05, 0.35, 0, [0, HALF, 0]);
    for (const a of [0, 1, 2, 3]) s.rod(0.012, 0.18, GREY, 0.05, 0.35 + Math.sin(a * HALF + 0.8) * 0.16, Math.cos(a * HALF + 0.8) * 0.16, [0, 0, HALF]);
    const mesh = made(s);
    mesh.position.set(at.x, 0, at.z);
    // The filter keeps sand out of the drip holes.
    const filter = made(new Shape().rod(0.13, 0.46, '#1d2327', 0, 0.5, 0).ring(0.135, 0.018, '#c8201a', 0, 0.52, 0, [HALF, 0, 0]).rod(0.06, 0.12, '#c8201a', 0, 0.78, 0).rod(0.05, 0.25, '#1d2327', 0, 0.2, 0));
    filter.position.set(at.x + 1.05, 0, at.z);
    this.pipes.add(mesh, filter);
  }

  private addValve(zone: string, at: Spot): void {
    const group = new THREE.Group();
    group.position.set(at.x, 0, at.z);
    const s = new Shape().rod(0.04, 0.34, '#1b2a3a', -0.09, 0.2, 0).rod(0.04, 0.34, '#1b2a3a', 0.09, 0.2, 0).rod(0.045, 0.24, BRASS, 0, 0.36, 0, [0, 0, HALF]).ring(0.05, 0.014, BRASS, -0.12, 0.36, 0, [0, HALF, 0]).ring(0.05, 0.014, BRASS, 0.12, 0.36, 0, [0, HALF, 0]);
    s.rod(0.05, 0.1, '#1d2327', 0, 0.44, 0).box(0.12, 0.09, 0.1, '#1d2327', 0, 0.52, 0).hose([[0.05, 0.52, 0], [0.16, 0.5, 0.05], [0.2, 0.2, 0.08], [0.22, 0.02, 0.08]], 0.008, DARK).rod(0.02, 0.62, GREY, -0.24, 0.31, 0).box(0.24, 0.15, 0.015, '#f1f3f2', -0.24, 0.62, 0.02);
    const handle = made(new Shape().box(0.3, 0.02, 0.035, '#2a7fd1', 0.04, 0.6, 0).rod(0.02, 0.06, DARK, 0, 0.57, 0));
    const lamp = new Lamp(0.022, -0.24, 0.72, 0);
    group.add(made(s, metal), handle, lamp.mesh);
    this.valves.push({ zone, lamp, handle });
    this.pipes.add(group);
  }

  private addOwnSensors({ own }: Equipment): void {
    const hidden = new THREE.MeshBasicMaterial({ visible: false });
    for (const [id, at] of Object.entries(own)) {
      if (!sensorsOf(this.layout).some((s) => s.id === id)) continue;
      const group = new THREE.Group();
      group.position.set(at.x, at.y, at.z);
      group.rotation.y = (at.turn * Math.PI) / 180;
      const [mesh, height, lamp] = this.ownModel(id, group);
      group.add(mesh, lamp.mesh);
      const target = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.42, height + 0.3, 8), hidden);
      target.position.y = height / 2;
      target.userData.sensorId = id;
      this.targets.push(target);
      const label = document.createElement('div');
      label.className = 'sensor-label';
      const tag = new CSS2DObject(label);
      tag.position.y = height + 0.28;
      group.add(target, tag);
      this.own.push({ id, lamp, tag, label, at: new THREE.Vector3(at.x, at.y + 0.3, at.z), shown: '' });
      this.ownSensors.add(group);
    }
  }

  private screen(id: string, group: THREE.Group, w: number, h: number, x: number, y: number, z: number): void {
    const screen = new Screen(w, h);
    screen.mesh.position.set(x, y, z);
    this.screens.set(id, screen);
    group.add(screen.mesh);
  }

  private ownModel(id: string, group: THREE.Group): [mesh: THREE.Mesh, height: number, lamp: Lamp] {
    const s = new Shape();
    switch (id) {
      case OWN_SENSORS.level: {
        // A white pipe with slots: the water inside stands as high as on the field.
        s.rod(0.07, 1.3, '#eef1f1', 0, 0.65, 0).rod(0.075, 0.03, DARK, 0, 0.02, 0);
        for (let i = 0; i < 16; i++) s.box(0.05, 0.012, 0.02, '#5c666b', 0, 0.1 + i * 0.05, 0.066);
        s.box(0.2, 0.17, 0.16, '#dfe4e5', 0, 1.38, 0).rod(0.008, 0.26, DARK, 0.06, 1.58, 0);
        // The staff beside it, with a mark for every 10 cm.
        s.box(0.12, 1.1, 0.02, '#f6f6f2', 0.24, 0.55, 0).rod(0.02, 1.15, GREY, 0.24, 0.56, -0.03);
        for (let i = 0; i < 11; i++) s.box(i % 5 ? 0.05 : 0.1, 0.03, 0.006, i % 5 ? '#1c4f8a' : '#c8201a', 0.24 - (i % 5 ? 0.025 : 0), 0.04 + i * 0.1, 0.013);
        return [made(s), 1.7, new Lamp(0.026, -0.05, 1.42, 0.085)];
      }
      case OWN_SENSORS.salt: {
        s.rod(0.075, 0.3, '#5a646a', 0, 0, 0, [0, 0, HALF]).rod(0.04, 0.2, '#30363a', 0, 0.12, 0).box(0.3, 0.24, 0.12, '#2f6f8f', 0, 0.34, 0).rod(0.014, 0.14, '#d9b24a', -0.03, -0.02, 0).rod(0.014, 0.14, '#d9b24a', 0.03, -0.02, 0);
        this.screen(id, group, 0.2, 0.12, 0, 0.36, 0.064);
        return [made(s), 0.6, new Lamp(0.016, 0.11, 0.25, 0.065)];
      }
      case OWN_SENSORS.flow: {
        s.rod(0.09, 0.26, BRASS, 0, -0.24, 0, [0, 0, HALF]).ring(0.09, 0.02, BRASS, -0.12, -0.24, 0, [0, HALF, 0]).ring(0.09, 0.02, BRASS, 0.12, -0.24, 0, [0, HALF, 0]).rod(0.05, 0.24, BRASS, 0, -0.08, 0);
        s.rod(0.13, 0.08, '#23507a', 0, 0.12, 0, [HALF, 0, 0]).rod(0.115, 0.012, '#f2f4f3', 0, 0.12, 0.042, [HALF, 0, 0]);
        // A little wheel turns while water goes through.
        const blades = new Shape();
        for (let i = 0; i < 6; i++) blades.box(0.022, 0.05, 0.004, '#c8201a', Math.sin((i * Math.PI) / 3) * 0.03, Math.cos((i * Math.PI) / 3) * 0.03, 0, [0, 0, (-i * Math.PI) / 3]);
        this.wheel.add(made(blades, paint, false));
        this.wheel.position.set(0, 0.17, 0.052);
        group.add(this.wheel);
        this.screen(id, group, 0.13, 0.055, 0, 0.075, 0.051);
        return [made(s, metal), 0.35, new Lamp(0.014, 0.1, 0.24, 0.02)];
      }
      case OWN_SENSORS.pressure: {
        s.rod(0.025, 0.3, BRASS, 0, -0.1, 0).rod(0.13, 0.06, '#30363a', 0, 0.14, 0, [HALF, 0, 0]).rod(0.115, 0.012, '#f6f6f2', 0, 0.14, 0.032, [HALF, 0, 0]);
        for (let i = 0; i <= 8; i++) {
          const a = 2.2 - (i / 8) * 4.4;
          s.box(0.005, 0.022, 0.004, i > 5 ? '#c8201a' : DARK, -Math.sin(a) * 0.095, 0.14 + Math.cos(a) * 0.095, 0.039, [0, 0, a]);
        }
        this.needle.add(made(new Shape().box(0.008, 0.1, 0.004, '#c8201a', 0, 0.035, 0).ball(0.012, DARK), paint, false));
        this.needle.position.set(0, 0.14, 0.044);
        group.add(this.needle);
        return [made(s, metal), 0.38, new Lamp(0.014, 0.1, 0.27, 0.02)];
      }
      case OWN_SENSORS.power: {
        s.box(0.4, 0.55, 0.14, '#e6e9ea', 0, 0, 0).box(0.32, 0.2, 0.02, DARK, 0, 0.1, 0.075).box(0.32, 0.12, 0.02, '#c7ced1', 0, -0.16, 0.075);
        for (let i = 0; i < 4; i++) s.rod(0.012, 0.12, ['#8c2720', '#17191c', '#b08a3c', '#2566a8'][i], -0.12 + i * 0.08, -0.33, 0);
        this.screen(id, group, 0.28, 0.16, 0, 0.1, 0.087);
        return [made(s), 0.35, new Lamp(0.014, 0.13, -0.06, 0.08)];
      }
      default: {
        // Two small glasses: one is wiped clean every day, the other gets as dirty as the panels.
        s.rod(0.03, 0.6, GREY, 0, -0.32, 0).box(0.7, 0.04, 0.05, GREY, 0, 0, 0);
        s.box(0.28, 0.02, 0.22, '#1d3566', -0.18, 0.07, 0, [0.35, 0, 0]).box(0.28, 0.02, 0.22, '#7d745f', 0.18, 0.07, 0, [0.35, 0, 0]);
        s.box(0.16, 0.14, 0.1, LIGHT, 0, -0.1, 0.05).rod(0.008, 0.2, DARK, 0.05, 0.06, 0.05);
        return [made(s), 0.35, new Lamp(0.016, -0.04, -0.1, 0.105)];
      }
    }
  }
}

/** A line of light that is brighter and quicker the more there is. */
function streamOf(color: string, share: number, back = false): Stream | null {
  if (share <= 0.002) return null;
  const s = Math.min(1, share);
  return { color, speed: (1.6 + 5 * s) * (back ? -1 : 1), gap: 5, tail: 1.6 + 2 * s, strength: 0.55 + 0.45 * s, base: 0.16 + 0.24 * s };
}

/** The way of a message through the air. */
function arc(from: Spot, to: Spot): Spot[] {
  const far = Math.hypot(to.x - from.x, to.z - from.z);
  const rise = Math.min(9, 1.2 + far * 0.13);
  return Array.from({ length: 21 }, (_, i) => {
    const t = i / 20;
    return { x: from.x + (to.x - from.x) * t, y: from.y + (to.y - from.y) * t + 4 * t * (1 - t) * rise, z: from.z + (to.z - from.z) * t };
  });
}

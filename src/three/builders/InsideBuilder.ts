import * as THREE from 'three';
import { CSS2DObject } from 'three/addons/renderers/CSS2DRenderer.js';
import { OWN_SENSORS, unheard, type Controls } from '../../data/control';
import { equipmentOf } from '../../data/equipment';
import { sensorsOf, valueAt, type FieldSensor } from '../../data/sensors';
import { say } from '../../i18n/language';
import type { SiteLayout, TelemetryFrame } from '../../types/platform';
import { discard, Shape } from '../kit';

/** Size of the cut in the ground, and how far beside the mast it lies, in metres. */
const [WIDE, DEEP, LONG, ASIDE] = [0.92, 0.62, 0.62, 0.42];
/** Depths at which the probe measures. */
const DEPTHS = [0.1, 0.25, 0.4];
const SIGNAL = ['', 'Weak signal', 'Good signal', 'Strong signal'];

/** Shows one sensor from the inside: the probe under the ground, and what each part does. */
export class InsideBuilder {
  readonly group = new THREE.Group();
  private open: { sensor: FieldSensor; reading: HTMLElement; wet: THREE.Mesh[] } | null = null;
  private readonly tags: CSS2DObject[] = [];

  constructor(private readonly layout: SiteLayout) {}

  show(id: string | null, c: Controls | null, frame: TelemetryFrame | null): void {
    discard(this.group, false);
    this.tags.length = 0;
    this.open = null;
    const sensor = id === null ? undefined : sensorsOf(this.layout).find((s) => s.id === id);
    if (!sensor) return;
    const node = this.layout.sensors.find((s) => s.id === id);
    const own = equipmentOf(this.layout).own[sensor.id];
    this.group.position.set(node?.position.x ?? own?.x ?? 0, 0, node?.position.z ?? own?.z ?? 0);
    const wet: THREE.Mesh[] = [];
    if (sensor.sort === 'soil') this.dig(wet);
    const y = own?.y ?? 0;
    const reading = this.tag('', ...READ_AT[sensor.sort], y);
    for (const [text, x, h, z] of PARTS[sensor.sort] ?? []) this.tag(text, x, h, z, y);
    const power = sensor.battery === null ? 'Power from the cable' : `Battery ${sensor.battery}%`;
    this.tag(`${power}. ${SIGNAL[sensor.signal]}`, ...POWER_AT[sensor.sort], y);
    this.open = { sensor, reading, wet };
    if (c && frame) this.update(c, frame, new Date().toISOString());
  }

  update(c: Controls, frame: TelemetryFrame, now: string): void {
    if (!this.open) return;
    const { sensor, reading, wet } = this.open;
    const silent = unheard(c, sensor.id) || !sensor.works;
    // The same number as on its label: sun and weather belong to the time of the 3D view.
    const value = valueAt(sensor, now, c, this.layout);
    const said = frame.sensors[sensor.id]?.display ?? `${(sensor.id === OWN_SENSORS.power ? frame.powerKw : value).toFixed(sensor.digits)} ${sensor.unit}`;
    reading.textContent = say(silent ? 'Sends nothing now' : said);
    wet.forEach((ball, i) => {
      const m = ball.material as THREE.MeshBasicMaterial;
      m.opacity = silent ? 0.04 : Math.min(0.55, 0.1 + (value / 50) * (0.45 + i * 0.12));
    });
  }

  setVisible(on: boolean): void {
    this.group.visible = on;
    for (const t of this.tags) t.visible = on;
  }

  private tag(text: string, x: number, h: number, z: number, y = 0): HTMLElement {
    const el = document.createElement('div');
    el.className = text ? 'part-label' : 'part-label is-reading';
    el.textContent = text ? say(text) : '';
    const tag = new CSS2DObject(el);
    tag.center.set(0, 0.5);
    tag.position.set(x, y + h, z);
    this.tags.push(tag);
    this.group.add(tag);
    return el;
  }

  /** Cuts the ground open beside the mast. It is drawn over everything else, like an X-ray. */
  private dig(wet: THREE.Mesh[]): void {
    const pit = new THREE.Group();
    pit.position.x = ASIDE;
    const canvas = document.createElement('canvas');
    [canvas.width, canvas.height] = [512, 384];
    const ctx = canvas.getContext('2d')!;
    const layers: [number, string][] = [[0, '#4b3420'], [0.3, '#6a4a2e'], [0.62, '#8a6a48'], [0.86, '#a08763']];
    layers.forEach(([from, color], i) => {
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.moveTo(0, 384);
      for (let x = 0; x <= 512; x += 16) ctx.lineTo(x, from * 384 + (i ? Math.sin(x * 0.021 + i * 2) * 7 : 0));
      ctx.lineTo(512, 384);
      ctx.fill();
    });
    // Crumbs, small stones and fine roots.
    for (let i = 0; i < 1500; i++) {
      const [x, y] = [(i * 197.3) % 512, (i * 131.7) % 384];
      ctx.fillStyle = i % 9 ? `rgba(${i % 2 ? '30,18,8' : '190,160,120'},.28)` : 'rgba(205,195,175,.5)';
      ctx.fillRect(x, y, 1 + (i % 4), 1 + (i % 3));
    }
    ctx.strokeStyle = 'rgba(225,205,165,.55)';
    ctx.lineWidth = 1.3;
    for (let i = 0; i < 26; i++) {
      let [x, y] = [(i * 83) % 512, 0];
      ctx.beginPath();
      ctx.moveTo(x, y);
      for (let k = 0; k < 9; k++) ctx.lineTo((x += Math.sin(i * 3 + k * 1.7) * 10), (y += 13));
      ctx.stroke();
    }
    const map = new THREE.CanvasTexture(canvas);
    map.colorSpace = THREE.SRGBColorSpace;
    const wall = new THREE.MeshBasicMaterial({ map, side: THREE.BackSide, transparent: true });
    const floor = new THREE.MeshBasicMaterial({ color: '#8a7250', side: THREE.BackSide, transparent: true });
    const none = new THREE.MeshBasicMaterial({ visible: false });
    const box = new THREE.Mesh(new THREE.BoxGeometry(WIDE, DEEP, LONG), [wall, wall, none, floor, wall, wall]);
    box.position.y = -DEEP / 2 + 0.05;
    box.renderOrder = 900;
    box.onBeforeRender = (renderer) => renderer.clearDepth();
    const rim = new THREE.LineSegments(new THREE.EdgesGeometry(box.geometry), new THREE.LineBasicMaterial({ color: '#f3e6cf', transparent: true, opacity: 0.65 }));
    rim.position.copy(box.position);

    const steel = new Shape().rod(0.021, 0.5, '#e8ecec', 0, -0.2, 0).add(new THREE.ConeGeometry(0.021, 0.06, 18), '#b9c2c5', 0, -0.48, 0, [Math.PI, 0, 0]).rod(0.034, 0.07, '#23282b', 0, 0.06, 0);
    for (const d of DEPTHS) steel.rod(0.0245, 0.022, '#d08a3c', 0, -d + 0.014 + 0.05, 0).rod(0.0245, 0.022, '#d08a3c', 0, -d - 0.024 + 0.05, 0);
    steel.hose([[0, 0.09, 0], [-0.08, 0.13, 0], [-0.2, 0.05, 0], [-0.42, 0.07, 0]], 0.008, '#17191c');
    const light = new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true });
    const probe = new THREE.Mesh(steel.build(), light);
    const ruler = new Shape();
    for (let cm = 0; cm <= 50; cm += 5) ruler.box(cm % 10 ? 0.02 : 0.045, 0.004, 0.004, '#ffffff', WIDE / 2 - 0.03, 0.05 - cm / 100, -LONG / 2 + 0.01);
    const marks = new THREE.Mesh(ruler.build(), light.clone());
    pit.add(box, rim, probe, marks);
    for (const d of DEPTHS) {
      const ball = new THREE.Mesh(new THREE.SphereGeometry(0.1, 24, 16), new THREE.MeshBasicMaterial({ color: '#4fb8ff', transparent: true, depthWrite: false }));
      ball.position.y = 0.05 - d;
      ball.scale.y = 0.72;
      wet.push(ball);
      pit.add(ball);
    }
    pit.children.forEach((o, i) => (o.renderOrder = 900 + i));
    this.group.add(pit);
    DEPTHS.forEach((d) => this.tag(`${Math.round(d * 100)} cm deep`, ASIDE + 0.14, 0.05 - d, 0));
  }
}

type At = [x: number, y: number, z: number];
type Part = [text: string, ...at: At];

const READ_AT: Record<FieldSensor['sort'], At> = {
  soil: [0.3, 1.2, 0], light: [0.4, 1.75, 0], weather: [0.55, 3, 0], level: [0.35, 1.05, 0], salt: [0.24, 0.42, 0.06],
  flow: [0.22, 0.12, 0.05], pressure: [0.22, 0.14, 0.04], power: [0.3, 0.12, 0.09], dust: [0.45, 0.16, 0],
};
const POWER_AT: Record<FieldSensor['sort'], At> = {
  soil: [0.3, 1.55, 0], light: [0.4, 1.35, 0], weather: [0.4, 1.7, 0], level: [0.35, 1.42, 0], salt: [0.24, 0.26, 0.06],
  flow: [0.22, -0.02, 0.05], pressure: [0.22, 0, 0.04], power: [0.3, -0.1, 0.09], dust: [0.35, -0.1, 0],
};
/** What the other parts are for. */
const PARTS: Partial<Record<FieldSensor['sort'], Part[]>> = {
  soil: [['Copper rings feel how much water is in the soil', ASIDE + 0.5, -0.02, 0]],
  light: [['The white disc catches the light that the crop gets', 0.75, 2.15, 0]],
  weather: [['Wind speed and direction', 0.75, 4.7, 0], ['Air temperature, humidity and rain', 0.65, 3.8, 0]],
  level: [['The slots let water in, a float feels how deep it is', 0.35, 0.35, 0]],
  salt: [['Two metal pins in the water feel the salt', 0.24, -0.05, 0]],
  flow: [['The little wheel turns with the water', 0.22, 0.28, 0.05]],
  pressure: [['The needle shows how hard the water pushes', 0.22, 0.3, 0.04]],
  power: [['Counts what the panels make', 0.3, 0.34, 0.09]],
  dust: [['One glass is wiped clean, the other gets dusty', 0.45, 0.38, 0]],
};

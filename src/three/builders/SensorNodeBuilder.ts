import * as THREE from 'three';
import { CSS2DObject } from 'three/addons/renderers/CSS2DRenderer.js';
import { COLORS, STATUS_COLORS } from '../../maps/layerSync';
import type { SensorKind, SensorNode, SiteLayout, TelemetryFrame } from '../../types/platform';
import type { SceneAssets } from '../assets';
import type { MaterialSet } from '../materials';

const HEIGHT: Record<SensorKind, number> = { soil: 1.75, light: 2.2, weather: 4.6 };
/** Where the status light sits on each mast. */
const LAMP: Record<SensorKind, [y: number, z: number]> = {
  soil: [1.79, 0],
  light: [2.24, 0],
  weather: [2.06, 0],
};

interface SensorParts {
  sensor: SensorNode;
  light: THREE.MeshStandardMaterial;
  label: HTMLDivElement;
  shown: string;
}

/** Sensor stations with a status light that glows green, amber or red, and a floating reading. */
export class SensorNodeBuilder {
  readonly group = new THREE.Group();
  /** Generous invisible cylinders, so thin masts are easy to click. */
  readonly targets: THREE.Mesh[] = [];
  private readonly parts: SensorParts[] = [];
  private readonly marker: THREE.Mesh;

  constructor(layout: SiteLayout, assets: SceneAssets, materials: MaterialSet) {
    const hidden = new THREE.MeshBasicMaterial({ visible: false });
    const ring = new THREE.TorusGeometry(0.06, 0.022, 12, 28).rotateX(Math.PI / 2);

    for (const sensor of layout.sensors) {
      const height = HEIGHT[sensor.kind];
      const node = new THREE.Group();
      node.position.set(sensor.position.x, 0.05, sensor.position.z);

      const model = assets.models.get(`sensor_${sensor.kind}`)!;
      const station = new THREE.Mesh(model.geometry, materials.for(model));
      station.castShadow = true;
      station.receiveShadow = true;
      const light = new THREE.MeshStandardMaterial({ roughness: 0.4 });
      const lamp = new THREE.Mesh(ring, light);
      const [y, z] = LAMP[sensor.kind];
      lamp.position.set(0, y, z);
      node.add(station, lamp);

      const target = new THREE.Mesh(new THREE.CylinderGeometry(0.9, 0.9, height + 0.6, 8), hidden);
      target.position.y = (height + 0.6) / 2;
      target.userData.sensorId = sensor.id;
      this.targets.push(target);
      node.add(target);

      const label = document.createElement('div');
      label.className = 'sensor-label';
      const tag = new CSS2DObject(label);
      tag.position.y = height + 0.75;
      node.add(tag);

      this.parts.push({ sensor, light, label, shown: '' });
      this.group.add(node);
    }

    this.marker = new THREE.Mesh(
      new THREE.RingGeometry(0.85, 1.05, 48).rotateX(-Math.PI / 2),
      new THREE.MeshBasicMaterial({ color: COLORS.select, toneMapped: false }),
    );
    this.marker.position.y = 0.32;
    this.marker.visible = false;
    this.group.add(this.marker);
  }

  /** Updates lights and labels; returns true if anything on screen changed. */
  update(frame: TelemetryFrame): boolean {
    let changed = false;
    for (const part of this.parts) {
      const reading = frame.sensors[part.sensor.id];
      const key = `${reading.status}|${reading.display}`;
      if (key === part.shown) continue;
      part.shown = key;
      changed = true;
      const color = STATUS_COLORS[reading.status];
      part.light.color.set(color);
      part.light.emissive.set(color);
      part.light.emissiveIntensity = 1.4;
      part.label.textContent = reading.display;
      part.label.style.setProperty('--status', color);
    }
    return changed;
  }

  setVisible(visible: boolean): void {
    this.group.visible = visible;
  }

  setSelected(id: string | null): void {
    const part = this.parts.find((p) => p.sensor.id === id);
    this.marker.visible = !!part;
    if (part) {
      this.marker.position.x = part.sensor.position.x;
      this.marker.position.z = part.sensor.position.z;
    }
  }
}

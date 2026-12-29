import * as THREE from 'three';
import { CSS2DRenderer } from 'three/addons/renderers/CSS2DRenderer.js';
import { conditionsOf } from '../data/panelHealth';
import { turnedTo } from '../data/solarYield';
import { clearness } from '../data/weather';
import { dailyLight, rowAngles } from '../geo/shadeModel';
import { siteClock, sunAt } from '../geo/sunPosition';
import { locateEntity, viewLink, zoneColor } from '../maps/layerSync';
import type {
  CropTint,
  GroundPoint,
  LayerVisibility,
  Running,
  SelectedEntity,
  SiteLayout,
  TelemetryFrame,
} from '../types/platform';
import type { SceneAssets } from './assets';
import { CropZoneBuilder } from './builders/CropZoneBuilder';
import { SensorNodeBuilder } from './builders/SensorNodeBuilder';
import { SolarArrayBuilder } from './builders/SolarArrayBuilder';
import { SurroundingsBuilder } from './builders/SurroundingsBuilder';
import { heightAt, TerrainBuilder } from './builders/TerrainBuilder';
import { YardBuilder } from './builders/YardBuilder';
import { CameraRig } from './CameraRig';
import { LightingRig } from './LightingRig';
import type { Viewpoint } from './LodField';
import { MaterialSet } from './materials';
import { Walker } from './Walker';
import { OnLand } from './OnLand';
import { PerformanceMonitor } from './PerformanceMonitor';
import { RaycastController, type Hit } from './RaycastController';

const OPENING_BEARING = 332;
const OPENING_ELEVATION = 17;
const FAIR_WEATHER = 0.12;

/**
 * Owns the renderer, the scene and the frame loop. React only creates it, forwards state to it
 * and disposes it. Frames are drawn only when something changed, which keeps laptops cool.
 */
export class SceneManager {
  private readonly renderer: THREE.WebGLRenderer;
  private readonly labels = new CSS2DRenderer();
  private readonly scene = new THREE.Scene();
  private readonly camera: CameraRig;
  private readonly lighting: LightingRig;
  private readonly materials: MaterialSet;
  private terrain: TerrainBuilder;
  private place: SurroundingsBuilder | null = null;
  private readonly yard: YardBuilder;
  private readonly solar: SolarArrayBuilder;
  private readonly crops: CropZoneBuilder;
  private readonly sensors: SensorNodeBuilder;
  private readonly picker: RaycastController;
  private readonly walker: Walker;
  private readonly land: OnLand;
  /** Catches the shadows of the panels on the real ground. */
  private landShade: THREE.Mesh | null = null;
  private readonly anisotropy: number;
  private selected: SelectedEntity = { type: null, id: null };
  private readonly monitor: PerformanceMonitor;
  private readonly resizer: ResizeObserver;
  private readonly lookDirection = new THREE.Vector3();

  private frameId = 0;
  private dirty = true;
  private active = false;
  private lightDate = '';
  private iso = '';
  private layers: LayerVisibility | null = null;
  private tint: CropTint = 'natural';
  private steadySky = false;
  private running: Running | null = null;
  private frame: TelemetryFrame | null = null;

  constructor(
    private readonly container: HTMLElement,
    private layout: SiteLayout,
    private readonly assets: SceneAssets,
    onPick: (hit: Hit | null) => void,
    onDrag: (id: string, from: GroundPoint, dx: number, dz: number) => void,
    private readonly onStopWalking: () => void,
  ) {
    this.renderer = new THREE.WebGLRenderer({
      antialias: true,
      // Lets the picture of a phone camera show behind the field.
      alpha: true,
      powerPreference: 'high-performance',
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.NeutralToneMapping;
    this.renderer.toneMappingExposure = 1.12;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.renderer.domElement.className = 'scene-canvas';
    this.labels.domElement.className = 'scene-labels';
    container.append(this.renderer.domElement, this.labels.domElement);
    this.monitor = new PerformanceMonitor(this.renderer);

    this.anisotropy = Math.min(8, this.renderer.capabilities.getMaxAnisotropy());
    // Two shadow pictures sit side by side: a sharp one nearby and a wide one behind it.
    const shadowSize = Math.min(3072, Math.floor(this.renderer.capabilities.maxTextureSize / 2));
    this.materials = new MaterialSet(assets, this.anisotropy);
    this.lighting = new LightingRig(this.renderer, this.scene, shadowSize);
    this.terrain = new TerrainBuilder(layout, assets, this.materials, this.anisotropy);
    this.buildPlace();
    this.yard = new YardBuilder(layout, assets, this.materials);
    this.solar = new SolarArrayBuilder(layout, assets, this.materials);
    this.crops = new CropZoneBuilder(layout, assets, this.materials);
    this.sensors = new SensorNodeBuilder(layout, assets, this.materials);
    this.scene.add(
      this.lighting.group,
      this.terrain.group,
      this.yard.group,
      this.crops.group,
      this.solar.group,
      this.sensors.group,
    );

    const groundAt = (x: number, z: number) => heightAt(this.layout, x, z);
    this.camera = new CameraRig(
      this.renderer.domElement,
      groundAt,
      (view) => {
        viewLink.current = view;
      },
      () => this.invalidate(),
    );
    this.camera.matchView({ ...viewLink.current, bearing: OPENING_BEARING }, OPENING_ELEVATION);
    viewLink.current = this.camera.view();

    this.picker = new RaycastController(
      this.renderer.domElement,
      this.camera.camera,
      () => this.pickTargets(),
      (hit) => this.identify(hit),
      (hit) => this.describe(hit),
      onPick,
      {
        grab: (hit) => this.grabRow(hit),
        move: (id, from, dx, dz) => onDrag(id, from, dx, dz),
        busy: (dragging) => {
          this.camera.controls.enabled = !dragging && !this.walker.active;
        },
      },
    );
    this.walker = new Walker(
      this.renderer.domElement,
      this.camera.camera,
      groundAt,
      () => this.invalidate(),
      () => this.onStopWalking(),
    );

    this.land = new OnLand(this.renderer.domElement, this.camera.camera, () => 0, () => this.invalidate());

    this.resizer = new ResizeObserver(() => this.resize());
    this.resizer.observe(container);
    this.resize();
  }

  /** Gets every material ready first, so the field appears in one go instead of in pieces. */
  async prepare(): Promise<void> {
    this.chooseDetail();
    await this.renderer.compileAsync(this.scene, this.camera.camera);
  }

  /** Pauses all drawing while the 3D view is off screen. */
  setActive(active: boolean): void {
    if (active === this.active) return;
    this.active = active;
    cancelAnimationFrame(this.frameId);
    if (active) {
      this.invalidate();
      this.frameId = requestAnimationFrame(this.tick);
    }
  }

  /** Shows a changed design of the same field: other rows, other planting days or other weather. */
  setLayout(layout: SiteLayout): void {
    const before = this.layout;
    this.layout = layout;
    if (layout.site.around !== before.site.around) {
      // The real map arrived or was switched off: draw other land around the same field.
      this.terrain.dispose();
      this.terrain = new TerrainBuilder(layout, this.assets, this.materials, this.anisotropy);
      this.terrain.setHeatmapVisible(this.layers?.shadeHeatmap ?? false);
      this.scene.add(this.terrain.group);
      this.buildPlace();
    }
    if (layout.rows !== before.rows) {
      this.solar.setRows(layout.rows);
      this.crops.setRows(layout);
    }
    this.lightDate = '';
    this.setTime(this.iso);
  }

  /** Real houses, roads and water, when the field has them. */
  private buildPlace(): void {
    this.place?.dispose();
    const { around } = this.layout.site;
    this.place = around ? new SurroundingsBuilder(this.layout, around, this.materials) : null;
    if (!this.place) return;
    this.place.setLamps(this.lighting.lampLevel);
    this.scene.add(this.place.group);
  }

  setTime(iso: string): void {
    this.iso = iso;
    const { site, tracker, rows } = turnedTo(this.layout, this.running);
    const sun = sunAt(iso, site.origin);
    const { date, minutes } = siteClock(iso, site.timeZone);
    const cloud = this.steadySky ? FAIR_WEATHER : 1 - clearness(date, minutes, site.climate);
    this.lighting.setSun(sun, cloud, minutes);
    this.materials.setLamps(this.lighting.lampLevel);
    this.place?.setLamps(this.lighting.lampLevel);
    this.solar.setTilt(rowAngles(sun, rows, tracker));
    this.refreshHeatmap();
    this.invalidate();
  }

  /** Holds rows at an angle, and marks those that are off or being washed. */
  setRunning(running: Running): void {
    this.running = running;
    this.solar.setMarks(running.off, running.wet);
    if (this.iso) this.setTime(this.iso);
  }

  /** While the days race past, the same light fair-weather clouds are kept, so nothing flickers. */
  setSteadySky(steady: boolean): void {
    if (steady === this.steadySky) return;
    this.steadySky = steady;
    this.setTime(this.iso);
  }

  setLayers(layers: LayerVisibility): void {
    this.layers = layers;
    this.solar.group.visible = layers.solarPanels;
    this.crops.group.visible = layers.cropZones;
    this.crops.setPlantsVisible(!layers.shadeHeatmap);
    this.sensors.setVisible(layers.sensors);
    this.terrain.setHeatmapVisible(layers.shadeHeatmap);
    this.refreshHeatmap();
    this.invalidate();
  }

  setCropTint(tint: CropTint): void {
    this.tint = tint;
    this.recolorCrops();
  }

  setTelemetry(frame: TelemetryFrame): void {
    this.frame = frame;
    if (this.sensors.update(frame)) this.invalidate();
    if (this.crops.setGrowth((zone) => frame.zones[zone.id])) this.invalidate();
    this.recolorCrops();
  }

  setSelection(selected: SelectedEntity): void {
    this.selected = selected;
    this.solar.setSelected(selected.type === 'panel' ? selected.id : null, selected.panel);
    this.crops.setSelected(selected.type === 'crop_zone' ? selected.id : null);
    this.sensors.setSelected(selected.type === 'sensor' ? selected.id : null);
    this.invalidate();
  }

  /** Puts the camera at eye level, or back above the field. */
  setWalking(walking: boolean): void {
    if (walking === this.walker.active) return;
    if (walking) {
      const { x, z, bearing } = this.camera.view();
      this.camera.pause();
      const { boundary: b } = this.layout.site;
      this.walker.start(
        THREE.MathUtils.clamp(x, b.minX + 4, b.maxX - 4),
        THREE.MathUtils.clamp(z, b.minZ + 4, b.maxZ - 4),
        bearing,
      );
    } else {
      const at = this.walker.stop();
      this.camera.resume(at);
    }
    this.picker.setEnabled(!walking);
    this.invalidate();
  }

  /** Shows only what would be built, over the picture of the camera behind it. */
  setOnLand(at: GroundPoint | null): void {
    const on = at !== null;
    if (on === this.land.active) return;
    if (on) {
      this.camera.pause();
      this.land.start(at, 0);
      const { boundary: b } = this.layout.site;
      const shade = new THREE.Mesh(
        new THREE.PlaneGeometry(b.maxX - b.minX, b.maxZ - b.minZ).rotateX(-Math.PI / 2),
        new THREE.ShadowMaterial({ opacity: 0.38 }),
      );
      shade.position.set((b.minX + b.maxX) / 2, 0.02, (b.minZ + b.maxZ) / 2);
      shade.receiveShadow = true;
      this.landShade = shade;
      this.scene.add(shade);
    } else {
      this.camera.resume(this.land.end());
      this.landShade?.removeFromParent();
      this.landShade?.geometry.dispose();
      (this.landShade?.material as THREE.Material | undefined)?.dispose();
      this.landShade = null;
    }
    this.renderer.setClearAlpha(on ? 0 : 1);
    this.lighting.setOpen(on);
    this.terrain.group.visible = !on;
    this.yard.group.visible = !on;
    if (this.place) this.place.group.visible = !on;
    this.labels.domElement.hidden = on;
    this.picker.setEnabled(!on);
    this.invalidate();
  }

  standAt(at: GroundPoint): void {
    if (this.land.active) this.land.moveTo(at);
  }

  focusOn(selected: SelectedEntity): void {
    const spot = locateEntity(this.layout, selected);
    if (!spot) return;
    const { bearing } = this.camera.view();
    this.camera.flyTo(spot, this.camera.distanceFor(spot.span), bearing, 20);
  }

  /** Tips the camera over from the map's top-down view into the 3D view. */
  enterFromMap(): void {
    this.camera.matchView(viewLink.current, 89);
    const { x, z, span, bearing } = viewLink.current;
    this.camera.flyTo({ x, y: 0, z }, this.camera.distanceFor(span), bearing, 32, 1400);
  }

  /** The field as it looks now, as a picture of its own size, without the labels. */
  picture(): string {
    const { domElement } = this.renderer;
    const ratio = this.renderer.getPixelRatio();
    this.renderer.setPixelRatio(1);
    this.renderer.setSize(1600, 800, false);
    this.camera.resize(2);
    this.chooseDetail();
    this.renderer.render(this.scene, this.camera.camera);
    const picture = domElement.toDataURL('image/jpeg', 0.88);
    this.renderer.setPixelRatio(ratio);
    this.resize();
    return picture;
  }

  dispose(): void {
    this.active = false;
    cancelAnimationFrame(this.frameId);
    this.resizer.disconnect();
    this.picker.dispose();
    this.walker.dispose();
    this.camera.dispose();
    this.lighting.dispose();
    this.place?.dispose();
    this.scene.traverse((o) => {
      if (!(o instanceof THREE.Mesh)) return;
      o.geometry.dispose();
      const materials: THREE.Material[] = Array.isArray(o.material) ? o.material : [o.material];
      for (const m of materials) {
        if (m instanceof THREE.MeshStandardMaterial || m instanceof THREE.MeshBasicMaterial) {
          m.map?.dispose();
        }
        m.dispose();
      }
      if (o instanceof THREE.InstancedMesh) o.dispose();
    });
    this.materials.dispose();
    for (const texture of Object.values(this.assets.textures)) texture.dispose();
    this.renderer.dispose();
    // Browsers allow only a few 3D canvases at once, so hand this one back straight away.
    this.renderer.forceContextLoss();
    this.renderer.domElement.remove();
    this.labels.domElement.remove();
  }

  private readonly tick = (now: number): void => {
    if (!this.active) return;
    this.frameId = requestAnimationFrame(this.tick);
    if (this.land.active) this.land.update(now);
    else if (this.walker.active) this.walker.update(now);
    else this.camera.update(now);
    this.picker.update();
    if (!this.dirty) return;
    this.dirty = false;
    this.draw();
    if (this.monitor.sample(now)) {
      this.lighting.setShadowSize(this.monitor.quality > 0.7 ? 2048 : 1536);
      this.resize();
    }
  };

  private draw(): void {
    this.chooseDetail();
    this.lighting.setShadowReach(this.walker.active || this.land.active ? 40 : this.camera.distance());
    this.renderer.render(this.scene, this.camera.camera);
    this.labels.render(this.scene, this.camera.camera);
  }

  /** Picks close-up or simple models for everything, from where the camera stands now. */
  private chooseDetail(): void {
    const { camera } = this.camera;
    camera.updateMatrixWorld();
    camera.getWorldDirection(this.lookDirection);
    const tall = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
    const halfAngle = Math.atan(tall * Math.hypot(1, camera.aspect));
    const view: Viewpoint = {
      x: camera.position.x,
      y: camera.position.y,
      z: camera.position.z,
      dx: this.lookDirection.x,
      dy: this.lookDirection.y,
      dz: this.lookDirection.z,
      cosView: Math.cos(Math.min(Math.PI, halfAngle + 0.16)),
      quality: this.monitor.quality,
    };
    this.terrain.update(view);
    this.yard.update(view);
    this.solar.update(view);
    this.crops.update(view);
  }

  private invalidate(): void {
    this.dirty = true;
  }

  private resize(): void {
    const { clientWidth: w, clientHeight: h } = this.container;
    if (!w || !h) return;
    this.renderer.setSize(w, h);
    this.labels.setSize(w, h);
    this.camera.resize(w / h);
    if (this.land.active) this.land.resize();
    this.invalidate();
  }

  private refreshHeatmap(): void {
    if (!this.layers?.shadeHeatmap || !this.iso) return;
    const { date } = siteClock(this.iso, this.layout.site.timeZone);
    if (date === this.lightDate) return;
    this.lightDate = date;
    this.terrain.setDailyLight(dailyLight(date, this.layout));
  }

  private recolorCrops(): void {
    if (this.crops.setColors((zone) => zoneColor(zone, this.tint, this.frame))) this.invalidate();
  }

  private pickTargets(): THREE.Object3D[] {
    const list: THREE.Object3D[] = [];
    if (this.layers?.sensors) list.push(...this.sensors.targets);
    if (this.layers?.solarPanels) list.push(this.solar.pickTarget);
    if (this.layers?.cropZones) list.push(...this.crops.pickTargets);
    return list;
  }

  /** Only the selected row can be dragged, so turning the view never moves a row by accident. */
  private grabRow({ type, id }: Hit): { center: GroundPoint; height: number } | null {
    if (type !== 'panel' || this.selected.type !== 'panel' || this.selected.id !== id) return null;
    return this.layout.rows.find((r) => r.id === id) ?? null;
  }

  private identify(hit: THREE.Intersection): Hit | null {
    const { sensorId, zoneId } = hit.object.userData;
    if (sensorId) return { type: 'sensor', id: sensorId };
    if (zoneId) return { type: 'crop_zone', id: zoneId };
    if (hit.instanceId === undefined) return null;
    return { type: 'panel', ...this.solar.panelUnder(hit.instanceId, hit.point) };
  }

  private describe({ type, id, panel }: Hit): string {
    const { rows, zones, sensors } = this.layout;
    if (type === 'panel') {
      const kw = this.frame?.rowKw[id];
      const row = rows.find((r) => r.id === id);
      if (!row || !panel) return row?.name ?? '';
      const name = `Row ${id}, panel ${panel}`;
      if (this.selected.type === 'panel' && this.selected.id === id) return `${name}. Drag to move the row`;
      if (kw === undefined) return name;
      if (this.running?.wet.includes(id)) return `${name}: being washed`;
      if (this.running?.off.includes(id)) return `${name}: turned off`;
      const list = conditionsOf(this.layout.site.id, row, this.running?.washed.includes(id));
      return `${name}: ${Math.round((kw * 1000 * list[panel - 1].health) / list.reduce((s, p) => s + p.health, 0))} W`;
    }
    if (type === 'crop_zone') {
      const reading = this.frame?.zones[id];
      const { name } = reading?.now ?? zones.find((z) => z.id === id)!;
      const growth = reading?.growth;
      return growth ? `${name}: ${growth.stage.toLowerCase()}` : name;
    }
    return sensors.find((s) => s.id === id)!.name;
  }
}

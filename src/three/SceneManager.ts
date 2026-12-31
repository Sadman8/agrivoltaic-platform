import { DesignMarks, type Drawn, FreeBuilder } from './builders/PlaceBuilder';
import * as THREE from 'three';
import { CSS2DRenderer } from 'three/addons/renderers/CSS2DRenderer.js';
import { bearingTo, CAM_VIEW, camsOf, sees, type Cam } from '../data/cameras';
import type { Controls } from '../data/control';
import type { Spot } from '../data/equipment';
import { conditionsOf } from '../data/panelHealth';
import { chargeAt, flowAt, roomOf, type PowerSetup } from '../data/powerFlow';
import { sensorsOf } from '../data/sensors';
import { turnedTo } from '../data/solarYield';
import { KINDS, troubleSpot } from '../data/trouble';
import { clearness } from '../data/weather';
import { dailyLight, rowAngles } from '../geo/shadeModel';
import { siteClock, siteTimeToIso, sunAt } from '../geo/sunPosition';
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
import { InsideBuilder } from './builders/InsideBuilder';
import { MachineBuilder } from './builders/MachineBuilder';
import { WatchBuilder } from './builders/WatchBuilder';
import { YardBuilder } from './builders/YardBuilder';
import { CameraRig } from './CameraRig';
import { LightingRig } from './LightingRig';
import type { Viewpoint } from './LodField';
import { MaterialSet } from './materials';
import { Walker } from './Walker';
import { OnLand } from './OnLand';
import { PerformanceMonitor } from './PerformanceMonitor';
import { discard } from './kit';
import { RaycastController, type Hit } from './RaycastController';
import type { Seen } from './sceneLink';

const OPENING_BEARING = 332;
const OPENING_ELEVATION = 17;
const FAIR_WEATHER = 0.12;
/** The current keeps moving for this long after someone last did something, in ms. */
const LIVELY = 90_000;
/** The night view of the cameras makes its own light. */
const INFRARED = 0.9;

/** What the scene tells when someone pulls something over the field. */
export interface Pulls {
  row: (id: string, from: GroundPoint, dx: number, dz: number) => void;
  /** The chosen rows of the design tool, from where they stood. */
  group: (dx: number, dz: number) => void;
  drop: () => void;
  line: { start: (at: GroundPoint) => void; move: (at: GroundPoint) => void; end: () => void };
}

/** What the design tool shows in the field; null while it is closed. */
export interface DesignView extends Drawn {
  drawing: boolean;
  picked: Record<string, number[]>;
}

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
  private free: FreeBuilder;
  private readonly marks: DesignMarks;
  private design: DesignView | null = null;
  private readonly crops: CropZoneBuilder;
  private readonly sensors: SensorNodeBuilder;
  private machines: MachineBuilder;
  private watch: WatchBuilder;
  private inside: InsideBuilder;
  private controls: Controls | null = null;
  private setup: PowerSetup | null = null;
  /** Power in the battery, worked out once a minute. */
  private kept = { at: 0, kwh: 0 };
  private readonly eye = new THREE.PerspectiveCamera(50, 16 / 9, 0.3, 600);
  private lastInput = performance.now();
  private lastBeat = 0;
  private beat = 33;
  private drewAt = 0;
  private covered = false;
  private readonly still = window.matchMedia('(prefers-reduced-motion: reduce)');
  private readonly awake = new AbortController();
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
    private readonly pulls: Pulls,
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
    this.free = new FreeBuilder(layout, assets, this.materials);
    this.marks = new DesignMarks(layout.tracker.width);
    this.crops = new CropZoneBuilder(layout, assets, this.materials);
    this.sensors = new SensorNodeBuilder(layout, assets, this.materials);
    this.machines = new MachineBuilder(layout);
    this.watch = new WatchBuilder(layout);
    this.inside = new InsideBuilder(layout);
    this.scene.add(
      this.machines.group,
      this.watch.group,
      this.inside.group,
      this.lighting.group,
      this.terrain.group,
      this.yard.group,
      this.crops.group,
      this.solar.group,
      this.sensors.group,
      this.free.group,
      this.marks.group,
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
        move: (id, from, dx, dz) => (this.design ? this.pulls.group(dx, dz) : this.pulls.row(id, from, dx, dz)),
        drop: () => this.design && this.pulls.drop(),
        drawing: { ...pulls.line, on: () => !!this.design?.drawing },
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

    for (const name of ['pointerdown', 'pointermove', 'wheel', 'keydown'] as const) {
      window.addEventListener(name, () => (this.lastInput = performance.now()), { signal: this.awake.signal, passive: true });
    }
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
    const places = JSON.stringify(layout.site.free) !== JSON.stringify(before.site.free);
    if (places) {
      this.free.dispose();
      this.free = new FreeBuilder(layout, this.assets, this.materials);
      this.scene.add(this.free.group);
    }
    if (layout.rows !== before.rows || places) {
      this.solar.setRows(layout.rows);
      this.crops.setRows(layout);
    }
    if (layout.rows !== before.rows || layout.zones !== before.zones) this.rebuildMachines();
    else this.watch.setLayout(layout);
    this.lightDate = '';
    this.setTime(this.iso);
  }

  /** Cables and pipes run along the rows and beds, so they follow when those move. */
  private rebuildMachines(): void {
    for (const { group } of [this.machines, this.watch, this.inside]) discard(group);
    this.machines = new MachineBuilder(this.layout);
    this.watch = new WatchBuilder(this.layout);
    this.inside = new InsideBuilder(this.layout);
    this.scene.add(this.machines.group, this.watch.group, this.inside.group);
    if (this.controls) this.watch.update(this.controls);
    if (this.layers) this.setLayers(this.layers);
    this.setSelection(this.selected);
    this.showMachines();
  }

  /** What the control panel does: which machines run, what is broken, and who came in. */
  setControls(controls: Controls, setup: PowerSetup): void {
    if (controls !== this.controls) this.lastInput = performance.now();
    this.controls = controls;
    this.setup = setup;
    this.kept.at = 0;
    this.watch.update(controls);
    this.showMachines();
    this.invalidate();
  }

  /** Nothing moves while a page covers the field. */
  setCovered(covered: boolean): void {
    this.covered = covered;
    this.invalidate();
  }

  private showMachines(): void {
    const { controls: c, setup, frame, layout } = this;
    if (!c || !setup || !frame) return;
    const now = new Date().toISOString();
    const room = roomOf(setup);
    if (room && Date.now() - this.kept.at > 60_000) this.kept = { at: Date.now(), kwh: chargeAt(now, c, layout, setup) };
    const flow = flowAt(frame.time, c, layout, setup, this.kept.kwh);
    if (this.machines.update(c, frame, flow, room ? this.kept.kwh / room : null, now)) this.invalidate();
    this.inside.update(c, frame, now);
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
    const angles = rowAngles(sun, rows, tracker);
    this.solar.setTilt(angles);
    this.watch.setTilt(Object.fromEntries(rows.map((r, i) => [r.id, angles[i]])));
    this.refreshHeatmap();
    this.invalidate();
  }

  /** Holds rows at an angle, and marks those that are off or being washed. */
  setRunning(running: Running): void {
    this.running = running;
    this.solar.setMarks(running.off, running.wet);
    this.solar.setParts('off', running.parts);
    if (this.iso) this.setTime(this.iso);
  }

  /** Shows the area that someone works on, and the places its rows would get. */
  setDesign(design: DesignView | null): void {
    this.design = design;
    this.marks.show(design ?? { area: null, closed: false, ghost: null });
    this.solar.setParts('chosen', design && !design.ghost ? design.picked : {});
    this.invalidate();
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
    this.machines.setLayers(layers.wires, layers.pipes, layers.sensors, layers.messages);
    this.watch.setLayers(layers.cameras, layers.coverage);
    this.inside.setVisible(layers.sensors);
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
    this.showMachines();
    this.recolorCrops();
  }

  setSelection(selected: SelectedEntity): void {
    this.selected = selected;
    this.solar.setSelected(selected.type === 'panel' ? selected.id : null, selected.panel);
    this.crops.setSelected(selected.type === 'crop_zone' ? selected.id : null);
    const sensor = selected.type === 'sensor' ? selected.id : null;
    this.sensors.setSelected(sensor);
    this.machines.setSelected(sensor);
    this.inside.show(sensor, this.controls, this.frame);
    this.watch.setSelected(selected.type, selected.id);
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
    this.machines.group.visible = this.watch.group.visible = this.inside.group.visible = !on;
    if (this.place) this.place.group.visible = !on;
    this.labels.domElement.hidden = on;
    this.picker.setEnabled(!on);
    this.invalidate();
  }

  standAt(at: GroundPoint): void {
    if (this.land.active) this.land.moveTo(at);
  }

  focusOn(selected: SelectedEntity): void {
    const spot = this.spotOf(selected);
    if (!spot) return;
    const { bearing } = this.camera.view();
    const small = selected.type === 'sensor' && spot.span < 5;
    const trouble = selected.type === 'trouble' ? this.controls?.troubles.find((t) => t.id === selected.id) : undefined;
    const kind = trouble?.kind;
    if (kind && (KINDS[kind].sort === 'wire' || KINDS[kind].sort === 'water')) {
      // From the track, where no row stands in between.
      this.camera.flyTo(spot, this.camera.distanceFor(spot.span), spot.z > 0 ? 205 : 25, 34);
      return;
    }
    if (trouble && kind && KINDS[kind].sort === 'wash') {
      // The ladder leans on the west side and the person stands on the east side; a branch lies on the glass.
      const west = kind === 'tool' || (kind === 'branch' && (this.watch.tilts[trouble.target] ?? 0) < 0);
      const { turn = 0 } = this.layout.rows.find((r) => r.id === trouble.target) ?? {};
      this.camera.flyTo(spot, this.camera.distanceFor(spot.span), (west ? 65 : 295) + turn, 28);
      return;
    }
    // The meters of the pump face south.
    this.camera.flyTo(spot, this.camera.distanceFor(spot.span), small ? (selected.id === '#power' || selected.id === '#salt' ? 285 : 345) : bearing, small ? 24 : 20);
  }

  private spotOf(selected: SelectedEntity): { x: number; y: number; z: number; span: number } | null {
    const c = this.controls;
    if (c && selected.type === 'camera') {
      const cam = camsOf(c, this.layout).find((x) => x.id === selected.id);
      return cam ? { x: cam.x, y: cam.height * 0.7, z: cam.z, span: 14 } : null;
    }
    if (c && selected.type === 'trouble') {
      const trouble = c.troubles.find((t) => t.id === selected.id);
      const spot = trouble && troubleSpot(trouble, this.layout);
      return spot ? { ...spot, y: Math.max(0.4, spot.y), span: KINDS[trouble.kind].sort === 'wash' ? 9 : 4 } : null;
    }
    return locateEntity(this.layout, selected);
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
    this.setNotes(false);
    this.renderer.render(this.scene, this.camera.camera);
    this.setNotes(true);
    const picture = domElement.toDataURL('image/jpeg', 0.88);
    this.renderer.setPixelRatio(ratio);
    this.resize();
    return picture;
  }

  /** Lines of light, view cones and coloured ground are for people, not for pictures. */
  private setNotes(on: boolean): void {
    this.machines.setGlow(on);
    this.solar.showMarks(on);
    this.marks.group.visible = on;
    this.machines.setLayers(this.layers?.wires ?? true, this.layers?.pipes ?? true, this.layers?.sensors ?? true, on && (this.layers?.messages ?? true));
    this.watch.setNotes(on);
    this.watch.setLayers(on ? (this.layers?.cameras ?? true) : true, on && (this.layers?.coverage ?? false));
    this.inside.setVisible(on && (this.layers?.sensors ?? true));
  }

  /** Draws what one camera on the land sees, and says who and what is in its picture. */
  look(canvas: HTMLCanvasElement, cam: Cam, night: boolean, target?: Spot, around = 3.2): { seen: Seen[]; dark: boolean } | null {
    const { domElement } = this.renderer;
    if (!this.controls || !domElement.width || !this.active || this.land.active) return null;
    const width = Math.min(canvas.width, domElement.width, Math.floor((domElement.height * 16) / 9));
    const height = Math.round((width * 9) / 16);
    this.watch.animate(Date.now(), 1);
    const away = target ? Math.max(1, Math.hypot(target.x - cam.x, target.z - cam.z)) : 0;
    const aim = target
      ? { bearing: bearingTo(cam, target), down: THREE.MathUtils.radToDeg(Math.atan2(cam.height - 0.2 - target.y, away)) }
      : (this.watch.aimOf(cam.id) ?? { bearing: cam.bearing, down: 8 });
    const wide = target ? THREE.MathUtils.clamp(2 * THREE.MathUtils.radToDeg(Math.atan(around / away)), 5, CAM_VIEW) : CAM_VIEW;
    const turn = THREE.MathUtils.degToRad(aim.bearing);
    this.eye.fov = THREE.MathUtils.radToDeg(2 * Math.atan(Math.tan(THREE.MathUtils.degToRad(wide / 2)) / this.eye.aspect));
    this.eye.updateProjectionMatrix();
    this.eye.position.set(cam.x + Math.sin(turn) * 0.45, cam.height - 0.2, cam.z - Math.cos(turn) * 0.45);
    this.eye.rotation.set(-THREE.MathUtils.degToRad(aim.down), -turn, 0, 'YXZ');
    const row = cam.role === 'wash' ? this.layout.rows.find((r) => r.id === cam.id) : undefined;
    if (row) {
      // It rides on the glass, so it leans over together with the row.
      const lean = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1).applyAxisAngle(new THREE.Vector3(0, 1, 0), -THREE.MathUtils.degToRad(row.turn)), -(this.watch.tilts[row.id] ?? 0));
      const pivot = new THREE.Vector3(row.center.x, row.height, row.center.z);
      this.eye.position.sub(pivot).applyQuaternion(lean).add(pivot);
      this.eye.quaternion.premultiply(lean);
    }

    const { site } = this.layout;
    const { date } = siteClock(this.iso, site.timeZone);
    const dark = night || sunAt(this.iso, site.origin).direction.y < -0.02;
    if (dark) this.lighting.setSun(sunAt(siteTimeToIso(date, 720, site.timeZone), site.origin), INFRARED, 720);
    const ratio = this.renderer.getPixelRatio();
    this.setNotes(false);
    this.chooseDetail(this.eye);
    this.renderer.setViewport(0, 0, width / ratio, height / ratio);
    this.renderer.setScissor(0, 0, width / ratio, height / ratio);
    this.renderer.setScissorTest(true);
    this.renderer.shadowMap.autoUpdate = true;
    this.renderer.render(this.scene, this.eye);
    canvas.getContext('2d')!.drawImage(domElement, 0, domElement.height - height, width, height, 0, 0, canvas.width, canvas.height);

    const seen: Seen[] = [];
    const turned: Cam = { ...cam, bearing: aim.bearing, ...(row && { x: this.eye.position.x, z: this.eye.position.z, height: this.eye.position.y }) };
    for (const { id, name, box, at } of this.watch.subjects(Date.now())) {
      if (!sees(turned, at, this.layout, this.watch.tilts)) continue;
      const area = new THREE.Box2();
      const p = new THREE.Vector3();
      let behind = false;
      for (let i = 0; i < 8; i++) {
        p.set(i & 1 ? box.max.x : box.min.x, i & 2 ? box.max.y : box.min.y, i & 4 ? box.max.z : box.min.z).project(this.eye);
        if (p.z > 1) behind = true;
        area.expandByPoint(new THREE.Vector2(p.x / 2 + 0.5, 0.5 - p.y / 2));
      }
      const [x0, y0, x1, y1] = [Math.max(0, area.min.x), Math.max(0, area.min.y), Math.min(1, area.max.x), Math.min(1, area.max.y)];
      if (!behind && x1 - x0 > 0.004 && y1 - y0 > 0.004) seen.push({ id, name, x: x0, y: y0, w: x1 - x0, h: y1 - y0 });
    }

    this.setNotes(true);
    if (dark) this.setTime(this.iso);
    const size = this.renderer.getSize(new THREE.Vector2());
    this.renderer.setScissorTest(false);
    this.renderer.setViewport(0, 0, size.x, size.y);
    // Puts the normal view back before anyone sees the change.
    if (this.covered) this.invalidate();
    else this.draw();
    return { seen, dark };
  }

  dispose(): void {
    this.active = false;
    this.awake.abort();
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
    // When a frame takes long, the small things that move by themselves wait a little longer.
    if (this.drewAt) this.beat = THREE.MathUtils.clamp(this.beat * 0.8 + (now - this.drewAt) * 0.44, 33, 260);
    this.drewAt = 0;
    const moves = this.moveAlong(now);
    if (!this.dirty && !moves) return;
    const asked = this.dirty;
    this.dirty = false;
    // The current throws no shadow, so the shadows can stay as they are.
    this.renderer.shadowMap.autoUpdate = asked || moves === 'work';
    this.draw();
    this.drewAt = now;
    if (asked && this.monitor.sample(now)) {
      this.lighting.setShadowSize(this.monitor.quality > 0.7 ? 2048 : 1536);
      this.resize();
    }
  };

  /** Current, water, machines, animals: true or 'work' when the picture has to be drawn again. */
  private moveAlong(now: number): boolean | 'work' {
    if (this.covered || this.land.active || now - this.lastBeat < this.beat) return false;
    const step = Math.min(0.12, (now - this.lastBeat) / 1000);
    this.lastBeat = now;
    const works = this.watch.animate(Date.now(), step);
    const { x, y } = this.renderer.getSize(this.size);
    const seconds = this.still.matches ? 0 : now / 1000;
    const flows = this.machines.animate(seconds, step, this.camera.camera.position, x, y);
    if (works) return 'work';
    return flows && !this.still.matches && now - this.lastInput < LIVELY;
  }
  private readonly size = new THREE.Vector2();

  private draw(): void {
    this.chooseDetail();
    this.lighting.setShadowReach(this.walker.active || this.land.active ? 40 : this.camera.distance());
    this.renderer.render(this.scene, this.camera.camera);
    this.labels.render(this.scene, this.camera.camera);
  }

  /** Picks close-up or simple models for everything, from where the camera stands now. */
  private chooseDetail(camera: THREE.PerspectiveCamera = this.camera.camera): void {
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
    this.free.update(view);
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
    if (this.layers?.sensors) list.push(...this.sensors.targets, ...this.machines.targets);
    if (this.layers?.cameras) list.push(...this.watch.targets);
    if (this.layers?.solarPanels) list.push(this.solar.pickTarget);
    if (this.layers?.cropZones) list.push(...this.crops.pickTargets);
    return list;
  }

  /** Only the selected row can be dragged, so turning the view never moves a row by accident. */
  private grabRow({ type, id }: Hit): { center: GroundPoint; height: number } | null {
    if (this.design) return (type === 'panel' && this.design.picked[id] && this.layout.rows.find((r) => r.id === id)) || null;
    if (type !== 'panel' || this.selected.type !== 'panel' || this.selected.id !== id) return null;
    return this.layout.rows.find((r) => r.id === id) ?? null;
  }

  private identify(hit: THREE.Intersection): Hit | null {
    const { sensorId, zoneId, cameraId, troubleId } = hit.object.userData;
    if (cameraId) return { type: 'camera', id: cameraId };
    if (troubleId) return { type: 'trouble', id: troubleId };
    if (sensorId) return { type: 'sensor', id: sensorId };
    if (zoneId) return { type: 'crop_zone', id: zoneId };
    if (hit.instanceId === undefined) return null;
    return { type: 'panel', ...this.solar.panelUnder(hit.instanceId, hit.point) };
  }

  private describe({ type, id, panel }: Hit): string {
    const { rows, zones } = this.layout;
    if (type === 'camera') return camsOf(this.controls!, this.layout).find((x) => x.id === id)?.name ?? '';
    if (type === 'trouble') {
      const trouble = this.controls?.troubles.find((t) => t.id === id);
      return trouble ? KINDS[trouble.kind].label : '';
    }
    if (type === 'panel') {
      const kw = this.frame?.rowKw[id];
      const row = rows.find((r) => r.id === id);
      if (!row || !panel) return row?.name ?? '';
      if (this.design) return this.design.picked[id] ? `Row ${id}. Pull to move all chosen rows` : `Row ${id}. Press to choose it`;
      const name = `Row ${id}, panel ${panel}`;
      if (this.selected.type === 'panel' && this.selected.id === id) return `${name}. Drag to move the row`;
      if (kw === undefined) return name;
      if (this.running?.wet.includes(id)) return `${name}: being washed`;
      if (this.running?.dead.includes(id)) return `${name}: no power, its cable or fuse is broken`;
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
    return sensorsOf(this.layout).find((s) => s.id === id)!.name;
  }
}

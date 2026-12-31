import * as THREE from 'three';
import type { EntityType, GroundPoint } from '../types/platform';

export interface Hit {
  type: EntityType;
  id: string;
  /** One panel of a row, counted from its north end. */
  panel?: number;
}

/** Lets a person take hold of something and pull it over the ground. */
export interface Dragging {
  /** Where the thing under the pointer stands, or null when it cannot be moved. */
  grab: (hit: Hit) => { center: GroundPoint; height: number } | null;
  move: (id: string, from: GroundPoint, dx: number, dz: number) => void;
  busy: (dragging: boolean) => void;
  /** Someone let go of what was pulled. */
  drop: () => void;
  /** While this is on, a pull draws a line on the ground instead of anything else. */
  drawing: { on: () => boolean; start: (at: GroundPoint) => void; move: (at: GroundPoint) => void; end: () => void };
}

const CLICK_SLOP_PX = 5;

/** Turns pointer moves and clicks into the panel row, crop or sensor under the pointer. */
export class RaycastController {
  private readonly raycaster = new THREE.Raycaster();
  private readonly pointer = new THREE.Vector2();
  private readonly tooltip = document.createElement('div');
  private down: { x: number; y: number } | null = null;
  private pending: PointerEvent | null = null;
  private readonly abort = new AbortController();
  private enabled = true;
  private drew = false;
  /** `id` is null while a line is drawn. */
  private held: { id: string | null; from: GroundPoint; plane: THREE.Plane; start: THREE.Vector3; pointerId: number } | null = null;

  constructor(
    private readonly element: HTMLElement,
    private readonly camera: THREE.Camera,
    private readonly targets: () => THREE.Object3D[],
    private readonly identify: (hit: THREE.Intersection) => Hit | null,
    private readonly describe: (hit: Hit) => string,
    private readonly onPick: (hit: Hit | null) => void,
    private readonly dragging: Dragging,
  ) {
    this.tooltip.className = 'scene-tooltip';
    this.tooltip.hidden = true;
    element.parentElement!.appendChild(this.tooltip);

    const options = { signal: this.abort.signal };
    // Runs before the camera controls see the press, so a held row does not turn the view too.
    element.addEventListener('pointerdown', (e) => this.press(e), { ...options, capture: true });
    element.addEventListener('pointercancel', () => this.release(), options);
    element.addEventListener(
      'pointerup',
      (e) => {
        const start = this.down;
        this.down = null;
        this.drew = this.held !== null && this.held.id === null;
        this.release();
        if (!start || e.button !== 0 || !this.enabled || this.drew) return;
        const moved = Math.hypot(e.clientX - start.x, e.clientY - start.y);
        if (moved <= CLICK_SLOP_PX) this.onPick(this.pick(e));
      },
      options,
    );
    element.addEventListener(
      'pointermove',
      (e) => {
        if (!this.enabled) return;
        if (this.held) this.drag(e);
        else if (!this.down && e.pointerType === 'mouse') this.pending = e;
      },
      options,
    );
    element.addEventListener('pointerleave', () => this.hideTooltip(), options);
  }

  /** Runs once per frame, so fast mouse moves cost one ray at most. */
  update(): void {
    const e = this.pending;
    if (!e) return;
    this.pending = null;
    if (this.dragging.drawing.on()) {
      this.element.style.cursor = 'crosshair';
      this.tooltip.hidden = true;
      return;
    }
    const hit = this.pick(e);
    this.element.style.cursor = hit ? 'pointer' : '';
    if (!hit) {
      this.tooltip.hidden = true;
      return;
    }
    const box = this.element.getBoundingClientRect();
    this.tooltip.textContent = this.describe(hit);
    this.tooltip.hidden = false;
    const x = Math.min(e.clientX - box.left + 14, box.width - this.tooltip.offsetWidth - 8);
    const y = Math.max(8, e.clientY - box.top - this.tooltip.offsetHeight - 10);
    this.tooltip.style.transform = `translate(${x}px, ${y}px)`;
  }

  /** Picking pauses while someone walks through the field. */
  setEnabled(enabled: boolean): void {
    this.enabled = enabled;
    this.element.style.cursor = '';
    this.release();
    this.hideTooltip();
  }

  private press(e: PointerEvent): void {
    this.down = { x: e.clientX, y: e.clientY };
    this.hideTooltip();
    if (!this.enabled || e.button !== 0 || !e.isPrimary) return;
    if (this.dragging.drawing.on()) {
      this.aim(e);
      const plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
      const start = this.raycaster.ray.intersectPlane(plane, new THREE.Vector3());
      if (!start) return;
      this.held = { id: null, from: { x: start.x, z: start.z }, plane, start, pointerId: e.pointerId };
      this.dragging.busy(true);
      this.element.setPointerCapture(e.pointerId);
      this.dragging.drawing.start(this.held.from);
      return;
    }
    const hit = this.pick(e);
    const grip = hit && this.dragging.grab(hit);
    if (!hit || !grip) return;
    const plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -grip.height);
    const start = this.raycaster.ray.intersectPlane(plane, new THREE.Vector3());
    if (!start) return;
    this.held = { id: hit.id, from: { ...grip.center }, plane, start, pointerId: e.pointerId };
    this.dragging.busy(true);
    this.element.setPointerCapture(e.pointerId);
    this.element.style.cursor = 'grabbing';
  }

  private drag(e: PointerEvent): void {
    const { held } = this;
    if (!held || e.pointerId !== held.pointerId) return;
    this.aim(e);
    const at = this.raycaster.ray.intersectPlane(held.plane, new THREE.Vector3());
    // Near the horizon a small movement would throw the row far away.
    if (!at || at.distanceTo(this.camera.position) > 600) return;
    if (held.id === null) this.dragging.drawing.move({ x: at.x, z: at.z });
    else this.dragging.move(held.id, held.from, at.x - held.start.x, at.z - held.start.z);
  }

  private release(): void {
    const { held } = this;
    if (!held) return;
    this.held = null;
    this.element.style.cursor = '';
    this.dragging.busy(false);
    if (held.id === null) this.dragging.drawing.end();
    else this.dragging.drop();
  }

  dispose(): void {
    this.abort.abort();
    this.tooltip.remove();
  }

  private hideTooltip(): void {
    this.pending = null;
    this.tooltip.hidden = true;
  }

  private aim(e: PointerEvent): void {
    const box = this.element.getBoundingClientRect();
    this.pointer.set(
      ((e.clientX - box.left) / box.width) * 2 - 1,
      -((e.clientY - box.top) / box.height) * 2 + 1,
    );
    this.raycaster.setFromCamera(this.pointer, this.camera);
  }

  private pick(e: PointerEvent): Hit | null {
    this.aim(e);
    const [first] = this.raycaster.intersectObjects(this.targets(), false);
    return first ? this.identify(first) : null;
  }
}

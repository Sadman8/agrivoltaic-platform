import * as THREE from 'three';
import type { EntityType } from '../types/platform';

export interface Hit {
  type: EntityType;
  id: string;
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

  constructor(
    private readonly element: HTMLElement,
    private readonly camera: THREE.Camera,
    private readonly targets: () => THREE.Object3D[],
    private readonly identify: (hit: THREE.Intersection) => Hit | null,
    private readonly describe: (hit: Hit) => string,
    private readonly onPick: (hit: Hit | null) => void,
  ) {
    this.tooltip.className = 'scene-tooltip';
    this.tooltip.hidden = true;
    element.parentElement!.appendChild(this.tooltip);

    const options = { signal: this.abort.signal };
    element.addEventListener(
      'pointerdown',
      (e) => {
        this.down = { x: e.clientX, y: e.clientY };
        this.hideTooltip();
      },
      options,
    );
    element.addEventListener(
      'pointerup',
      (e) => {
        const start = this.down;
        this.down = null;
        if (!start || e.button !== 0) return;
        const moved = Math.hypot(e.clientX - start.x, e.clientY - start.y);
        if (moved <= CLICK_SLOP_PX) this.onPick(this.pick(e));
      },
      options,
    );
    element.addEventListener(
      'pointermove',
      (e) => {
        if (!this.down && e.pointerType === 'mouse') this.pending = e;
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

  dispose(): void {
    this.abort.abort();
    this.tooltip.remove();
  }

  private hideTooltip(): void {
    this.pending = null;
    this.tooltip.hidden = true;
  }

  private pick(e: PointerEvent): Hit | null {
    const box = this.element.getBoundingClientRect();
    this.pointer.set(
      ((e.clientX - box.left) / box.width) * 2 - 1,
      -((e.clientY - box.top) / box.height) * 2 + 1,
    );
    this.raycaster.setFromCamera(this.pointer, this.camera);
    const [first] = this.raycaster.intersectObjects(this.targets(), false);
    return first ? this.identify(first) : null;
  }
}

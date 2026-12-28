import * as THREE from 'three';

/** Eyes of a grown person, in metres above the ground. */
const EYES = 1.68;
const WALK = 2.6;
const RUN = 6.5;
const LOOK = 0.0032;
const KEY_TURN = 1.5;
const FOV = 62;
/** How far from the farm someone can walk, in metres. */
const ROAM = 165;
const DEG = Math.PI / 180;

const KEYS: Record<string, [forward: number, right: number, turn: number]> = {
  KeyW: [1, 0, 0],
  ArrowUp: [1, 0, 0],
  KeyS: [-1, 0, 0],
  ArrowDown: [-1, 0, 0],
  KeyA: [0, -1, 0],
  KeyD: [0, 1, 0],
  ArrowLeft: [0, 0, -1],
  ArrowRight: [0, 0, 1],
};

/** What the on-screen buttons ask for, from -1 to 1 each way. They are for touch screens. */
export const stick = { forward: 0, right: 0 };

/** Lets someone walk through the field at eye level and look around. */
export class Walker {
  active = false;
  private readonly keys = new Set<string>();
  private readonly abort = new AbortController();
  private readonly at = new THREE.Vector3();
  /** Compass direction, in radians, and how far the eyes look up. */
  private heading = 0;
  private pitch = 0;
  private look: { id: number; x: number; y: number } | null = null;
  private last = 0;
  private usualFov = 42;
  private step = 0;
  private readonly calm = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  constructor(
    element: HTMLElement,
    private readonly camera: THREE.PerspectiveCamera,
    private readonly groundAt: (x: number, z: number) => number,
    private readonly onChange: () => void,
    onStop: () => void,
  ) {
    const { signal } = this.abort;
    window.addEventListener(
      'keydown',
      (e) => {
        if (!this.active || e.ctrlKey || e.metaKey || e.altKey) return;
        if (e.code === 'Escape') {
          onStop();
          return;
        }
        // Someone who types a number or moves a slider does not want to walk off.
        if ((e.target as HTMLElement).closest?.('input, select, textarea')) return;
        if (!KEYS[e.code] && !e.code.startsWith('Shift')) return;
        this.keys.add(e.code);
        if (KEYS[e.code]) e.preventDefault();
      },
      { signal },
    );
    window.addEventListener('keyup', (e) => this.keys.delete(e.code), { signal });
    window.addEventListener('blur', () => this.keys.clear(), { signal });
    element.addEventListener(
      'pointerdown',
      (e) => {
        if (!this.active || this.look) return;
        this.look = { id: e.pointerId, x: e.clientX, y: e.clientY };
        element.setPointerCapture(e.pointerId);
      },
      { signal },
    );
    element.addEventListener(
      'pointermove',
      (e) => {
        if (!this.active || this.look?.id !== e.pointerId) return;
        this.heading -= (e.clientX - this.look.x) * LOOK;
        this.pitch = THREE.MathUtils.clamp(this.pitch + (e.clientY - this.look.y) * LOOK, -1.4, 1.45);
        this.look = { id: e.pointerId, x: e.clientX, y: e.clientY };
        this.place();
      },
      { signal },
    );
    const letGo = (e: PointerEvent) => {
      if (this.look?.id === e.pointerId) this.look = null;
    };
    element.addEventListener('pointerup', letGo, { signal });
    element.addEventListener('pointercancel', letGo, { signal });
  }

  start(x: number, z: number, bearing: number): void {
    this.active = true;
    this.at.set(x, 0, z);
    this.heading = bearing * DEG;
    this.pitch = 0.06;
    this.last = 0;
    this.usualFov = this.camera.fov;
    this.camera.fov = FOV;
    this.camera.near = 0.08;
    this.camera.updateProjectionMatrix();
    this.place();
  }

  /** Ends the walk and tells where it ended. */
  stop(): { x: number; z: number; bearing: number } {
    this.active = false;
    this.look = null;
    this.keys.clear();
    stick.forward = 0;
    stick.right = 0;
    this.camera.fov = this.usualFov;
    this.camera.near = 0.2;
    this.camera.updateProjectionMatrix();
    return { x: this.at.x, z: this.at.z, bearing: (((this.heading / DEG) % 360) + 360) % 360 };
  }

  update(now: number): void {
    const seconds = this.last ? Math.min(0.1, (now - this.last) / 1000) : 0;
    this.last = now;
    let { forward, right } = stick;
    let turn = 0;
    for (const code of this.keys) {
      const [f, r, t] = KEYS[code] ?? [0, 0, 0];
      forward += f;
      right += r;
      turn += t;
    }
    if (!forward && !right && !turn) return;
    const fast = this.keys.has('ShiftLeft') || this.keys.has('ShiftRight');
    const pace = (fast ? RUN : WALK) * seconds * Math.min(1, Math.hypot(forward, right));
    const way = Math.hypot(forward, right) || 1;
    this.heading += Math.sign(turn) * KEY_TURN * seconds;
    const [sin, cos] = [Math.sin(this.heading), Math.cos(this.heading)];
    this.at.x += ((sin * forward + cos * right) / way) * pace;
    this.at.z += ((sin * right - cos * forward) / way) * pace;
    const far = Math.hypot(this.at.x, this.at.z);
    if (far > ROAM) this.at.multiplyScalar(ROAM / far);
    this.step += pace;
    this.place();
  }

  dispose(): void {
    this.abort.abort();
  }

  private place(): void {
    const { x, z } = this.at;
    const bob = this.calm ? 0 : Math.sin(this.step * 4.2) * 0.018;
    this.camera.position.set(x, this.groundAt(x, z) + EYES + bob, z);
    const flat = Math.cos(this.pitch);
    this.camera.lookAt(
      x + Math.sin(this.heading) * flat,
      this.camera.position.y + Math.sin(this.pitch),
      z - Math.cos(this.heading) * flat,
    );
    this.onChange();
  }
}

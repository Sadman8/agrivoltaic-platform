import * as THREE from 'three';
import type { GroundPoint } from '../types/platform';
import { stick } from './Walker';

/**
 * Shows the field over the picture of the camera: the phone's own sensors say which way it points,
 * and the person says where they stand. The sensors do not feel steps, so walking goes by the pad
 * on the screen or by asking the phone for its place again.
 */

const EYES = 1.55;
/** How much a usual phone camera sees along its longer side, in degrees. */
const FOV_LONG = 66;
const LOOK = 0.0032;
const PACE = 2.6;
const DEG = Math.PI / 180;

/** The camera of a phone looks out of its back, not out of its top. */
const OUT_OF_BACK = new THREE.Quaternion(-Math.SQRT1_2, 0, 0, Math.SQRT1_2);
const FORWARD = new THREE.Vector3(0, 0, 1);
const UP = new THREE.Vector3(0, 1, 0);

type AppleEvent = DeviceOrientationEvent & { webkitCompassHeading?: number };

/** Way the phone points, from the angles its sensors give. North is -z, as everywhere in the scene. */
export function turnOf(alpha: number, beta: number, gamma: number, screen: number, into = new THREE.Quaternion()): THREE.Quaternion {
  into.setFromEuler(new THREE.Euler(beta * DEG, alpha * DEG, -gamma * DEG, 'YXZ'));
  into.multiply(OUT_OF_BACK);
  return into.multiply(new THREE.Quaternion().setFromAxisAngle(FORWARD, -screen * DEG));
}

export class OnLand {
  active = false;
  private readonly at = new THREE.Vector3();
  private readonly turn = new THREE.Quaternion();
  /** What the person corrected by dragging, in radians. */
  private aside = 0;
  /** For computers without such sensors. */
  private pitch = -0.04;
  private sensors = false;
  /** Turns the free-running angle of iPhones to the north. */
  private north: number | null = null;
  private stop: AbortController | null = null;
  private look: { id: number; x: number; y: number } | null = null;
  private last = 0;
  private usual = { fov: 42, near: 0.2 };

  constructor(
    private readonly element: HTMLElement,
    private readonly camera: THREE.PerspectiveCamera,
    private readonly groundAt: (x: number, z: number) => number,
    private readonly onChange: () => void,
  ) {}

  start(at: GroundPoint, bearing: number): void {
    this.active = true;
    this.at.set(at.x, 0, at.z);
    this.aside = -bearing * DEG;
    this.pitch = -0.04;
    this.sensors = false;
    this.north = null;
    this.last = 0;
    this.usual = { fov: this.camera.fov, near: this.camera.near };
    this.camera.near = 0.08;
    this.stop = new AbortController();
    const { signal } = this.stop;

    // Where the phone knows the north, that event comes; others give an angle from any start.
    const absolute = 'ondeviceorientationabsolute' in window;
    window.addEventListener(absolute ? 'deviceorientationabsolute' : 'deviceorientation', (e) => this.sense(e as AppleEvent), { signal });

    const { element } = this;
    element.addEventListener('pointerdown', (e) => {
      if (this.look) return;
      this.look = { id: e.pointerId, x: e.clientX, y: e.clientY };
      element.setPointerCapture(e.pointerId);
    }, { signal });
    element.addEventListener('pointermove', (e) => {
      if (this.look?.id !== e.pointerId) return;
      this.aside += (e.clientX - this.look.x) * LOOK;
      if (!this.sensors) this.pitch = THREE.MathUtils.clamp(this.pitch + (e.clientY - this.look.y) * LOOK, -1.4, 1.4);
      this.look = { id: e.pointerId, x: e.clientX, y: e.clientY };
      this.place();
    }, { signal });
    const letGo = (e: PointerEvent) => {
      if (this.look?.id === e.pointerId) this.look = null;
    };
    element.addEventListener('pointerup', letGo, { signal });
    element.addEventListener('pointercancel', letGo, { signal });
    this.resize();
    this.place();
  }

  end(): { x: number; z: number; bearing: number } {
    this.active = false;
    this.stop?.abort();
    this.look = null;
    stick.forward = 0;
    stick.right = 0;
    const way = this.camera.getWorldDirection(new THREE.Vector3());
    this.camera.fov = this.usual.fov;
    this.camera.near = this.usual.near;
    this.camera.updateProjectionMatrix();
    return { x: this.at.x, z: this.at.z, bearing: (Math.atan2(way.x, -way.z) / DEG + 360) % 360 };
  }

  moveTo(at: GroundPoint): void {
    this.at.set(at.x, 0, at.z);
    this.place();
  }

  /** The video fills the screen, so its longer side decides how much is seen. */
  resize(): void {
    const { aspect } = this.camera;
    const long = Math.tan((FOV_LONG * DEG) / 2);
    this.camera.fov = (2 * Math.atan(aspect > 1 ? long / aspect : long)) / DEG;
    this.camera.updateProjectionMatrix();
  }

  update(now: number): void {
    const seconds = this.last ? Math.min(0.1, (now - this.last) / 1000) : 0;
    this.last = now;
    const { forward, right } = stick;
    if (!forward && !right) return;
    const way = this.camera.getWorldDirection(new THREE.Vector3());
    const flat = Math.hypot(way.x, way.z) || 1;
    const [x, z] = [way.x / flat, way.z / flat];
    this.at.x += (x * forward - z * right) * PACE * seconds;
    this.at.z += (z * forward + x * right) * PACE * seconds;
    this.place();
  }

  private sense({ alpha, beta, gamma, webkitCompassHeading }: AppleEvent): void {
    if (alpha === null || beta === null || gamma === null) return;
    if (!this.sensors) {
      // From here on the phone itself says where it points.
      this.sensors = true;
      this.aside = 0;
    }
    if (this.north === null && webkitCompassHeading !== undefined && webkitCompassHeading >= 0) {
      this.north = -(webkitCompassHeading + alpha) * DEG;
    }
    turnOf(alpha, beta, gamma, screen.orientation?.angle ?? 0, this.turn);
    this.place();
  }

  private place(): void {
    if (!this.active) return;
    const { x, z } = this.at;
    this.camera.position.set(x, this.groundAt(x, z) + EYES, z);
    const around = new THREE.Quaternion().setFromAxisAngle(UP, this.aside + (this.north ?? 0));
    if (this.sensors) this.camera.quaternion.copy(around).multiply(this.turn);
    else this.camera.quaternion.copy(around).multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), this.pitch));
    this.onChange();
  }
}

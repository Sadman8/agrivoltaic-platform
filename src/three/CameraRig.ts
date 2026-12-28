import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import type { FieldView } from '../maps/layerSync';

const FOV = 42;
/** The camera stays at least this far above the ground, in metres. */
const EYE_LEVEL = 0.55;
const DEG = Math.PI / 180;
/** How far the camera may wander from the farm, in metres. */
const ROAM = 170;

interface Pose {
  target: THREE.Vector3;
  distance: number;
  /** Compass direction the camera looks, in degrees. */
  azimuth: number;
  /** Degrees above the horizon: 90 looks straight down. */
  elevation: number;
}

function easeInOutCubic(t: number): number {
  return t < 0.5 ? 4 * t ** 3 : 1 - (-2 * t + 2) ** 3 / 2;
}

/** Perspective camera with orbit controls and smooth flights between two poses. */
export class CameraRig {
  readonly camera = new THREE.PerspectiveCamera(FOV, 1, 0.2, 1600);
  readonly controls: OrbitControls;
  private flight: { from: Pose; to: Pose; start: number; duration: number } | null = null;
  /** True while the person, not the app, is moving the camera. */
  private userDriving = false;

  constructor(
    element: HTMLElement,
    private readonly groundAt: (x: number, z: number) => number,
    private readonly onUserMove: (view: FieldView) => void,
    private readonly onChange: () => void,
  ) {
    this.controls = new OrbitControls(this.camera, element);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.08;
    this.controls.screenSpacePanning = false;
    this.controls.minDistance = 1.6;
    this.controls.maxDistance = 420;
    this.controls.minPolarAngle = 0.01;
    // Stop just above the ground, so the camera never dips under the field.
    this.controls.maxPolarAngle = Math.PI / 2 - 0.02;
    this.controls.addEventListener('start', () => {
      this.flight = null;
      this.userDriving = true;
    });
    this.controls.addEventListener('change', () => {
      const t = this.controls.target;
      t.set(
        THREE.MathUtils.clamp(t.x, -ROAM, ROAM),
        THREE.MathUtils.clamp(t.y, 0, 6),
        THREE.MathUtils.clamp(t.z, -ROAM, ROAM),
      );
      this.onChange();
      if (this.userDriving) this.onUserMove(this.view());
    });
  }

  /** Moves one step; returns true while a flight is under way. */
  update(now: number): boolean {
    if (this.flight) {
      const { from, to, start, duration } = this.flight;
      const t = Math.min(1, (now - start) / duration);
      const k = easeInOutCubic(t);
      const turn = ((((to.azimuth - from.azimuth) % 360) + 540) % 360) - 180;
      this.apply({
        target: from.target.clone().lerp(to.target, k),
        distance: from.distance * (to.distance / from.distance) ** k,
        azimuth: from.azimuth + turn * k,
        elevation: from.elevation + (to.elevation - from.elevation) * k,
      });
      if (t >= 1) this.flight = null;
    }
    this.controls.update();
    const eye = this.camera.position;
    const floor = this.groundAt(eye.x, eye.z) + EYE_LEVEL;
    if (eye.y < floor) {
      eye.y = floor;
      this.camera.lookAt(this.controls.target);
    }
    // From high up nothing is close by. Starting to draw further away then keeps thin parts,
    // such as solar glass on its frame, from flickering through each other.
    const near = THREE.MathUtils.clamp((eye.y - floor) * 0.09, 0.2, 3);
    if (Math.abs(near - this.camera.near) > this.camera.near * 0.1) {
      this.camera.near = near;
      this.camera.updateProjectionMatrix();
    }
    return this.flight !== null;
  }

  flyTo(
    target: { x: number; y: number; z: number },
    distance: number,
    azimuth: number,
    elevation: number,
    duration = 1200,
  ): void {
    this.userDriving = false;
    const to: Pose = {
      target: new THREE.Vector3(target.x, target.y, target.z),
      distance,
      azimuth,
      elevation,
    };
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      this.flight = null;
      this.apply(to);
      return;
    }
    this.flight = { from: this.pose(), to, start: performance.now(), duration };
    this.onChange();
  }

  /** Hands the camera to someone who goes for a walk. */
  pause(): void {
    this.flight = null;
    this.userDriving = false;
    this.controls.enabled = false;
  }

  /** Takes the camera back and rises above the spot where the walk ended. */
  resume(at: { x: number; z: number; bearing: number }): void {
    this.controls.enabled = true;
    const a = at.bearing * DEG;
    const ahead = 9;
    this.controls.target.set(at.x + Math.sin(a) * ahead, 1.5, at.z - Math.cos(a) * ahead);
    this.flyTo(this.controls.target, 60, at.bearing, 24, 1100);
  }

  /** Shows the same ground as the 2D map did. */
  matchView(view: FieldView, elevation: number): void {
    this.userDriving = false;
    this.flight = null;
    this.apply({
      target: new THREE.Vector3(view.x, 0, view.z),
      distance: this.distanceFor(view.span),
      azimuth: view.bearing,
      elevation,
    });
  }

  view(): FieldView {
    const p = this.pose();
    return {
      x: p.target.x,
      z: p.target.z,
      span: 2 * p.distance * Math.tan((FOV * DEG) / 2),
      bearing: p.azimuth,
    };
  }

  /** Metres between the camera and the point it turns around. */
  distance(): number {
    return this.camera.position.distanceTo(this.controls.target);
  }

  distanceFor(span: number): number {
    const d = span / (2 * Math.tan((FOV * DEG) / 2));
    return THREE.MathUtils.clamp(d, this.controls.minDistance, this.controls.maxDistance);
  }

  resize(aspect: number): void {
    this.camera.aspect = aspect;
    this.camera.updateProjectionMatrix();
  }

  dispose(): void {
    this.controls.dispose();
  }

  private pose(): Pose {
    const offset = this.camera.position.clone().sub(this.controls.target);
    const distance = offset.length() || 1;
    return {
      target: this.controls.target.clone(),
      distance,
      azimuth: (Math.atan2(-offset.x, offset.z) / DEG + 360) % 360,
      elevation: Math.asin(THREE.MathUtils.clamp(offset.y / distance, -1, 1)) / DEG,
    };
  }

  private apply(p: Pose): void {
    const e = Math.min(89.3, p.elevation) * DEG;
    const a = p.azimuth * DEG;
    this.controls.target.copy(p.target);
    this.camera.position.set(
      p.target.x - Math.sin(a) * Math.cos(e) * p.distance,
      p.target.y + Math.sin(e) * p.distance,
      p.target.z + Math.cos(a) * Math.cos(e) * p.distance,
    );
    this.camera.lookAt(p.target);
    this.onChange();
  }
}

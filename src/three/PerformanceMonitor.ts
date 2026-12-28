import type * as THREE from 'three';

const STEPS = [1, 0.8, 0.62];
const WINDOW = 40;
const TOO_SLOW_MS = 1000 / 38;

/** Lowers resolution and model detail when frames take too long. Resolution never exceeds 2x. */
export class PerformanceMonitor {
  private last = 0;
  private total = 0;
  private count = 0;
  private step = 0;

  /** 1 for full detail, lower on slower computers. */
  get quality(): number {
    return STEPS[this.step];
  }

  constructor(private readonly renderer: THREE.WebGLRenderer) {
    this.applyRatio();
  }

  /** Call after each drawn frame. Returns true when the resolution changed. */
  sample(now: number): boolean {
    const delta = now - this.last;
    this.last = now;
    // Long gaps mean the scene was idle, not slow.
    if (delta > 200) {
      this.total = this.count = 0;
      return false;
    }
    this.total += delta;
    if (++this.count < WINDOW) return false;
    const average = this.total / this.count;
    this.total = this.count = 0;
    if (average > TOO_SLOW_MS && this.step < STEPS.length - 1) {
      this.step++;
      this.applyRatio();
      return true;
    }
    return false;
  }

  private applyRatio(): void {
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2) * STEPS[this.step]);
  }
}

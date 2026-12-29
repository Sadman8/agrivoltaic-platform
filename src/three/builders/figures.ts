import * as THREE from 'three';
import type { Walks } from '../../data/watch';
import { made, Shape } from '../kit';

/** People, animals and things that lie in the way. They look along -z, like north on the map. */

export interface Figure {
  body: THREE.Group;
  /** Moves the legs and arms; `t` in seconds. */
  step: (t: number, moving: boolean) => void;
}

/** A part that swings around its upper end. */
function hung(shape: Shape, x: number, y: number, z: number): THREE.Group {
  const group = new THREE.Group();
  group.position.set(x, y, z);
  group.add(made(shape));
  return group;
}

const SKIN = '#9a6a48';

export function person(shirt = '#c4512f', waves = false): Figure {
  const body = new THREE.Group();
  const s = new Shape();
  // Trunk, neck and head under a straw hat.
  s.limb(0.155, 0.3, shirt, 0, 1.2, 0, [0, 0, 0], [1.12, 1, 0.74]).limb(0.13, 0.1, '#33475c', 0, 0.95, 0, [0, 0, 0], [1.15, 1, 0.82]).ring(0.135, 0.018, '#4a3524', 0, 0.99, 0, [Math.PI / 2, 0, 0]);
  s.rod(0.05, 0.1, SKIN, 0, 1.45, 0).ball(0.105, SKIN, 0, 1.58, 0, [0.88, 1.12, 0.98]).ball(0.107, '#1d1714', 0, 1.62, 0.018, [0.9, 0.98, 0.95]).ball(0.018, SKIN, 0, 1.57, -0.104);
  s.rod(0.24, 0.018, '#d9bd79', 0, 1.66, 0, undefined, 0.2, 28).rod(0.115, 0.11, '#d9bd79', 0, 1.71, 0, undefined, 0.09, 24).ring(0.113, 0.012, '#7a3324', 0, 1.675, 0, [Math.PI / 2, 0, 0]);
  body.add(made(s));
  const leg = (x: number) => hung(new Shape().limb(0.07, 0.32, '#33475c', 0, -0.2, 0).limb(0.055, 0.32, '#33475c', 0, -0.58, 0).box(0.1, 0.09, 0.26, '#26211d', 0, -0.83, -0.05), x, 0.88, 0);
  const arm = (x: number) => hung(new Shape().limb(0.048, 0.2, shirt, 0, -0.13, 0).limb(0.038, 0.22, SKIN, 0, -0.4, -0.02, [0.12, 0, 0]).ball(0.045, SKIN, 0, -0.57, -0.04), x, 1.38, 0);
  const [l, r, a, b] = [leg(-0.09), leg(0.09), arm(-0.23), arm(0.23)];
  body.add(l, r, a, b);
  return {
    body,
    step: (t, moving) => {
      const swing = moving ? Math.sin(t * 6.4) * 0.55 : 0;
      [l.rotation.x, r.rotation.x] = [swing, -swing];
      a.rotation.x = -swing * 0.7;
      b.rotation.x = waves ? 2.5 : swing * 0.7;
      b.rotation.z = waves ? 0.35 + Math.sin(t * 4) * 0.25 : 0;
      a.rotation.z = -0.06;
      body.position.y = moving ? Math.abs(Math.cos(t * 6.4)) * 0.025 : 0;
    },
  };
}

function fourLegs(body: THREE.Group, legs: THREE.Group[], tail: THREE.Group, head: THREE.Group, pace: number): Figure {
  body.add(...legs, tail, head);
  return {
    body,
    step: (t, moving) => {
      legs.forEach((leg, i) => (leg.rotation.x = moving ? Math.sin(t * pace + (i === 0 || i === 3 ? 0 : Math.PI)) * 0.42 : 0));
      tail.rotation.z = Math.sin(t * 2.6) * 0.3;
      // It grazes when it stands still.
      head.rotation.x += ((moving ? 0 : -0.75 - Math.sin(t * 1.5) * 0.06) - head.rotation.x) * 0.06;
    },
  };
}

function cow(): Figure {
  const [hide, dark, pale] = ['#a8683c', '#6b3d22', '#e9dccb'];
  const body = new THREE.Group();
  const s = new Shape();
  s.limb(0.33, 0.85, hide, 0, 1.05, 0, [Math.PI / 2, 0, 0], [0.92, 1, 1.06]).ball(0.3, hide, 0, 1.13, 0.5, [0.95, 0.95, 0.85]).ball(0.31, hide, 0, 1.12, -0.42, [0.9, 1.02, 0.95]).ball(0.17, dark, 0, 1.42, -0.4, [0.7, 0.8, 1.1]);
  s.ball(0.2, pale, 0, 0.8, 0.1, [0.85, 0.4, 2]).ball(0.12, '#d79c8a', 0, 0.74, 0.42, [1, 0.8, 1]).box(0.05, 0.05, 0.9, dark, 0, 1.41, 0.08).ball(0.2, pale, 0.2, 1.1, 0.2, [0.6, 0.8, 1.1]).ball(0.16, pale, -0.23, 1.0, -0.1, [0.5, 0.9, 1.2]);
  body.add(made(s));
  const leg = (x: number, z: number) => hung(new Shape().limb(0.1, 0.24, hide, 0, -0.14, 0, undefined, [0.85, 1, 1.15]).limb(0.052, 0.34, dark, 0, -0.5, 0).rod(0.062, 0.1, '#241c17', 0, -0.76, -0.01), x, 0.81, z);
  const head = hung(new Shape().limb(0.14, 0.34, hide, 0, 0.12, -0.2, [-0.95, 0, 0], [0.72, 1, 1]).limb(0.115, 0.2, hide, 0, 0.24, -0.52, [-1.75, 0, 0], [0.95, 1, 0.95]).ball(0.1, pale, 0, 0.17, -0.72, [1, 0.8, 0.8]).box(0.02, 0.1, 0.12, pale, 0, 0.36, -0.5)
    .add(new THREE.ConeGeometry(0.03, 0.2, 10), '#efe6d0', -0.12, 0.42, -0.36, [0, 0, 0.6]).add(new THREE.ConeGeometry(0.03, 0.2, 10), '#efe6d0', 0.12, 0.42, -0.36, [0, 0, -0.6])
    .ball(0.075, hide, -0.18, 0.3, -0.34, [1.2, 0.45, 0.55]).ball(0.075, hide, 0.18, 0.3, -0.34, [1.2, 0.45, 0.55]).ball(0.018, '#0d0b0a', -0.105, 0.3, -0.52).ball(0.018, '#0d0b0a', 0.105, 0.3, -0.52), 0, 1.15, -0.62);
  const tail = hung(new Shape().limb(0.018, 0.55, dark, 0, -0.3, 0.02).ball(0.045, '#241c17', 0, -0.62, 0.02, [1, 1.8, 1]), 0, 1.25, 0.76);
  return fourLegs(body, [leg(-0.18, -0.45), leg(0.18, -0.45), leg(-0.18, 0.5), leg(0.18, 0.5)], tail, head, 5);
}

function dog(): Figure {
  const [coat, dark] = ['#b98d5b', '#5a4029'];
  const body = new THREE.Group();
  body.add(made(new Shape().limb(0.105, 0.34, coat, 0, 0.44, 0.02, [Math.PI / 2, 0, 0], [0.86, 1, 1]).ball(0.125, coat, 0, 0.45, -0.17, [0.85, 1.08, 1]).ball(0.09, '#e6d6bd', 0, 0.37, -0.18, [0.7, 0.8, 1])));
  const leg = (x: number, z: number) => hung(new Shape().limb(0.036, 0.1, coat, 0, -0.06, 0).limb(0.02, 0.18, coat, 0, -0.25, 0).ball(0.03, '#e6d6bd', 0, -0.37, -0.012, [0.9, 0.6, 1.3]), x, 0.39, z);
  const head = hung(new Shape().limb(0.055, 0.12, coat, 0, 0.05, -0.05, [-0.7, 0, 0]).ball(0.085, coat, 0, 0.15, -0.13).limb(0.036, 0.09, coat, 0, 0.125, -0.23, [Math.PI / 2, 0, 0]).ball(0.02, '#17110e', 0, 0.135, -0.3).ball(0.045, dark, -0.066, 0.205, -0.11, [0.5, 1.1, 0.8]).ball(0.045, dark, 0.066, 0.205, -0.11, [0.5, 1.1, 0.8]).ball(0.01, '#0d0b0a', -0.04, 0.17, -0.205).ball(0.01, '#0d0b0a', 0.04, 0.17, -0.205), 0, 0.5, -0.24);
  const tail = hung(new Shape().limb(0.02, 0.2, coat, 0, 0.1, 0.05, [0.5, 0, 0]), 0, 0.5, 0.27);
  return fourLegs(body, [leg(-0.06, -0.17), leg(0.06, -0.17), leg(-0.06, 0.2), leg(0.06, 0.2)], tail, head, 11);
}

export const figureOf = (as: Walks): Figure => ({ person: () => person('#3d6b8f'), cow, dog })[as]();

/** A broken branch with leaves, lying flat; about two metres long. */
export function branch(): THREE.Mesh {
  const s = new Shape().hose([[-0.95, 0.05, 0.1], [-0.4, 0.09, -0.05], [0.2, 0.06, 0.08], [0.85, 0.1, -0.1]], 0.036, '#5f4630');
  const twigs: [number, number, number, number][] = [[-0.5, 0.08, 0.6, 0.55], [-0.2, 0.08, -0.6, 0.6], [0.15, 0.07, 0.75, 0.5], [0.45, 0.08, -0.7, 0.55], [0.8, 0.1, 0.35, 0.4], [0.7, 0.1, -0.3, 0.35]];
  for (const [x, y, angle, long] of twigs) {
    const [ex, ez] = [x + Math.cos(angle) * long, Math.sin(angle) * long];
    s.hose([[x, y, 0], [(x + ex) / 2, y + 0.06, ez / 2], [ex, y + 0.03, ez]], 0.012, '#6d5238');
    for (let i = 0; i < 9; i++) {
      const t = 0.25 + i * 0.09;
      const a = angle + (i % 2 ? 0.9 : -0.9);
      s.ball(0.1, ['#5f8a35', '#4c7a2c', '#7a9a40'][i % 3], x + (ex - x) * t + Math.cos(a) * 0.08, y + 0.04 + (i % 3) * 0.02, ez * t + Math.sin(a) * 0.08, [1, 0.1, 0.45], [0.2 * (i % 2), -a, 0.15]);
    }
  }
  return made(s);
}

/** A ladder that leans against the edge of a panel row at this height. */
export function ladder(height: number): THREE.Mesh {
  const long = height * 1.12 + 0.5;
  const s = new Shape();
  for (const z of [-0.2, 0.2]) s.box(0.06, long, 0.03, '#c8ced1', 0, long / 2, z).box(0.09, 0.05, 0.05, '#26292b', 0, 0.02, z);
  for (let y = 0.28; y < long - 0.1; y += 0.28) s.box(0.045, 0.03, 0.4, '#aeb6ba', 0, y, 0);
  s.box(0.065, 0.14, 0.034, '#e0682a', 0, 1.3, 0.2);
  const mesh = made(s);
  mesh.rotation.z = -Math.acos(Math.min(1, height / (long - 0.3)));
  return mesh;
}

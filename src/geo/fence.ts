import type { GroundPoint } from '../types/platform';

/** Half the width of the gate that closes the track, posts included. */
const GATE_HALF = 3.05;

interface Fencing {
  /** Straight lengths of fence. */
  runs: [GroundPoint, GroundPoint][];
  /** Where the track goes through, west to east. */
  gates: number[];
}

/** Follows the outline of the field and leaves a gate wherever the track crosses it. */
export function fenceAround(outline: GroundPoint[]): Fencing {
  const runs: Fencing['runs'] = [];
  const gates: number[] = [];
  // First cut the outline where it enters or leaves the strip that the gates need.
  const points: GroundPoint[] = [];
  outline.forEach((a, i) => {
    const b = outline[(i + 1) % outline.length];
    points.push(a);
    const cuts = [-GATE_HALF, GATE_HALF]
      .filter((z) => (a.z - z) * (b.z - z) < 0)
      .map((z) => (z - a.z) / (b.z - a.z))
      .sort((p, q) => p - q);
    for (const t of cuts) points.push({ x: a.x + (b.x - a.x) * t, z: a.z + (b.z - a.z) * t });
  });
  const clear = (p: GroundPoint) => Math.abs(p.z) >= GATE_HALF - 0.001;
  const start = points.findIndex(clear);
  let last = points[start];
  let inGap = false;
  for (let i = 1; i <= points.length; i++) {
    const p = points[(start + i) % points.length];
    const middle = (points[(start + i - 1) % points.length].z + p.z) / 2;
    if (Math.abs(middle) < GATE_HALF) inGap = true;
    if (!clear(p)) continue;
    if (!inGap) runs.push([last, p]);
    else if (last.z * p.z > 0) {
      // It only came near the track and turned back.
      runs.push([last, p]);
    } else {
      const x = (last.x + p.x) / 2;
      gates.push(x);
      runs.push([last, { x, z: last.z }], [{ x, z: p.z }, p]);
    }
    last = p;
    inGap = false;
  }
  return { runs: runs.filter(([a, b]) => Math.hypot(a.x - b.x, a.z - b.z) > 0.3), gates };
}

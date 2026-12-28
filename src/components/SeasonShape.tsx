import { useId } from 'react';
import { sizeAt, type Season } from '../data/growthModel';

/**
 * One season as a shape: it starts as thin as a seedling, swells as the plants grow, and turns
 * gold while the crop is ripe. Drawn in days across and 0 to 1 up, inside a larger SVG.
 */
export function SeasonShape({ season, color, from }: { season: Season; color: string; from: number }) {
  const id = useId();
  const { planted, ready, end, age } = season;
  const last = age.length - 1;
  const points: string[] = [];
  for (let i = 0; i <= last; i += 2) {
    points.push(`${planted + i - from},${(1 - sizeAt(season, i)).toFixed(3)}`);
  }
  const top = (1 - sizeAt(season, last)).toFixed(3);
  points.push(`${planted + last - from},${top}`);
  const x0 = planted - from;
  return (
    <g>
      <defs>
        <linearGradient id={id}>
          <stop offset="0" stopColor={color} stopOpacity="0.55" />
          <stop offset="1" stopColor={color} />
        </linearGradient>
      </defs>
      <polygon points={`${x0},1 ${points.join(' ')} ${planted + last - from},1`} fill={`url(#${id})`} />
      {ready !== null && (
        <rect
          x={ready - from}
          y={top}
          width={end - ready}
          height={1 - Number(top)}
          fill="var(--color-sun)"
        />
      )}
    </g>
  );
}

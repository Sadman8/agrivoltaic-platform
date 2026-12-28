import { COLORS } from '../maps/layerSync';
import type { GroundRect, SiteLayout } from '../types/platform';

/** The field from above, north at the top. */
export function FieldPlan({ layout, className, numbers }: { layout: SiteLayout; className: string; numbers?: boolean }) {
  const { boundary: b, outline, road, yard } = layout.site;
  const rect = (r: GroundRect) => ({
    x: r.minX,
    y: r.minZ,
    width: r.maxX - r.minX,
    height: r.maxZ - r.minZ,
  });
  const { width } = layout.tracker;
  const east = Math.max(b.maxX, yard.maxX);
  const south = Math.max(b.maxZ, yard.maxZ);
  return (
    <svg
      viewBox={`${b.minX - 2} ${b.minZ - 2} ${east - b.minX + 4} ${south - b.minZ + 4}`}
      className={`rounded bg-[#93a666] ${className}`}
      role="img"
      aria-label="Plan of the field from above, north at the top"
    >
      <rect {...rect({ ...road, maxX: east })} fill={COLORS.road} />
      <rect {...rect(yard)} fill={COLORS.road} />
      <polygon
        points={outline.map((p) => `${p.x},${p.z}`).join(' ')}
        fill="none"
        stroke={COLORS.boundary}
        strokeWidth="0.8"
        strokeDasharray="3 2"
      />
      {layout.zones.flatMap((z) =>
        z.strips.map((s, i) => <rect key={`${z.id}-${i}`} {...rect(s)} fill={z.color} />),
      )}
      {layout.rows.map(({ id, center, length }) => (
        <g key={id}>
          <rect
            x={center.x - width / 2}
            y={center.z - length / 2}
            width={width}
            height={length}
            fill={COLORS.panel}
            opacity="0.85"
          />
          {numbers && (
            <text x={center.x} y={center.z + 1} textAnchor="middle" fontSize="2.9" fontWeight="600" fill="#fff">
              {id.slice(2)}
            </text>
          )}
        </g>
      ))}
    </svg>
  );
}

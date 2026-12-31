import type { ReactNode } from 'react';
import { FREE_COLORS } from '../data/freeAreas';
import { COLORS } from '../maps/layerSync';
import type { GroundPoint, GroundRect, SiteLayout } from '../types/platform';

/** The field from above, north at the top. */
export function FieldPlan(props: {
  layout: SiteLayout;
  className: string;
  numbers?: boolean;
  /** Drawn on top, in metres. */
  children?: ReactNode;
  /** Called with the place someone clicks. */
  onPoint?: (at: GroundPoint) => void;
}) {
  const { layout, className, numbers, children, onPoint } = props;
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
      className={`rounded bg-[#93a666] ${onPoint ? 'cursor-crosshair' : ''} ${className}`}
      onClick={
        onPoint &&
        ((e) => {
          const toField = e.currentTarget.getScreenCTM()?.inverse();
          if (!toField) return;
          const { x, y } = new DOMPoint(e.clientX, e.clientY).matrixTransform(toField);
          const inside = (v: number, low: number, high: number) => Math.max(low, Math.min(high, v));
          onPoint({ x: inside(x, b.minX, east), z: inside(y, b.minZ, south) });
        })
      }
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
      {layout.site.free?.map((f) => (
        <polygon key={f.id} points={f.shape.map((p) => `${p.x},${p.z}`).join(' ')} fill={FREE_COLORS[f.kind]} fillOpacity={f.kind === 'open' ? 0.35 : 0.95} stroke="#fff" strokeWidth="0.4" />
      ))}
      {layout.rows.map(({ id, center, length, turn }) => (
        <g key={id}>
          <rect
            x={center.x - width / 2}
            y={center.z - length / 2}
            width={width}
            height={length}
            transform={turn ? `rotate(${turn} ${center.x} ${center.z})` : undefined}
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
      {children}
    </svg>
  );
}

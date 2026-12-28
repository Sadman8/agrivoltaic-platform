import type { GroundPoint, GroundRect, LngLat } from '../types/platform';

/** WGS84 equatorial radius in metres, the same sphere MapLibre uses. */
const EARTH_RADIUS = 6378137;
const DEG = Math.PI / 180;

/** Longitude/latitude to local metres. North is -z, so the scene matches Three.js axes. */
export function lngLatToGround(p: LngLat, origin: LngLat): GroundPoint {
  return {
    x: (p.lng - origin.lng) * DEG * EARTH_RADIUS * Math.cos(origin.lat * DEG),
    z: -(p.lat - origin.lat) * DEG * EARTH_RADIUS,
  };
}

export function groundToLngLat(p: GroundPoint, origin: LngLat): LngLat {
  return {
    lng: origin.lng + p.x / (DEG * EARTH_RADIUS * Math.cos(origin.lat * DEG)),
    lat: origin.lat - p.z / (DEG * EARTH_RADIUS),
  };
}

/** Closed GeoJSON ring for a ground rectangle. */
export function rectToRing(rect: GroundRect, origin: LngLat): [number, number][] {
  const corners: GroundPoint[] = [
    { x: rect.minX, z: rect.maxZ },
    { x: rect.maxX, z: rect.maxZ },
    { x: rect.maxX, z: rect.minZ },
    { x: rect.minX, z: rect.minZ },
    { x: rect.minX, z: rect.maxZ },
  ];
  return corners.map((c) => {
    const p = groundToLngLat(c, origin);
    return [p.lng, p.lat];
  });
}

/** Map zoom at which `spanMeters` of ground fills `viewportPx` pixels from top to bottom. */
export function spanToZoom(spanMeters: number, viewportPx: number, lat: number): number {
  const metersPerPixel = spanMeters / viewportPx;
  return Math.log2((2 * Math.PI * EARTH_RADIUS * Math.cos(lat * DEG)) / (512 * metersPerPixel));
}

export function zoomToSpan(zoom: number, viewportPx: number, lat: number): number {
  const metersPerPixel = (2 * Math.PI * EARTH_RADIUS * Math.cos(lat * DEG)) / (512 * 2 ** zoom);
  return metersPerPixel * viewportPx;
}

import * as maplibregl from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';
import workerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?url';
import type { Feature } from 'geojson';
import { useEffect, useRef, useState } from 'react';
import { COLORS } from '../maps/layerSync';
import type { LngLat } from '../types/platform';

maplibregl.setWorkerUrl(workerUrl);

/** Further out than this a click would be many metres off. */
const CLOSE_ENOUGH = 14;

function drawing(corners: LngLat[]): Feature {
  const line = corners.map((c) => [c.lng, c.lat]);
  return {
    type: 'Feature',
    properties: {},
    geometry:
      corners.length > 2
        ? { type: 'Polygon', coordinates: [[...line, line[0]]] }
        : { type: 'LineString', coordinates: line.length > 1 ? line : [] },
  };
}

/** A street map to draw the corners of a field on. Corners can be dragged afterwards. */
export default function ShapeMap(props: {
  corners: LngLat[];
  /** Where the map starts, and goes to while nothing is drawn. */
  center: LngLat | null;
  onChange: (corners: LngLat[]) => void;
}) {
  const { corners, center } = props;
  const host = useRef<HTMLDivElement>(null);
  const map = useRef<maplibregl.Map | null>(null);
  const markers = useRef<maplibregl.Marker[]>([]);
  const latest = useRef(props);
  latest.current = props;
  const [far, setFar] = useState(false);

  useEffect(() => {
    const { corners: first, center: start } = latest.current;
    const m = new maplibregl.Map({
      container: host.current!,
      style: {
        version: 8,
        sources: {
          street: {
            type: 'raster',
            tiles: ['https://tile.openstreetmap.org/{z}/{x}/{y}.png'],
            tileSize: 256,
            maxzoom: 19,
            attribution:
              '© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
          },
          shape: { type: 'geojson', data: drawing(first) },
        },
        layers: [
          { id: 'street', type: 'raster', source: 'street' },
          {
            id: 'fill',
            type: 'fill',
            source: 'shape',
            filter: ['==', ['geometry-type'], 'Polygon'],
            paint: { 'fill-color': COLORS.panel, 'fill-opacity': 0.25 },
          },
          {
            id: 'line',
            type: 'line',
            source: 'shape',
            paint: { 'line-color': COLORS.boundary, 'line-width': 3 },
          },
        ],
      },
      center: start ? [start.lng, start.lat] : [15, 25],
      zoom: start ? 16 : 1.2,
      maxZoom: 21,
      maxPitch: 0,
      dragRotate: false,
      attributionControl: { compact: false },
    });
    m.touchZoomRotate.disableRotation();
    m.addControl(new maplibregl.NavigationControl({ showCompass: false }), 'top-right');
    if (first.length) {
      const box = new maplibregl.LngLatBounds();
      for (const c of first) box.extend([c.lng, c.lat]);
      m.fitBounds(box, { padding: 40, animate: false, maxZoom: 18 });
    }
    m.on('click', (e) => {
      const close = m.getZoom() >= CLOSE_ENOUGH;
      setFar(!close);
      if (!close) return;
      const { lng, lat } = e.lngLat.wrap();
      latest.current.onChange([...latest.current.corners, { lng, lat }]);
    });
    m.on('zoomend', () => {
      if (m.getZoom() >= CLOSE_ENOUGH) setFar(false);
    });
    m.getCanvas().style.cursor = 'crosshair';
    map.current = m;
    return () => {
      map.current = null;
      markers.current = [];
      m.remove();
    };
  }, []);

  useEffect(() => {
    const m = map.current;
    if (!m) return;
    const show = () => (m.getSource('shape') as maplibregl.GeoJSONSource | undefined)?.setData(drawing(corners));
    if (m.isStyleLoaded()) show();
    else void m.once('load', show);

    while (markers.current.length > corners.length) markers.current.pop()!.remove();
    corners.forEach((c, i) => {
      const known = markers.current[i];
      if (known) {
        known.setLngLat([c.lng, c.lat]);
        return;
      }
      const el = document.createElement('div');
      el.className = 'shape-corner';
      el.setAttribute('aria-label', `Corner ${i + 1}`);
      // A click on a corner is meant for that corner, not for a new one.
      el.addEventListener('click', (e) => e.stopPropagation());
      const marker = new maplibregl.Marker({ element: el, draggable: true }).setLngLat([c.lng, c.lat]).addTo(m);
      marker.on('drag', () => {
        const { lng, lat } = marker.getLngLat();
        latest.current.onChange(latest.current.corners.map((old, j) => (j === i ? { lng, lat } : old)));
      });
      markers.current.push(marker);
    });
  }, [corners]);

  const lat = center?.lat;
  const lng = center?.lng;
  useEffect(() => {
    if (lat === undefined || lng === undefined || latest.current.corners.length) return;
    map.current?.jumpTo({ center: [lng, lat], zoom: Math.max(16, map.current.getZoom()) });
  }, [lat, lng]);

  return (
    <div className="relative">
      <div ref={host} className="h-80 w-full rounded" aria-label="Street map. Click the corners of the field." />
      {far && (
        <p role="status" className="absolute top-2 left-2 rounded-md border border-accent bg-paper px-2.5 py-1.5 text-sm">
          Zoom in until you can see the field, then click its corners.
        </p>
      )}
    </div>
  );
}

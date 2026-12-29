import type { Feature, FeatureCollection, Geometry } from 'geojson';
import * as maplibregl from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';
import workerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?url';
import { useEffect, useRef } from 'react';
import { panelAt, panelOffset } from '../data/panelHealth';
import { BAY_LENGTH } from '../data/panels';
import { dragRow } from '../data/rowEdits';
import { groundToLngLat, lngLatToGround, rectToRing, spanToZoom, zoomToSpan } from '../geo/projection';
import { dailyLight } from '../geo/shadeModel';
import { borderOf } from '../geo/shapes';
import { siteClock } from '../geo/sunPosition';
import { usePlatformStore, type PlatformState } from '../store/usePlatformStore';
import type {
  EntityType,
  GroundPoint,
  GroundRect,
  PanelRow,
  SelectedEntity,
  SiteLayout,
} from '../types/platform';
import { countrysideSize, paintCountryside } from './groundPainter';
import {
  bedColor,
  COLORS,
  locateEntity,
  middleOf,
  paintDailyLight,
  STATUS_COLORS,
  viewLink,
  type FieldView,
} from './layerSync';

maplibregl.setWorkerUrl(workerUrl);

type Corners = [[number, number], [number, number], [number, number], [number, number]];

/** Everything the map draws for one field. */
function mapPieces(layout: SiteLayout) {
  const { origin, timeZone, boundary, outline, road } = layout.site;
  const lngLat = (p: GroundPoint): [number, number] => {
    const { lng, lat } = groundToLngLat(p, origin);
    return [lng, lat];
  };

  /** Picture corners in the order MapLibre wants: top left, top right, bottom right, bottom left. */
  function corners(r: GroundRect): Corners {
    const at = (x: number, z: number) => lngLat({ x, z });
    return [at(r.minX, r.minZ), at(r.maxX, r.minZ), at(r.maxX, r.maxZ), at(r.minX, r.maxZ)];
  }

  function collection(features: Feature[]): FeatureCollection {
    return { type: 'FeatureCollection', features };
  }

  function feature(geometry: Geometry, properties: Record<string, unknown> = {}): Feature {
    return { type: 'Feature', geometry, properties };
  }

  function rectFeature(rect: GroundRect, properties: Record<string, unknown> = {}): Feature {
    return feature({ type: 'Polygon', coordinates: [rectToRing(rect, origin)] }, properties);
  }

  function rowRect({ center: c, length }: PanelRow, pad = 0): GroundRect {
    const { width } = layout.tracker;
    return {
      minX: c.x - width / 2 - pad,
      maxX: c.x + width / 2 + pad,
      minZ: c.z - length / 2 - pad,
      maxZ: c.z + length / 2 + pad,
    };
  }

  const rowFeatures = () =>
    collection(layout.rows.map((r) => rectFeature(rowRect(r), { id: r.id })));

  function zoneFeatures(s: PlatformState): FeatureCollection {
    return collection(
      layout.zones.map((z) =>
        feature(
          { type: 'MultiPolygon', coordinates: z.strips.map((r) => [rectToRing(r, origin)]) },
          { id: z.id, color: bedColor(z, s.cropTint, s.telemetry) },
        ),
      ),
    );
  }

  function sensorFeatures(s: PlatformState): FeatureCollection {
    return collection(
      layout.sensors.map((n) => {
        const p = groundToLngLat(n.position, origin);
        const status = s.telemetry?.sensors[n.id].status ?? 'nominal';
        return feature(
          { type: 'Point', coordinates: [p.lng, p.lat] },
          { id: n.id, color: STATUS_COLORS[status] },
        );
      }),
    );
  }

  function selectionFeatures({ type, id, panel }: SelectedEntity): FeatureCollection {
    if (type === 'panel') {
      const row = layout.rows.find((r) => r.id === id);
      if (!row) return collection([]);
      const list = [rectFeature(rowRect(row, 0.4))];
      if (panel) {
        const { dx, dz } = panelOffset(row, Math.min(panel, row.moduleCount), layout.tracker.width);
        const [x, z] = [row.center.x + dx, row.center.z + dz];
        const [w, l] = [layout.tracker.width / 4, BAY_LENGTH / 2];
        list.push(rectFeature({ minX: x - w, maxX: x + w, minZ: z - l, maxZ: z + l }));
      }
      return collection(list);
    }
    if (type === 'crop_zone') {
      const zone = layout.zones.find((z) => z.id === id);
      const lines = zone ? borderOf(zone.strips).map((line) => line.map(lngLat)) : [];
      return collection([feature({ type: 'MultiLineString', coordinates: lines })]);
    }
    const sensor = layout.sensors.find((n) => n.id === id);
    if (!sensor) return collection([]);
    const ring = Array.from({ length: 33 }, (_, i) => {
      const a = (i / 32) * Math.PI * 2;
      const p = groundToLngLat(
        { x: sensor.position.x + Math.cos(a) * 2.6, z: sensor.position.z + Math.sin(a) * 2.6 },
        origin,
      );
      return [p.lng, p.lat];
    });
    return collection([feature({ type: 'Polygon', coordinates: [ring] })]);
  }

  function lightPicture(iso: string): string {
    return paintDailyLight(dailyLight(siteClock(iso, timeZone).date, layout)).toDataURL();
  }

  const countryside = () => {
    const half = countrysideSize(layout) / 2;
    return {
      url: paintCountryside(layout).toDataURL('image/jpeg', 0.86),
      coordinates: corners({ minX: -half, maxX: half, minZ: -half, maxZ: half }),
    };
  };

  function buildStyle(s: PlatformState): maplibregl.StyleSpecification {
    const geojson = (data: FeatureCollection) => ({ type: 'geojson' as const, data });
    return {
      version: 8,
      sources: {
        countryside: { type: 'image', ...countryside() },
        street: {
          type: 'raster',
          tiles: ['https://tile.openstreetmap.org/{z}/{x}/{y}.png'],
          tileSize: 256,
          maxzoom: 19,
          attribution:
            '© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
        },
        site: geojson(
          collection([
            feature({ type: 'Polygon', coordinates: [[...outline, outline[0]].map(lngLat)] }),
          ]),
        ),
        road: geojson(collection([rectFeature(road)])),
        zones: geojson(zoneFeatures(s)),
        light: { type: 'image', url: lightPicture(s.activeDateTime), coordinates: corners(boundary) },
        rows: geojson(rowFeatures()),
        sensors: geojson(sensorFeatures(s)),
        selection: geojson(selectionFeatures(s.selectedEntity)),
      },
      layers: [
        { id: 'base', type: 'background', paint: { 'background-color': '#a9b48a' } },
        {
          id: 'countryside',
          type: 'raster',
          source: 'countryside',
          paint: { 'raster-saturation': -0.15, 'raster-brightness-min': 0.16 },
        },
        { id: 'street', type: 'raster', source: 'street', layout: { visibility: 'none' } },
        { id: 'road', type: 'fill', source: 'road', paint: { 'fill-color': COLORS.road } },
        {
          id: 'zones',
          type: 'fill',
          source: 'zones',
          paint: { 'fill-color': ['get', 'color'], 'fill-opacity': 0.9 },
        },
        {
          id: 'light',
          type: 'raster',
          source: 'light',
          layout: { visibility: 'none' },
          paint: { 'raster-fade-duration': 0 },
        },
        {
          id: 'site',
          type: 'line',
          source: 'site',
          paint: { 'line-color': COLORS.boundary, 'line-width': 2, 'line-dasharray': [3, 2] },
        },
        {
          id: 'rows',
          type: 'fill',
          source: 'rows',
          paint: {
            'fill-color': COLORS.panel,
            'fill-outline-color': COLORS.panelEdge,
            'fill-opacity': 0.88,
          },
        },
        {
          id: 'selection',
          type: 'line',
          source: 'selection',
          paint: { 'line-color': COLORS.select, 'line-width': 5 },
        },
        {
          id: 'sensors',
          type: 'circle',
          source: 'sensors',
          paint: {
            'circle-color': ['get', 'color'],
            'circle-radius': 7,
            'circle-stroke-color': '#ffffff',
            'circle-stroke-width': 2.5,
          },
        },
      ],
    };
  }

  return { buildStyle, countryside, rowFeatures, zoneFeatures, sensorFeatures, selectionFeatures, lightPicture };
}

const PICK_ORDER: [string, EntityType][] = [
  ['sensors', 'sensor'],
  ['rows', 'panel'],
  ['zones', 'crop_zone'],
];

/**
 * Flat map of the same field, drawn by MapLibre from the same data as the 3D scene. It is made
 * afresh for each field.
 */
export default function Map2DView() {
  const host = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const container = host.current!;
    const store = usePlatformStore;
    const { layout, revision } = store.getState();
    const { origin, timeZone } = layout.site;
    let pieces = mapPieces(layout);
    const height = () => container.clientHeight || 600;
    const cameraFor = (v: FieldView) => {
      const c = groundToLngLat(v, origin);
      return {
        center: [c.lng, c.lat] as [number, number],
        zoom: spanToZoom(v.span, height(), origin.lat),
        bearing: v.bearing,
      };
    };

    const map = new maplibregl.Map({
      container,
      style: pieces.buildStyle(store.getState()),
      ...cameraFor(viewLink.current),
      minZoom: 14.5,
      maxZoom: 22,
      maxPitch: 0,
      pitchWithRotate: false,
      attributionControl: { compact: false },
    });
    map.addControl(new maplibregl.NavigationControl({ showCompass: true }), 'bottom-left');

    const labels = layout.zones.map((z) => {
      const el = document.createElement('div');
      el.className = 'zone-label';
      el.append(z.name, document.createElement('small'));
      const at = groundToLngLat(middleOf(z), origin);
      new maplibregl.Marker({ element: el }).setLngLat([at.lng, at.lat]).addTo(map);
      return el;
    });

    const viewNow = (): FieldView => {
      const c = map.getCenter();
      return {
        ...lngLatToGround({ lng: c.lng, lat: c.lat }, origin),
        span: zoomToSpan(map.getZoom(), height(), origin.lat),
        bearing: map.getBearing(),
      };
    };
    map.on('moveend', () => {
      if (store.getState().viewMode === '2d') viewLink.current = viewNow();
    });

    const pick = (point: maplibregl.Point): { type: EntityType; id: string } | null => {
      const visible = store.getState().layers;
      const on: Record<string, boolean> = {
        sensors: visible.sensors,
        rows: visible.solarPanels,
        zones: visible.cropZones,
      };
      for (const [layer, type] of PICK_ORDER) {
        if (!on[layer]) continue;
        const [hit] = map.queryRenderedFeatures(point, { layers: [layer] });
        if (hit) return { type, id: String(hit.properties.id) };
      }
      return null;
    };
    map.on('click', (e) => {
      const hit = pick(e.point);
      const row = hit?.type === 'panel' && store.getState().layout.rows.find((r) => r.id === hit.id);
      const at = lngLatToGround(e.lngLat, origin);
      const panel = row ? panelAt(row, at.x - row.center.x, at.z - row.center.z) : undefined;
      if (hit) store.getState().selectEntity(hit.type, hit.id, panel);
      else store.getState().clearSelection();
    });

    /** The selected row follows the pointer while it is held. */
    let held: { id: string; from: GroundPoint; start: GroundPoint } | null = null;
    const groundOf = (e: { lngLat: maplibregl.LngLat }) => lngLatToGround(e.lngLat, origin);
    const isChosen = (hit: ReturnType<typeof pick>) => {
      const { type, id } = store.getState().selectedEntity;
      return hit?.type === 'panel' && type === 'panel' && hit.id === id;
    };
    const grab = (e: maplibregl.MapMouseEvent | maplibregl.MapTouchEvent) => {
      const hit = pick(e.point);
      const row = isChosen(hit) && store.getState().layout.rows.find((r) => r.id === hit!.id);
      if (!row) return;
      // Keeps the map still while the row moves.
      e.preventDefault();
      held = { id: row.id, from: { ...row.center }, start: groundOf(e) };
      map.getCanvas().style.cursor = 'grabbing';
    };
    const pull = (e: maplibregl.MapMouseEvent | maplibregl.MapTouchEvent) => {
      if (!held) return;
      const at = groundOf(e);
      dragRow(held.id, held.from, at.x - held.start.x, at.z - held.start.z);
    };
    const letGo = () => {
      if (held) map.getCanvas().style.cursor = '';
      held = null;
    };
    map.on('mousedown', grab);
    map.on('touchstart', (e) => {
      if (e.points.length === 1) grab(e);
    });
    map.on('touchmove', pull);
    map.on('mousemove', (e) => {
      if (held) pull(e);
      else {
        const hit = pick(e.point);
        map.getCanvas().style.cursor = isChosen(hit) ? 'grab' : hit ? 'pointer' : '';
      }
    });
    map.on('touchend', letGo);
    map.on('touchcancel', letGo);
    // The button can also be let go outside the map.
    window.addEventListener('mouseup', letGo);

    const setData = (id: string, data: FeatureCollection) =>
      (map.getSource(id) as maplibregl.GeoJSONSource).setData(data);

    let zonesShown = '';
    let sensorsShown = '';
    let lightDate = siteClock(store.getState().activeDateTime, timeZone).date;

    const applyLayers = ({ layers }: PlatformState) => {
      const show = (id: string, on: boolean) =>
        map.setLayoutProperty(id, 'visibility', on ? 'visible' : 'none');
      show('rows', layers.solarPanels);
      show('zones', layers.cropZones);
      show('sensors', layers.sensors);
      show('light', layers.shadeHeatmap);
      show('street', layers.streetMap);
      show('countryside', !layers.streetMap);
      // Let the daily-light picture show through the panels that cause it.
      map.setPaintProperty('rows', 'fill-opacity', layers.shadeHeatmap ? 0.25 : 0.88);
      for (const el of labels) el.hidden = !layers.cropZones;
    };

    /** The feed ticks often; only redraw the features whose colours really changed. */
    const applyReadings = (s: PlatformState) => {
      layout.zones.forEach((z, i) => {
        const stage = s.telemetry?.zones[z.id].growth.stage ?? '';
        const line = labels[i].lastElementChild!;
        if (line.textContent !== stage) line.textContent = stage;
      });
      const zones = pieces.zoneFeatures(s);
      const zoneKey = zones.features.map((f) => f.properties!.color).join();
      if (zoneKey !== zonesShown) {
        zonesShown = zoneKey;
        setData('zones', zones);
      }
      const sensors = pieces.sensorFeatures(s);
      const sensorKey = sensors.features.map((f) => f.properties!.color).join();
      if (sensorKey !== sensorsShown) {
        sensorsShown = sensorKey;
        setData('sensors', sensors);
      }
    };

    const applyLight = (s: PlatformState) => {
      const { date } = siteClock(s.activeDateTime, timeZone);
      if (!s.layers.shadeHeatmap || date === lightDate) return;
      lightDate = date;
      const url = pieces.lightPicture(s.activeDateTime);
      (map.getSource('light') as maplibregl.ImageSource).updateImage({ url });
    };

    let unsubscribe = () => {};
    map.on('load', () => {
      pieces = mapPieces(store.getState().layout);
      applyLayers(store.getState());
      applyReadings(store.getState());
      applyLight(store.getState());
      setData('rows', pieces.rowFeatures());
      setData('selection', pieces.selectionFeatures(store.getState().selectedEntity));
      if (store.getState().layout.site.around !== layout.site.around) {
        (map.getSource('countryside') as maplibregl.ImageSource).updateImage(pieces.countryside());
      }

      unsubscribe = store.subscribe((now, before) => {
        // A different field gets a new map; this one is about to go.
        if (now.revision !== revision) return;
        if (now.layout !== before.layout) {
          // Another design of the same field: only the rows and what depends on them change.
          pieces = mapPieces(now.layout);
          lightDate = '';
          if (now.layout.site.around !== before.layout.site.around) {
            (map.getSource('countryside') as maplibregl.ImageSource).updateImage(pieces.countryside());
          }
          setData('rows', pieces.rowFeatures());
          setData('selection', pieces.selectionFeatures(now.selectedEntity));
          applyLight(now);
        }
        if (now.layers !== before.layers) applyLayers(now);
        if (now.layers !== before.layers || now.activeDateTime !== before.activeDateTime) {
          applyLight(now);
        }
        if (now.telemetry !== before.telemetry || now.cropTint !== before.cropTint) {
          applyReadings(now);
        }
        if (now.selectedEntity !== before.selectedEntity) {
          setData('selection', pieces.selectionFeatures(now.selectedEntity));
        }
        if (now.focusRequest !== before.focusRequest) {
          const spot = locateEntity(now.layout, now.selectedEntity);
          if (spot) {
            map.easeTo({ ...cameraFor({ ...spot, bearing: map.getBearing() }), duration: 1200 });
          }
        }
        if (now.viewMode !== before.viewMode) onModeChange(now.viewMode);
      });
    });

    /** The whole field, clear of the layers panel on wide screens. */
    const wholeField = () => {
      const { minX, maxX, minZ, maxZ } = layout.site.boundary;
      const sw = groundToLngLat({ x: minX, z: maxZ }, origin);
      const ne = groundToLngLat({ x: maxX, z: minZ }, origin);
      const wide = container.clientWidth > 900;
      return map.cameraForBounds([sw.lng, sw.lat, ne.lng, ne.lat], {
        padding: { top: 24, bottom: 24, left: wide ? 240 : 16, right: wide ? 40 : 16 },
      });
    };

    /**
     * Picks up where the 3D camera was, then turns north up. Someone who was close to one spot
     * stays there; anyone else gets the whole field.
     */
    const onModeChange = (mode: PlatformState['viewMode']) => {
      if (mode === '3d') return;
      requestAnimationFrame(() => {
        map.resize();
        map.jumpTo(cameraFor(viewLink.current));
        const close = viewLink.current.span < 45;
        map.easeTo({ ...(close ? {} : wholeField()), bearing: 0, duration: 700 });
      });
    };
    onModeChange(store.getState().viewMode);

    return () => {
      unsubscribe();
      window.removeEventListener('mouseup', letGo);
      map.remove();
    };
  }, []);

  return <div ref={host} className="h-full w-full" aria-label="2D map of the field" />;
}

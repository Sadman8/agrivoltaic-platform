import { slabCorners } from '../geo/rowShape';
import type { Feature, FeatureCollection, Geometry } from 'geojson';
import * as maplibregl from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';
import workerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?url';
import { BORDER_SOURCE, COUNTRY_BOX, type Bangladesh, type Box } from '../data/bangladesh';
import { FLOOD_SOURCE } from '../data/floods';
import { floorsAt, houseName } from '../data/houseFloors';
import { FLOOR, HEIGHT_SOURCE, heightOf, heightsBetween } from '../data/houseHeights';
import { mapSquare, squaresBetween, TILE_SERVICE, type MapHouse } from '../data/mapTiles';
import { gridShapes } from '../data/powerGrid';
import { cornersOf, fileAt, FILE_SIDE, filesBetween } from '../data/squareFiles';
import { groundToLngLat, lngLatToGround, rectToRing } from '../geo/projection';
import { areaOf } from '../geo/shapes';
import type { GroundRect, LngLat, SiteLayout } from '../types/platform';

maplibregl.setWorkerUrl(workerUrl);

/** The whole Earth as a globe, with Bangladesh marked and real houses in 3D from close by. */

const FONT = ['Noto Sans Regular'];
const STRONG = ['Noto Sans Bold'];
const INK = '#d9e2ea';
const ACCENT = '#36cfc0';
const ALERT = '#ff8480';
const NAME: maplibregl.ExpressionSpecification = [
  'coalesce', ['get', 'name:en'], ['get', 'name:latin'], ['get', 'name'],
];

/** From this zoom on, houses stand up. */
const HOUSES_FROM = 14;
/** Houses are drawn up to this far from the middle of the view, in metres. */
const HOUSE_REACH = 1300;
/** Zoom and tilt for looking at one field. */
const CLOSE = { zoom: 16.6, pitch: 58 };
/** Closer than this a click puts the field there without moving the view. */
const NEAR_ZOOM = 14.5;

const PHOTO_URL =
  'https://ibasemaps-api.arcgis.com/arcgis/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}?token=';

const none: FeatureCollection = { type: 'FeatureCollection', features: [] };
const feature = (geometry: Geometry, properties: Record<string, unknown> = {}): Feature => ({
  type: 'Feature', geometry, properties,
});

const link = ({ name, url }: { name: string; url: string }) =>
  `<a href="${url}" target="_blank" rel="noreferrer">${name}</a>`;

function countrySources({ border, districtLines, districts, upazilas }: Bangladesh): Record<string, maplibregl.SourceSpecification> {
  const points = (list: Bangladesh['districts']): FeatureCollection => ({
    type: 'FeatureCollection',
    features: list.map((p) => feature({ type: 'Point', coordinates: p.at }, { name: p.name })),
  });
  // One sheet over the Earth with Bangladesh cut out of it.
  const sheet = [[[-180, -85], [180, -85], [180, 85], [-180, 85], [-180, -85]], ...border.map(([outline]) => outline)];
  return {
    rest: { type: 'geojson', data: feature({ type: 'Polygon', coordinates: sheet }) },
    country: {
      type: 'geojson',
      data: feature({ type: 'MultiPolygon', coordinates: border }),
      attribution: `Borders ${link(BORDER_SOURCE)}, BBS. Heights ${link({ ...HEIGHT_SOURCE, name: 'Google' })}, estimated. Floods ${link(FLOOD_SOURCE)}`,
    },
    districtLines: { type: 'geojson', data: feature({ type: 'MultiLineString', coordinates: districtLines }) },
    countryPoint: { type: 'geojson', data: feature({ type: 'Point', coordinates: [90.3, 23.9] }) },
    districts: { type: 'geojson', data: points(districts) },
    upazilas: { type: 'geojson', data: points(upazilas) },
  };
}

const zoomed = (...stops: [zoom: number, value: number][]): maplibregl.ExpressionSpecification =>
  ['interpolate', ['exponential', 1.6], ['zoom'], ...stops.flat()] as unknown as maplibregl.ExpressionSpecification;

const ofClass = (...names: string[]): maplibregl.FilterSpecification =>
  ['in', ['get', 'class'], ['literal', names]] as maplibregl.FilterSpecification;

function buildStyle(country: Bangladesh): maplibregl.StyleSpecification {
  const vector = (id: string, layer: string) => ({ id, source: 'world', 'source-layer': layer });
  const road = (id: string, color: string, width: maplibregl.ExpressionSpecification, minzoom: number, ...classes: string[]): maplibregl.LayerSpecification => ({
    ...vector(id, 'transportation'),
    type: 'line',
    minzoom,
    filter: ofClass(...classes),
    layout: { 'line-cap': 'round', 'line-join': 'round' },
    paint: { 'line-color': color, 'line-width': width },
  });
  return {
    version: 8,
    projection: { type: 'globe' },
    glyphs: 'https://tiles.openfreemap.org/fonts/{fontstack}/{range}.pbf',
    sky: {
      'sky-color': '#16324a',
      'horizon-color': '#4d7d92',
      'fog-color': '#22343d',
      'atmosphere-blend': ['interpolate', ['linear'], ['zoom'], 0, 0.9, 5, 0.7, 7, 0],
    },
    sources: {
      world: { type: 'vector', url: TILE_SERVICE },
      relief: {
        type: 'raster',
        tiles: ['https://tiles.openfreemap.org/natural_earth/ne2sr/{z}/{x}/{y}.png'],
        tileSize: 256,
        maxzoom: 6,
      },
      ...countrySources(country),
      houses: { type: 'geojson', data: none },
      field: { type: 'geojson', data: none },
      panels: { type: 'geojson', data: none },
      chosen: { type: 'geojson', data: none },
      land: { type: 'geojson', data: none },
      powerLines: { type: 'geojson', data: none },
      stations: { type: 'geojson', data: none },
    },
    layers: [
      { id: 'land', type: 'background', paint: { 'background-color': '#24362f' } },
      {
        id: 'relief', type: 'raster', source: 'relief', maxzoom: 8,
        paint: {
          'raster-opacity': ['interpolate', ['linear'], ['zoom'], 0, 0.85, 5, 0.6, 7.5, 0],
          'raster-brightness-max': 0.72,
          'raster-saturation': -0.1,
        },
      },
      { ...vector('woods', 'landcover'), type: 'fill', filter: ofClass('wood'), paint: { 'fill-color': '#2c5237', 'fill-opacity': 0.75 } },
      { ...vector('greens', 'landcover'), type: 'fill', filter: ofClass('grass', 'farmland'), paint: { 'fill-color': '#34523a', 'fill-opacity': 0.7 } },
      { ...vector('wetlands', 'landcover'), type: 'fill', filter: ofClass('wetland'), paint: { 'fill-color': '#27504d', 'fill-opacity': 0.7 } },
      { ...vector('sands', 'landcover'), type: 'fill', filter: ofClass('sand'), paint: { 'fill-color': '#6d6547', 'fill-opacity': 0.6 } },
      { ...vector('water', 'water'), type: 'fill', paint: { 'fill-color': '#123c50' } },
      { ...vector('streams', 'waterway'), type: 'line', minzoom: 9, paint: { 'line-color': '#17485f', 'line-width': zoomed([9, 0.6], [14, 2.4], [18, 14]) } },
      road('paths', '#5b6a66', zoomed([14, 0.6], [18, 4]), 14, 'path', 'track'),
      road('streets', '#6f7f80', zoomed([12, 0.5], [15, 2.4], [18, 14]), 12, 'minor', 'service'),
      road('rails', '#75686a', zoomed([10, 0.6], [18, 6]), 10, 'rail'),
      road('roads', '#93a09a', zoomed([8, 0.4], [13, 2.2], [18, 22]), 8, 'tertiary', 'secondary'),
      road('highways', '#c3a267', zoomed([5, 0.4], [10, 1.8], [18, 30]), 5, 'primary', 'trunk', 'motorway'),
      {
        ...vector('floors', 'building'), type: 'fill', minzoom: 13,
        paint: { 'fill-color': '#74888f', 'fill-opacity': ['interpolate', ['linear'], ['zoom'], 13, 0, 13.6, 0.7] },
      },
      {
        ...vector('borders', 'boundary'), type: 'line', maxzoom: 12,
        filter: ['all', ['==', ['get', 'admin_level'], 2], ['!=', ['get', 'maritime'], 1]],
        paint: { 'line-color': '#8aa0a8', 'line-opacity': 0.55, 'line-width': 0.8 },
      },
      { id: 'rest', type: 'fill', source: 'rest', paint: { 'fill-color': '#070d12', 'fill-opacity': ['interpolate', ['linear'], ['zoom'], 1, 0.2, 5, 0.56] } },
      { id: 'country', type: 'fill', source: 'country', maxzoom: 9, paint: { 'fill-color': ACCENT, 'fill-opacity': ['interpolate', ['linear'], ['zoom'], 1, 0.5, 5, 0.2, 9, 0] } },
      { id: 'districtLines', type: 'line', source: 'districtLines', minzoom: 5.4, paint: { 'line-color': INK, 'line-opacity': 0.3, 'line-width': 0.9 } },
      { id: 'countryLine', type: 'line', source: 'country', paint: { 'line-color': ACCENT, 'line-width': ['interpolate', ['linear'], ['zoom'], 1, 1.2, 6, 1.4, 14, 3] } },
      {
        id: 'fieldGround', type: 'fill', source: 'field',
        paint: { 'fill-color': ['case', ['get', 'free'], ACCENT, ALERT], 'fill-opacity': 0.42 },
      },
      {
        id: 'houses', type: 'fill-extrusion', source: 'houses', minzoom: HOUSES_FROM - 0.4,
        paint: {
          'fill-extrusion-color': [
            'case', ['get', 'counted'], '#d9bf86',
            ['interpolate', ['linear'], ['get', 'height'], 2, '#7f9299', 6, '#96a8ad', 20, '#c3cfd0', 45, '#eef2ee'],
          ],
          'fill-extrusion-height': ['interpolate', ['linear'], ['zoom'], HOUSES_FROM - 0.4, 0, HOUSES_FROM + 0.3, ['get', 'height']],
          'fill-extrusion-opacity': 0.94,
          'fill-extrusion-vertical-gradient': true,
        },
      },
      {
        id: 'chosen', type: 'fill-extrusion', source: 'chosen',
        paint: { 'fill-extrusion-color': ACCENT, 'fill-extrusion-height': ['get', 'height'], 'fill-extrusion-opacity': 0.95 },
      },
      {
        id: 'landGround', type: 'fill', source: 'land', filter: ['==', ['geometry-type'], 'Polygon'],
        paint: { 'fill-color': '#e2b64c', 'fill-opacity': 0.3 },
      },
      { id: 'landLine', type: 'line', source: 'land', paint: { 'line-color': '#e2b64c', 'line-width': 2.5 } },
      {
        id: 'powerLines', type: 'line', source: 'powerLines',
        paint: {
          'line-color': ['step', ['get', 'kv'], '#e9d9a6', 100, '#f0b95a', 200, '#ff9d5c'],
          'line-width': zoomed([6, 1], [12, 2], [18, 4]),
        },
      },
      {
        id: 'stations', type: 'circle', source: 'stations', minzoom: 7,
        paint: {
          'circle-radius': zoomed([7, 2], [14, 6], [18, 12]), 'circle-color': '#f0b95a',
          'circle-stroke-color': '#0e141b', 'circle-stroke-width': 1.5,
        },
      },
      {
        id: 'panels', type: 'fill-extrusion', source: 'panels', minzoom: 13,
        paint: {
          'fill-extrusion-color': '#3f6bc4',
          'fill-extrusion-base': ['get', 'base'],
          'fill-extrusion-height': ['get', 'top'],
          'fill-extrusion-opacity': 0.96,
        },
      },
      // After the houses, so that it shows between them too.
      {
        id: 'fieldLine', type: 'line', source: 'field',
        paint: { 'line-color': ['case', ['get', 'free'], ACCENT, ALERT], 'line-width': 2.5 },
      },
      {
        ...vector('streetNames', 'transportation_name'), type: 'symbol', minzoom: 14.5,
        layout: { 'symbol-placement': 'line', 'text-field': NAME, 'text-font': FONT, 'text-size': 11 },
        paint: { 'text-color': INK, 'text-halo-color': '#0e141b', 'text-halo-width': 1.4 },
      },
      {
        id: 'stationNames', type: 'symbol', source: 'stations', minzoom: 11,
        layout: { 'text-field': ['get', 'name'], 'text-font': FONT, 'text-size': 11, 'text-offset': [0, 1.2], 'text-anchor': 'top' },
        paint: { 'text-color': '#ffd79a', 'text-halo-color': '#0e141b', 'text-halo-width': 1.4 },
      },
      {
        ...vector('villages', 'place'), type: 'symbol', minzoom: 11,
        filter: ofClass('village', 'suburb', 'quarter', 'neighbourhood', 'hamlet'),
        layout: { 'text-field': NAME, 'text-font': FONT, 'text-size': ['interpolate', ['linear'], ['zoom'], 11, 11, 16, 14] },
        paint: { 'text-color': '#c4d0d6', 'text-halo-color': '#0e141b', 'text-halo-width': 1.4 },
      },
      {
        ...vector('countries', 'place'), type: 'symbol', maxzoom: 6,
        filter: ['all', ['==', ['get', 'class'], 'country'], ['!=', ['get', 'iso_a2'], 'BD']],
        layout: { 'text-field': NAME, 'text-font': FONT, 'text-size': ['interpolate', ['linear'], ['zoom'], 1, 10, 5, 14], 'text-max-width': 7 },
        paint: { 'text-color': '#b4c2ca', 'text-halo-color': '#0e141b', 'text-halo-width': 1.2, 'text-opacity': 0.85 },
      },
      {
        id: 'upazilaNames', type: 'symbol', source: 'upazilas', minzoom: 8.6, maxzoom: 13,
        layout: { 'text-field': ['get', 'name'], 'text-font': FONT, 'text-size': 12 },
        paint: { 'text-color': '#c4d0d6', 'text-halo-color': '#0e141b', 'text-halo-width': 1.4 },
      },
      {
        id: 'districtNames', type: 'symbol', source: 'districts', minzoom: 5.8, maxzoom: 10,
        layout: { 'text-field': ['get', 'name'], 'text-font': STRONG, 'text-size': ['interpolate', ['linear'], ['zoom'], 6, 11, 9, 15] },
        paint: { 'text-color': INK, 'text-halo-color': '#0e141b', 'text-halo-width': 1.5 },
      },
      {
        id: 'countryName', type: 'symbol', source: 'countryPoint', maxzoom: 6,
        layout: { 'text-field': 'Bangladesh', 'text-font': STRONG, 'text-size': ['interpolate', ['linear'], ['zoom'], 1, 14, 6, 20], 'text-offset': [0, -0.2], 'text-allow-overlap': true },
        paint: { 'text-color': '#ffffff', 'text-halo-color': '#0b3f3a', 'text-halo-width': 1.8 },
      },
    ],
  };
}

/** Blue where water came back, stronger for more years. The files start in the south, pictures in the north. */
function floodPicture(values: Uint8Array): string {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = FILE_SIDE;
  const brush = canvas.getContext('2d')!;
  const picture = brush.createImageData(FILE_SIDE, FILE_SIDE);
  for (let y = 0; y < FILE_SIDE; y++) {
    for (let x = 0; x < FILE_SIDE; x++) {
      const v = values[(FILE_SIDE - 1 - y) * FILE_SIDE + x];
      if (!v) continue;
      picture.data.set([72, 150, 255, 40 + Math.min(1, v / 22) * 165], (y * FILE_SIDE + x) * 4);
    }
  }
  brush.putImageData(picture, 0, 0);
  return canvas.toDataURL();
}

export const floorsIn = (height: number): number => Math.max(1, Math.round(height / FLOOR));

export interface FieldPin {
  id: string;
  name: string;
  at: LngLat;
  open: boolean;
}

/** A real house that someone clicked. */
export interface HouseOnMap {
  /** Its first corner; floors are kept under it. */
  name: string;
  at: LngLat;
  height: number;
  /** Floors that a person counted; undefined while the height is an estimate. */
  counted?: number;
  /** The map itself knows how tall it is. */
  measured: boolean;
}

interface Events {
  /** Someone clicked a house instead of open ground. */
  onHouse: (house: HouseOnMap) => void;
  /** The corners of the land that is being drawn. */
  onLand: (corners: LngLat[]) => void;
  /** Someone clicked the ground, or let go of the field there. */
  onPlace: (at: LngLat) => void;
  /** The field is being dragged. */
  onDrag: (at: LngLat) => void;
  onPin: (id: string) => void;
  onPhotoProblem: () => void;
  /** The map service does not answer. */
  onTrouble: () => void;
}

type Pointed = maplibregl.MapMouseEvent | maplibregl.MapTouchEvent;

export class EarthMap {
  readonly map: maplibregl.Map;
  private pins: maplibregl.Marker[] = [];
  private spin = 0;
  private housesAt: LngLat | null = null;
  private held: { from: LngLat; start: LngLat } | null = null;
  private shown: { layout: SiteLayout; at: LngLat } | null = null;
  private gone = false;
  private houses = new Map<string, MapHouse & { tall: number }>();
  private chosenHouse: string | null = null;
  /** Corners of the land while someone draws it; null at all other times. */
  private land: LngLat[] | null = null;
  private corners: maplibregl.Marker[] = [];
  private floods = new Set<string>();
  private floodsOn = false;

  constructor(
    private readonly container: HTMLElement,
    country: Bangladesh,
    private readonly events: Events,
    /** Shows the turning Earth first. */
    intro: boolean,
  ) {
    this.map = new maplibregl.Map({
      container,
      style: buildStyle(country),
      center: intro ? [28, 16] : [90.3, 23.7],
      zoom: intro ? this.globeZoom() : 5.6,
      maxPitch: 75,
      maxZoom: 19.5,
      attributionControl: false,
    });
    const { map } = this;
    map.addControl(new maplibregl.AttributionControl({ compact: true }), 'bottom-right');
    map.addControl(new maplibregl.NavigationControl({ visualizePitch: true }), 'bottom-right');
    map.getCanvas().setAttribute('aria-label', 'Map of the Earth. Arrow keys move it, plus and minus zoom.');
    map.on('error', (e) => {
      const { sourceId } = e as unknown as { sourceId?: string };
      if (sourceId === 'photo') this.events.onPhotoProblem();
      else if (sourceId === 'world') this.events.onTrouble();
    });
    map.on('moveend', () => {
      void this.raiseHouses();
      void this.fillFloods();
    });
    map.on('load', () => {
      if (!intro) this.showCountry(false);
      else this.turnThenLand();
    });
    this.listen();
    // On a phone the names of the map makers fold into their button after a while.
    if (container.clientWidth < 768) setTimeout(() => this.foldCredits(), 7000);
  }

  private foldCredits(): void {
    const credits = this.container.querySelector('.maplibregl-ctrl-attrib');
    credits?.classList.remove('maplibregl-compact-show');
    credits?.removeAttribute('open');
  }

  /** Zoom at which the whole Earth fills most of the view. */
  private globeZoom(): number {
    const side = Math.min(this.container.clientWidth, this.container.clientHeight) || 600;
    return Math.log2((side * 0.86 * Math.PI) / 512);
  }

  /** The Earth turns for a moment and then the view comes down to Bangladesh. */
  private turnThenLand(): void {
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      this.showCountry(false);
      return;
    }
    const begin = performance.now();
    let last = begin;
    const stop = () => {
      cancelAnimationFrame(this.spin);
      this.spin = 0;
    };
    const turn = (now: number) => {
      const c = this.map.getCenter();
      this.map.jumpTo({ center: [c.lng + (now - last) * 0.011, c.lat] });
      last = now;
      if (now - begin < 1900) this.spin = requestAnimationFrame(turn);
      else {
        stop();
        this.showCountry(true, 3600);
      }
    };
    this.spin = requestAnimationFrame(turn);
    for (const name of ['mousedown', 'touchstart', 'wheel'] as const) this.map.once(name, stop);
  }

  private padding(): maplibregl.PaddingOptions {
    // The panel covers the left side, or the lower half of a phone.
    const wide = this.container.clientWidth >= 768;
    const low = Math.min(320, this.container.clientHeight * 0.45);
    return wide ? { left: 390, right: 60, top: 40, bottom: 40 } : { left: 16, right: 16, top: 84, bottom: low };
  }

  private stopTurning(): void {
    cancelAnimationFrame(this.spin);
    this.spin = 0;
  }

  showCountry(fly = true, duration = 2200): void {
    this.showBox(COUNTRY_BOX, fly, duration);
  }

  showBox(box: Box, fly = true, duration = 2200): void {
    this.stopTurning();
    this.map.fitBounds(box, { padding: this.padding(), pitch: 0, bearing: 0, maxZoom: 13, animate: fly, duration });
  }

  showEarth(): void {
    this.stopTurning();
    this.map.flyTo({ center: [90, 18], zoom: this.globeZoom(), pitch: 0, bearing: 0, duration: 2600 });
  }

  showPlace({ lng, lat }: LngLat): void {
    this.stopTurning();
    const { left, right, top, bottom } = this.padding();
    this.map.flyTo({
      center: [lng, lat],
      zoom: Math.max(CLOSE.zoom, this.map.getZoom()),
      pitch: CLOSE.pitch,
      bearing: this.map.getZoom() < NEAR_ZOOM ? -24 : this.map.getBearing(),
      offset: [((left ?? 0) - (right ?? 0)) / 2, ((top ?? 0) - (bottom ?? 0)) / 2],
      duration: 2800,
    });
  }

  isClose = (): boolean => this.map.getZoom() >= NEAR_ZOOM;

  middle(): LngLat {
    const { left, right, top, bottom } = this.padding();
    const { clientWidth: w, clientHeight: h } = this.container;
    const { lng, lat } = this.map.unproject([(left! + w - right!) / 2, (top! + h - bottom!) / 2]);
    return { lng, lat };
  }

  setPins(pins: FieldPin[]): void {
    for (const pin of this.pins) pin.remove();
    this.pins = pins.map(({ id, name, at, open }) => {
      const el = document.createElement('button');
      el.type = 'button';
      el.className = open ? 'field-pin field-pin-open' : 'field-pin';
      const label = document.createElement('span');
      label.textContent = name;
      el.append(label);
      el.addEventListener('click', (e) => {
        e.stopPropagation();
        this.events.onPin(id);
      });
      return new maplibregl.Marker({ element: el, anchor: 'bottom' }).setLngLat([at.lng, at.lat]).addTo(this.map);
    });
  }

  /** Draws a field with its rows of panels at a place, or takes it off the map. */
  showField(layout: SiteLayout | null, at: LngLat | null, free: boolean): void {
    this.shown = layout && at ? { layout, at } : null;
    this.whenReady(() => {
      const field = this.map.getSource('field') as maplibregl.GeoJSONSource;
      const panels = this.map.getSource('panels') as maplibregl.GeoJSONSource;
      if (!layout || !at) {
        field.setData(none);
        panels.setData(none);
        return;
      }
      const { outline, yard } = layout.site;
      const ring = [...outline, outline[0]].map((p) => {
        const c = groundToLngLat(p, at);
        return [c.lng, c.lat];
      });
      const collection = (features: Feature[]): FeatureCollection => ({ type: 'FeatureCollection', features });
      const rect = (r: GroundRect) => [rectToRing(r, at)];
      field.setData(collection([
        feature({ type: 'Polygon', coordinates: [ring] }, { free }),
        feature({ type: 'Polygon', coordinates: rect(yard) }, { free }),
      ]));
      panels.setData(collection(layout.rows.map((r) => feature(
        {
          type: 'Polygon',
          coordinates: [[...slabCorners(r, layout.tracker.width), slabCorners(r, layout.tracker.width)[0]].map((p) => {
            const c = groundToLngLat(p, at);
            return [c.lng, c.lat];
          })],
        },
        { base: r.height - 0.12, top: r.height + 0.12 },
      ))));
    });
  }

  /** Satellite photos instead of the drawn ground; null goes back to the drawing. */
  setPhoto(key: string | null): void {
    this.whenReady(() => {
      const { map } = this;
      if (map.getLayer('photo')) map.removeLayer('photo');
      if (map.getSource('photo')) map.removeSource('photo');
      if (!key) return;
      map.addSource('photo', {
        type: 'raster',
        tiles: [PHOTO_URL + encodeURIComponent(key)],
        tileSize: 256,
        maxzoom: 19,
        attribution: 'Photos: powered by <a href="https://www.esri.com" target="_blank" rel="noreferrer">Esri</a>, Vantor, Earthstar Geographics and the GIS User Community',
      });
      map.addLayer({ id: 'photo', type: 'raster', source: 'photo' }, 'rest');
    });
  }

  /** Lights up one house, or none. */
  chooseHouse(name: string | null): void {
    this.chosenHouse = name;
    this.whenReady(() => {
      const house = name ? this.houses.get(name) : undefined;
      (this.map.getSource('chosen') as maplibregl.GeoJSONSource).setData(
        house
          ? feature({ type: 'Polygon', coordinates: [[...house.ring, house.ring[0]]] }, { height: house.tall + 0.4 })
          : none,
      );
    });
  }

  /** Draws the houses again after someone counted floors. */
  async redrawHouses(): Promise<void> {
    this.housesAt = null;
    await this.raiseHouses();
  }

  /** The land that is being drawn. While it is not null, every click adds a corner. */
  setLand(land: LngLat[] | null): void {
    if (land && !this.land && this.map.getPitch() > 5) this.map.easeTo({ pitch: 0, duration: 600 });
    this.land = land;
    const list = land ?? [];
    this.whenReady(() => {
      const line = list.map((c) => [c.lng, c.lat]);
      (this.map.getSource('land') as maplibregl.GeoJSONSource).setData(
        line.length > 2
          ? feature({ type: 'Polygon', coordinates: [[...line, line[0]]] })
          : line.length === 2 ? feature({ type: 'LineString', coordinates: line }) : none,
      );
    });
    while (this.corners.length > list.length) this.corners.pop()!.remove();
    list.forEach((c, i) => {
      if (this.corners[i]) {
        this.corners[i].setLngLat([c.lng, c.lat]);
        return;
      }
      const el = document.createElement('div');
      el.className = 'shape-corner';
      el.setAttribute('aria-label', `Corner ${i + 1}`);
      // A click on a corner is meant for that corner, not for a new one.
      el.addEventListener('click', (e) => e.stopPropagation());
      const marker = new maplibregl.Marker({ element: el, draggable: true }).setLngLat([c.lng, c.lat]).addTo(this.map);
      marker.on('drag', () => {
        const { lng, lat } = marker.getLngLat();
        if (this.land) this.events.onLand(this.land.map((old, j) => (j === i ? { lng, lat } : old)));
      });
      this.corners.push(marker);
    });
  }

  /** Shows where water came back in past years. */
  setFloods(on: boolean): void {
    this.floodsOn = on;
    this.whenReady(() => {
      for (const id of this.floods) this.map.setLayoutProperty(id, 'visibility', on ? 'visible' : 'none');
      void this.fillFloods();
    });
  }

  private async fillFloods(): Promise<void> {
    if (!this.floodsOn || !this.map.getSource('field') || this.map.getZoom() < 5.5) return;
    const b = this.map.getBounds();
    const [sw, ne] = [b.getSouthWest(), b.getNorthEast()];
    await Promise.all(filesBetween(sw, ne).map(async ([i, j]) => {
      const id = `flood-${i}-${j}`;
      if (this.floods.has(id)) return;
      this.floods.add(id);
      const values = await fileAt('water', i, j);
      if (this.gone) return;
      if (!values?.some((v) => v > 0)) {
        this.floods.delete(id);
        return;
      }
      this.map.addSource(id, {
        type: 'image',
        url: floodPicture(values),
        coordinates: cornersOf(i, j),
      });
      this.map.addLayer({
        id, type: 'raster', source: id,
        layout: { visibility: this.floodsOn ? 'visible' : 'none' },
        paint: { 'raster-resampling': 'nearest', 'raster-fade-duration': 0 },
      }, 'districtLines');
    }));
  }

  /** Shows the mapped power lines and substations. */
  async setPower(on: boolean): Promise<void> {
    const shapes = on ? await gridShapes() : { lines: none, stations: none };
    if (this.gone) return;
    this.whenReady(() => {
      (this.map.getSource('powerLines') as maplibregl.GeoJSONSource).setData(shapes.lines);
      (this.map.getSource('stations') as maplibregl.GeoJSONSource).setData(shapes.stations);
    });
  }

  destroy(): void {
    this.gone = true;
    this.stopTurning();
    this.map.remove();
  }

  private whenReady(run: () => void): void {
    if (this.map.getSource('field')) run();
    else void this.map.once('load', () => !this.gone && run());
  }

  private listen(): void {
    const { map } = this;
    const at = (e: Pointed): LngLat => {
      const { lng, lat } = e.lngLat.wrap();
      return { lng, lat };
    };
    const onField = (e: Pointed) =>
      !this.land && !!this.shown && !!map.getLayer('fieldGround') && map.queryRenderedFeatures(e.point, { layers: ['fieldGround', 'panels'] }).length > 0;
    const houseAt = (e: Pointed): string | null => {
      if (this.land || !map.getLayer('houses') || map.getZoom() < HOUSES_FROM) return null;
      return (map.queryRenderedFeatures(e.point, { layers: ['houses'] })[0]?.properties.name as string | undefined) ?? null;
    };
    let moved = false;
    const grab = (e: Pointed) => {
      moved = false;
      if (!onField(e)) return;
      e.preventDefault();
      this.held = { from: this.shown!.at, start: at(e) };
      map.getCanvas().style.cursor = 'grabbing';
    };
    const target = (e: Pointed): LngLat => {
      const { from, start } = this.held!;
      const step = lngLatToGround(at(e), start);
      return groundToLngLat(step, from);
    };
    const pull = (e: Pointed) => {
      if (!this.held) return;
      moved = true;
      this.events.onDrag(target(e));
    };
    const drop = () => {
      if (!this.held) return;
      this.held = null;
      map.getCanvas().style.cursor = '';
      if (moved && this.shown) this.events.onPlace(this.shown.at);
    };
    map.on('mousedown', grab);
    map.on('touchstart', (e) => {
      if (e.points.length === 1) grab(e);
    });
    map.on('mousemove', (e) => {
      if (this.held) pull(e);
      else map.getCanvas().style.cursor = onField(e) ? 'grab' : houseAt(e) ? 'pointer' : 'crosshair';
    });
    map.on('touchmove', pull);
    map.on('mouseup', drop);
    map.on('touchend', drop);
    map.on('touchcancel', drop);
    map.on('click', (e) => {
      // Letting go of the field also counts as a click for the browser.
      if (moved) {
        moved = false;
        return;
      }
      if (this.land) {
        this.events.onLand([...this.land, at(e)]);
        return;
      }
      if (onField(e)) return;
      const name = houseAt(e);
      const house = name ? this.houses.get(name) : undefined;
      if (!name || !house) {
        this.events.onPlace(at(e));
        return;
      }
      const counted = floorsAt(house.ring[0]);
      const [lng, lat] = house.ring[0];
      this.events.onHouse({ name, at: { lng, lat }, height: house.tall, counted, measured: !counted && house.height !== null });
    });
  }

  /** Stands up the real houses around the middle of the view. */
  private async raiseHouses(): Promise<void> {
    const { map } = this;
    if (map.getZoom() < HOUSES_FROM - 0.5) return;
    const c = map.getCenter().wrap();
    const middle = { lng: c.lng, lat: c.lat };
    if (this.housesAt) {
      const { x, z } = lngLatToGround(middle, this.housesAt);
      if (Math.hypot(x, z) < HOUSE_REACH * 0.3) return;
    }
    this.housesAt = middle;
    const southWest = groundToLngLat({ x: -HOUSE_REACH, z: HOUSE_REACH }, middle);
    const northEast = groundToLngLat({ x: HOUSE_REACH, z: -HOUSE_REACH }, middle);
    try {
      const [squares, near] = await Promise.all([
        Promise.all(squaresBetween(southWest, northEast).map(([x, y]) => mapSquare(x, y))),
        heightsBetween(southWest, northEast),
      ]);
      if (this.gone || this.housesAt !== middle) return;
      const features: Feature[] = [];
      this.houses.clear();
      const inView = ({ ring: [[lng, lat]] }: MapHouse) =>
        lng > southWest.lng && lng < northEast.lng && lat > southWest.lat && lat < northEast.lat;
      for (const house of squares.flatMap((s) => s.houses)) {
        if (!inView(house)) continue;
        const area = areaOf(house.ring.map(([lng, lat]) => lngLatToGround({ lng, lat }, middle)));
        const tall = heightOf(house, area, near(house.ring[0]));
        const name = houseName(house.ring[0]);
        this.houses.set(name, { ...house, tall });
        features.push(feature(
          { type: 'Polygon', coordinates: [[...house.ring, house.ring[0]]] },
          { height: tall, name, counted: floorsAt(house.ring[0]) !== undefined },
        ));
      }
      this.whenReady(() =>
        (map.getSource('houses') as maplibregl.GeoJSONSource).setData({ type: 'FeatureCollection', features }));
      if (this.chosenHouse) this.chooseHouse(this.chosenHouse);
    } catch (error) {
      console.warn('The houses could not be loaded', error);
      this.housesAt = null;
      if (!this.gone) this.events.onTrouble();
    }
  }
}

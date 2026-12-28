import {
  SKY_VIEW_UNDER_PANELS,
  shadedFraction,
  trackerAngle,
} from '../geo/shadeModel';
import { siteClock, sunAt } from '../geo/sunPosition';
import type {
  CropZone,
  SensorNode,
  SensorReading,
  SiteLayout,
  TelemetryFrame,
  ZoneReading,
} from '../types/platform';
import { growthOn } from './growthModel';
import { airTemperature, humidity, irradianceAt, PAR_PER_WATT } from './weather';

const IRRIGATION_START = 360; // 06:00

/** Moisture peaks after the morning irrigation, then dries out; open ground dries faster. */
function zoneMoisture(zone: CropZone, minutes: number): number {
  const since = (minutes - IRRIGATION_START + 1440) % 1440;
  const dryOut = zone.underPanels ? 1100 : 520;
  return zone.baseMoisture + 7 * Math.exp(-since / dryOut);
}

function readSensor(
  sensor: SensorNode,
  zones: Record<string, ZoneReading>,
  parOpen: number,
  parUnder: number,
  airTemp: number,
): SensorReading {
  if (!sensor.online) return { status: 'offline', display: 'Offline' };
  if (sensor.kind === 'weather') {
    return { status: 'nominal', display: `${airTemp.toFixed(1)} °C` };
  }
  if (sensor.kind === 'light') {
    return {
      status: 'nominal',
      display: `${Math.round(sensor.underPanels ? parUnder : parOpen)} µmol`,
    };
  }
  const zone = zones[sensor.zoneId ?? ''];
  return { status: zone.status, display: `${zone.moisturePct.toFixed(0)}%` };
}

/** Works out every reading on the site for one moment in time. */
export function frameAt(iso: string, layout: SiteLayout, noise = 0): TelemetryFrame {
  const { site, tracker, rows } = layout;
  const { date, minutes } = siteClock(iso, site.timeZone);
  const sun = sunAt(iso, site.origin);
  const light = irradianceAt(date, minutes, sun);
  const angle = trackerAngle(sun, tracker);
  const wobble = 1 + noise * 0.012;

  // Sunlight landing on the tilted panels, W/m2.
  const facing = Math.max(0, sun.direction.x * Math.sin(angle) + sun.direction.y * Math.cos(angle));
  const onPanel = light.beam * facing + (light.diffuse * (1 + Math.cos(angle))) / 2;
  const airTempC = airTemperature(date, minutes, site.origin.lat) + noise * 0.1;
  const cellTemp = airTempC + onPanel * 0.028;
  const yieldPerKw = (onPanel / 1000) * (1 - 0.0035 * (cellTemp - 25)) * 0.9;

  const rowKw: Record<string, number> = {};
  let powerKw = 0;
  for (const row of rows) {
    const kw = Math.max(0, row.ratedKw * yieldPerKw * row.health * wobble);
    rowKw[row.id] = kw;
    powerKw += kw;
  }

  const parOpen = (light.direct + light.diffuse) * PAR_PER_WATT * wobble;
  const lit = 1 - shadedFraction(sun, angle, tracker);
  const parUnder =
    (light.direct * lit + light.diffuse * SKY_VIEW_UNDER_PANELS) * PAR_PER_WATT * wobble;

  const zones: Record<string, ZoneReading> = {};
  let moistureSum = 0;
  const place = { origin: site.origin, tracker };
  for (const zone of layout.zones) {
    const growth = growthOn(zone, date, place);
    const moisturePct = zoneMoisture(zone, minutes) + noise * 0.15;
    const [low, high] = zone.moistureRange;
    moistureSum += moisturePct;
    zones[zone.id] = {
      moisturePct,
      par: zone.underPanels ? parUnder : parOpen,
      status: growth.standing && (moisturePct < low || moisturePct > high) ? 'warning' : 'nominal',
      growth,
    };
  }

  const sensors: Record<string, SensorReading> = {};
  for (const s of layout.sensors) {
    sensors[s.id] = readSensor(s, zones, parOpen, parUnder, airTempC);
  }

  return {
    time: iso,
    powerKw,
    airTempC,
    humidityPct: humidity(date, minutes),
    trackerAngleDeg: (angle * 180) / Math.PI,
    parOpen,
    parUnderPanels: parUnder,
    meanMoisturePct: moistureSum / layout.zones.length,
    rowKw,
    zones,
    sensors,
  };
}

/**
 * Stands in for a live WebSocket feed. It answers straight away when the clock moves and sends
 * a fresh reading every two seconds. Swap the inside for a real WebSocket to go live.
 */
export class TelemetrySocket {
  private timer: ReturnType<typeof setInterval> | undefined;
  private iso = '';

  constructor(
    private readonly layout: SiteLayout,
    private readonly onFrame: (frame: TelemetryFrame) => void,
  ) {}

  open(iso: string): void {
    this.requestTime(iso);
    this.timer = setInterval(() => this.push(Math.random() * 2 - 1), 2000);
  }

  requestTime(iso: string): void {
    this.iso = iso;
    this.push(0);
  }

  close(): void {
    clearInterval(this.timer);
  }

  private push(noise: number): void {
    this.onFrame(frameAt(this.iso, this.layout, noise));
  }
}

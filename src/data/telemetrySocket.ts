import { shadedShare } from '../geo/shadeModel';
import { rectArea } from '../geo/shapes';
import { bedSkylines, hiddenShare } from '../geo/skyline';
import { siteClock, sunAt } from '../geo/sunPosition';
import type {
  CropZone,
  Running,
  SensorNode,
  SensorReading,
  SiteLayout,
  TelemetryFrame,
  ZoneReading,
} from '../types/platform';
import { spotOf } from './cropLight';
import { dayNumber, growthOn, zoneOn } from './growthModel';
import { gainOf } from './panelHealth';
import { rowYields, turnedTo } from './solarYield';
import { airTemperature, humidity, irradianceAt, PAR_PER_WATT } from './weather';

const IRRIGATION_START = 360; // 06:00

/** Moisture peaks after the morning irrigation, then dries out; open ground dries faster. */
function zoneMoisture(zone: CropZone, covered: number, minutes: number): number {
  const since = (minutes - IRRIGATION_START + 1440) % 1440;
  const dryOut = 520 + 580 * Math.min(1, covered / 0.5);
  return zone.baseMoisture + 7 * Math.exp(-since / dryOut);
}

function readSensor(
  sensor: SensorNode,
  zones: Record<string, ZoneReading>,
  parOpen: number,
  airTemp: number,
  off: boolean,
  mute: boolean,
): SensorReading {
  if (off) return { status: 'offline', display: 'Off' };
  if (mute) return { status: 'offline', display: 'Broken' };
  if (!sensor.online) return { status: 'offline', display: 'Offline' };
  if (sensor.kind === 'weather') {
    return { status: 'nominal', display: `${airTemp.toFixed(1)} °C` };
  }
  if (sensor.kind === 'light') {
    return {
      status: 'nominal',
      display: `${Math.round(zones[sensor.zoneId ?? '']?.par ?? parOpen)} µmol`,
    };
  }
  const zone = zones[sensor.zoneId ?? ''];
  return { status: zone.status, display: `${zone.moisturePct.toFixed(0)}%` };
}

/** Works out every reading on the site for one moment in time. */
export function frameAt(
  iso: string,
  layout: SiteLayout,
  noise = 0,
  /** What the control panel does right now; without it everything runs as designed. */
  running: Running | null = null,
): TelemetryFrame {
  const { site, tracker, rows } = layout;
  const { climate } = site;
  const { date, minutes } = siteClock(iso, site.timeZone);
  const sun = sunAt(iso, site.origin);
  const light = irradianceAt(date, minutes, sun, climate);
  const wobble = 1 + noise * 0.012;
  const airTempC = airTemperature(date, minutes, site.origin.lat, climate) + noise * 0.1;

  const { angles, perKw } = rowYields(sun, light, airTempC, turnedTo(layout, running));
  const rowKw: Record<string, number> = {};
  const rowTiltDeg: Record<string, number> = {};
  let powerKw = 0;
  rows.forEach((row, i) => {
    const kw = row.ratedKw * perKw[i] * row.health * wobble * gainOf(site.id, row, running);
    rowKw[row.id] = kw;
    rowTiltDeg[row.id] = (angles[i] * 180) / Math.PI;
    powerKw += kw;
  });

  const parOpen = (light.direct + light.diffuse) * PAR_PER_WATT * wobble;
  const zones: Record<string, ZoneReading> = {};
  let moistureSum = 0;
  let underSum = 0;
  let underArea = 0;
  for (const zone of layout.zones) {
    const spot = spotOf(layout, zone);
    const below = rows.length ? 1 - shadedShare(zone.strips, sun, rows, angles, tracker) : 1;
    const lit = below * (1 - hiddenShare(bedSkylines(site.around, zone.strips), sun));
    const par = (light.direct * lit + light.diffuse * spot.sky) * PAR_PER_WATT * wobble;
    if (zone.underPanels) {
      const area = zone.strips.reduce((sum, s) => sum + rectArea(s), 0);
      underSum += par * area;
      underArea += area;
    }
    const now = zoneOn(zone, dayNumber(date));
    const growth = growthOn(now, date, spot);
    const moisturePct = zoneMoisture(now, spot.covered, minutes) + noise * 0.15;
    const [low, high] = now.moistureRange;
    moistureSum += moisturePct;
    zones[zone.id] = {
      moisturePct,
      par,
      status: growth.standing && (moisturePct < low || moisturePct > high) ? 'warning' : 'nominal',
      growth,
      now,
    };
  }
  const parUnder = underArea ? underSum / underArea : parOpen;

  const sensors: Record<string, SensorReading> = {};
  for (const s of layout.sensors) {
    sensors[s.id] = readSensor(s, zones, parOpen, airTempC, !!running?.sensorsOff.includes(s.id), !!running?.mute.includes(s.id));
  }

  return {
    time: iso,
    powerKw,
    airTempC,
    humidityPct: humidity(date, minutes, climate),
    parOpen,
    parUnderPanels: parUnder,
    meanMoisturePct: moistureSum / layout.zones.length,
    rowKw,
    rowTiltDeg,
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
    private readonly running: () => Running,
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
    this.onFrame(frameAt(this.iso, this.layout, noise, this.running()));
  }
}

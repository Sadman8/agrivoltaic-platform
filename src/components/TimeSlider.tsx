import { useEffect, useMemo } from 'react';
import { daylightTimes, formatClock, siteClock, siteTimeToIso, sunAt } from '../geo/sunPosition';
import { skyColorsAt } from '../maps/layerSync';
import { usePlatformStore } from '../store/usePlatformStore';

const PLAY_STEP_MIN = 3;
const PLAY_TICK_MS = 50;
const TOP_ALTITUDE = 84;
const BOTTOM_ALTITUDE = -36;

/** Height on the ribbon, 0 at the top and 100 at the bottom, for a sun altitude in degrees. */
function heightFor(altitude: number): number {
  const a = Math.max(BOTTOM_ALTITUDE, Math.min(TOP_ALTITUDE, altitude));
  return ((TOP_ALTITUDE - a) / (TOP_ALTITUDE - BOTTOM_ALTITUDE)) * 100;
}

function usePlayback(minutes: number, date: string, timeZone: string): void {
  const playing = usePlatformStore((s) => s.playing);
  const setTime = usePlatformStore((s) => s.setActiveDateTime);
  useEffect(() => {
    if (!playing) return;
    const timer = setTimeout(() => {
      setTime(siteTimeToIso(date, (minutes + PLAY_STEP_MIN) % 1440, timeZone));
    }, PLAY_TICK_MS);
    return () => clearTimeout(timer);
  }, [playing, minutes, date, timeZone, setTime]);
}

/**
 * The day as a ribbon of sky. The sun sits on its true path for the chosen date, and dragging it
 * moves the light, the shadows, the panels and every reading.
 */
export function TimeSlider() {
  const { origin, timeZone } = usePlatformStore((s) => s.layout.site);
  const iso = usePlatformStore((s) => s.activeDateTime);
  const playing = usePlatformStore((s) => s.playing);
  const setTime = usePlatformStore((s) => s.setActiveDateTime);
  const setPlaying = usePlatformStore((s) => s.setPlaying);
  const { date, minutes } = siteClock(iso, timeZone);
  usePlayback(minutes, date, timeZone);

  const day = useMemo(() => {
    const points: string[] = [];
    const stops: string[] = [];
    for (let m = 0; m <= 1440; m += 15) {
      const altitude = sunAt(siteTimeToIso(date, m, timeZone), origin).altitudeDeg;
      points.push(`${m},${heightFor(altitude).toFixed(1)}`);
      const sky = skyColorsAt(altitude);
      const color = altitude > -4 && altitude < 9 ? sky.horizon : sky.zenith;
      stops.push(`${color} ${((m / 1440) * 100).toFixed(1)}%`);
    }
    return {
      path: points.join(' '),
      sky: `linear-gradient(to right, ${stops.join(', ')})`,
      light: daylightTimes(date, origin, timeZone),
    };
  }, [date, origin, timeZone]);

  const altitude = sunAt(iso, origin).altitudeDeg;
  const percent = (m: number) => `${(m / 1440) * 100}%`;

  return (
    <div className="flex min-w-0 flex-col gap-2 sm:flex-row sm:items-stretch sm:gap-4">
      <div className="flex items-center gap-3 sm:w-40 sm:flex-col sm:items-start sm:justify-between sm:gap-1">
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setPlaying(!playing)}
            aria-label={playing ? 'Pause the day' : 'Play the day'}
            className="grid size-10 place-items-center rounded-full bg-ink text-white hover:bg-cell"
          >
            <svg viewBox="0 0 16 16" className="size-4" fill="currentColor" aria-hidden="true">
              {playing ? <path d="M3 2h4v12H3zM9 2h4v12H9z" /> : <path d="M4 2l10 6-10 6z" />}
            </svg>
          </button>
          <output className="font-condensed text-3xl font-semibold tabular-nums">
            {formatClock(minutes)}
          </output>
        </div>
        <div className="flex items-center gap-2 text-sm">
          <input
            type="date"
            aria-label="Date"
            value={date}
            onChange={(e) => {
              if (e.target.value) setTime(siteTimeToIso(e.target.value, minutes, timeZone));
            }}
            className="w-32 rounded border border-line bg-white px-1.5 py-1"
          />
        </div>
      </div>

      <div className="min-w-0 flex-1">
        <div className="day-ribbon relative h-20 rounded-md" style={{ background: day.sky }}>
          <svg
            viewBox="0 0 1440 100"
            preserveAspectRatio="none"
            className="absolute inset-0 h-full w-full"
            aria-hidden="true"
          >
            <line
              x1="0"
              x2="1440"
              y1={heightFor(0)}
              y2={heightFor(0)}
              stroke="#fff"
              strokeOpacity="0.45"
              vectorEffect="non-scaling-stroke"
            />
            <polyline
              points={day.path}
              fill="none"
              stroke="#fff"
              strokeOpacity="0.9"
              strokeWidth="2"
              vectorEffect="non-scaling-stroke"
            />
          </svg>
          {day.light && (
            <>
              {/* At night the sun's path runs along the bottom, so the labels sit at the top. */}
              <span
                className="ribbon-label"
                style={{
                  right: `min(calc(100% - ${percent(day.light.sunriseMin - 30)}), calc(100% - 5.5rem))`,
                }}
              >
                Sunrise {formatClock(day.light.sunriseMin)}
              </span>
              <span
                className="ribbon-label"
                style={{
                  left: `min(${percent(day.light.sunsetMin + 30)}, calc(100% - 5.25rem))`,
                }}
              >
                Sunset {formatClock(day.light.sunsetMin)}
              </span>
            </>
          )}
          <span
            className={`sun-handle ${altitude < 0 ? 'sun-handle-down' : ''}`}
            style={{ left: percent(minutes), top: `${heightFor(altitude)}%` }}
          />
          <input
            type="range"
            min={0}
            max={1439}
            step={5}
            value={minutes}
            aria-label="Time of day"
            aria-valuetext={formatClock(minutes)}
            onChange={(e) => {
              setPlaying(false);
              setTime(siteTimeToIso(date, Number(e.target.value), timeZone));
            }}
            className="day-ribbon-input"
          />
        </div>
        <div className="relative mt-1 h-4 text-xs text-slate tabular-nums" aria-hidden="true">
          {[3, 6, 9, 12, 15, 18, 21].map((h) => (
            <span key={h} className="absolute -translate-x-1/2" style={{ left: percent(h * 60) }}>
              {formatClock(h * 60)}
            </span>
          ))}
        </div>
      </div>
    </div>
  );
}

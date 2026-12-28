import { useMemo } from 'react';
import { concernFor, dateOf, dayNumber, formatDay, growSeason, yearlyDay } from '../data/growthModel';
import { usePlatformStore } from '../store/usePlatformStore';
import { SeasonShape } from './SeasonShape';

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/**
 * The year as a planting calendar: one line for each crop, drawn from planting to harvest. Dragging
 * along it moves the date, and with it the size of every plant in the field.
 */
export function SeasonRibbon({ date, onPick }: { date: string; onPick: (date: string) => void }) {
  const layout = usePlatformStore((s) => s.layout);
  const selectEntity = usePlatformStore((s) => s.selectEntity);
  const year = Number(date.slice(0, 4));
  const start = Date.UTC(year, 0, 1) / 86_400_000;
  const days = Date.UTC(year + 1, 0, 1) / 86_400_000 - start;
  const today = dayNumber(date) - start;

  const lines = useMemo(() => {
    const place = { origin: layout.site.origin, tracker: layout.tracker };
    // Zones that are planted together share a line.
    const crops = layout.zones.filter(
      (z, i) => layout.zones.findIndex((other) => other.planting === z.planting) === i,
    );
    return crops.map((zone) => {
      // A crop planted late last year can still be growing in January.
      const seasons = [year - 1, year]
        .map((y) => growSeason(zone.plant, zone.underPanels, yearlyDay(zone.planted, y), place))
        .filter((s) => s.end > start);
      return { zone, seasons, warn: concernFor(zone.plant, seasons[seasons.length - 1]) !== 'none' };
    });
  }, [layout, year, start]);

  return (
    <div className="flex min-w-0 flex-1 gap-2">
      <div className="w-24 shrink-0 text-xs">
        <ul className="flex h-20 flex-col leading-none">
          {lines.map(({ zone, warn }) => (
            <li key={zone.id} className="flex min-h-0 flex-1">
              <button
                type="button"
                onClick={() => selectEntity('crop_zone', zone.id)}
                title={warn ? 'Needs attention: click to see why' : 'Click for details'}
                className={`w-full truncate rounded-sm text-left hover:underline ${
                  warn ? 'font-semibold text-alert' : ''
                }`}
              >
                {zone.crop}
                {warn && <span className="sr-only">, needs attention</span>}
              </button>
            </li>
          ))}
        </ul>
        <p className="mt-1 flex h-4 items-center gap-1.5 text-slate">
          <span className="size-2.5 rounded-sm bg-sun" />
          Harvest
        </p>
      </div>
      <div className="min-w-0 flex-1">
        <div className="day-ribbon relative h-20 rounded-md bg-white">
          <svg
            viewBox={`0 0 ${days} ${lines.length}`}
            preserveAspectRatio="none"
            className="absolute inset-0 h-full w-full"
            aria-hidden="true"
          >
            {MONTHS.map((m, i) =>
              i % 2 ? null : (
                <rect
                  key={m}
                  x={Date.UTC(year, i, 1) / 86_400_000 - start}
                  width={(Date.UTC(year, i + 1, 1) - Date.UTC(year, i, 1)) / 86_400_000}
                  height={lines.length}
                  fill="var(--color-mist)"
                />
              ),
            )}
            {lines.map(({ zone, seasons }, row) => (
              <g key={zone.id} transform={`translate(0 ${row + 0.1}) scale(1 0.84)`}>
                {seasons.map((s) => (
                  <SeasonShape key={s.planted} season={s} color={zone.color} from={start} />
                ))}
              </g>
            ))}
          </svg>
          <span className="season-marker" style={{ left: `${((today + 0.5) / days) * 100}%` }} />
          <input
            type="range"
            min={0}
            max={days - 1}
            value={today}
            aria-label="Day of the year"
            aria-valuetext={formatDay(start + today)}
            onChange={(e) => onPick(dateOf(start + Number(e.target.value)))}
            className="day-ribbon-input"
          />
        </div>
        <div className="mt-1 grid h-4 grid-cols-12 text-xs text-slate" aria-hidden="true">
          {MONTHS.map((m, i) => (
            <span key={m} className={i % 2 ? 'hidden text-center sm:block' : 'text-center max-sm:col-span-2 max-sm:text-left'}>
              {m}
            </span>
          ))}
        </div>
      </div>
    </div>
  );
}

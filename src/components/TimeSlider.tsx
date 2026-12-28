import { useEffect } from 'react';
import { dateOf, dayNumber, formatDayShort } from '../data/growthModel';
import { formatClock, siteClock, siteTimeToIso } from '../geo/sunPosition';
import { usePlatformStore } from '../store/usePlatformStore';
import { DayRibbon } from './DayRibbon';
import { SeasonRibbon } from './SeasonRibbon';

const DAY_STEP_MIN = 3;
const DAY_TICK_MS = 50;
const SEASON_TICK_MS = 90;
const NOON = 720;

const TIMELINES = [
  { timeline: 'day', label: 'Day' },
  { timeline: 'season', label: 'Season' },
] as const;

/** Moves the clock along while playing: through the hours of one day, or day after day. */
function usePlayback(date: string, minutes: number, timeZone: string): void {
  const playing = usePlatformStore((s) => s.playing);
  const timeline = usePlatformStore((s) => s.timeline);
  const setTime = usePlatformStore((s) => s.setActiveDateTime);
  useEffect(() => {
    if (!playing) return;
    const timer = setTimeout(
      () =>
        setTime(
          timeline === 'day'
            ? siteTimeToIso(date, (minutes + DAY_STEP_MIN) % 1440, timeZone)
            : siteTimeToIso(dateOf(dayNumber(date) + 1), minutes, timeZone),
        ),
      timeline === 'day' ? DAY_TICK_MS : SEASON_TICK_MS,
    );
    return () => clearTimeout(timer);
  }, [playing, timeline, minutes, date, timeZone, setTime]);
}

/** The time control: play through one day of sun, or through a season of growth. */
export function TimeSlider() {
  const site = usePlatformStore((s) => s.layout.site);
  const iso = usePlatformStore((s) => s.activeDateTime);
  const { playing, timeline, setActiveDateTime, setPlaying, setTimeline } = usePlatformStore();
  const { timeZone } = site;
  const { date, minutes } = siteClock(iso, timeZone);
  usePlayback(date, minutes, timeZone);

  const byDay = timeline === 'day';
  const what = byDay ? 'day' : 'season';

  const togglePlay = () => {
    // A season is watched at midday, when the field is well lit all year.
    if (!playing && !byDay && Math.abs(minutes - NOON) > 150) {
      setActiveDateTime(siteTimeToIso(date, NOON, timeZone));
    }
    setPlaying(!playing);
  };

  return (
    <div className="flex min-w-0 flex-col gap-2 sm:flex-row sm:items-stretch sm:gap-4">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2 sm:w-40 sm:flex-col sm:flex-nowrap sm:items-start sm:justify-between sm:gap-1">
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={togglePlay}
            aria-label={playing ? `Pause the ${what}` : `Play the ${what}`}
            className="grid size-9 place-items-center rounded-full bg-ink text-white hover:bg-cell"
          >
            <svg viewBox="0 0 16 16" className="size-4" fill="currentColor" aria-hidden="true">
              {playing ? <path d="M3 2h4v12H3zM9 2h4v12H9z" /> : <path d="M4 2l10 6-10 6z" />}
            </svg>
          </button>
          <output className="font-condensed text-3xl leading-none font-semibold tabular-nums">
            {byDay ? formatClock(minutes) : formatDayShort(dayNumber(date))}
          </output>
        </div>
        {byDay ? (
          <input
            type="date"
            aria-label="Date"
            value={date}
            onChange={(e) => {
              if (e.target.value) setActiveDateTime(siteTimeToIso(e.target.value, minutes, timeZone));
            }}
            className="w-32 rounded border border-line bg-white px-1.5 py-0.5 text-sm"
          />
        ) : (
          <input
            type="time"
            aria-label="Time of day"
            value={formatClock(minutes)}
            onChange={(e) => {
              const [h, m] = e.target.value.split(':').map(Number);
              if (e.target.value) setActiveDateTime(siteTimeToIso(date, h * 60 + m, timeZone));
            }}
            className="w-32 rounded border border-line bg-white px-1.5 py-0.5 text-sm"
          />
        )}
        <div role="group" aria-label="Move through" className="flex rounded bg-mist p-0.5 text-sm">
          {TIMELINES.map((t) => (
            <button
              key={t.timeline}
              type="button"
              aria-pressed={timeline === t.timeline}
              onClick={() => setTimeline(t.timeline)}
              className={`rounded px-2.5 py-0.5 font-medium ${
                timeline === t.timeline ? 'bg-ink text-white' : 'hover:bg-white'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>
      </div>

      {byDay ? (
        <DayRibbon
          site={site}
          date={date}
          minutes={minutes}
          onPick={(m) => {
            setPlaying(false);
            setActiveDateTime(siteTimeToIso(date, m, timeZone));
          }}
        />
      ) : (
        <SeasonRibbon
          date={date}
          onPick={(d) => {
            setPlaying(false);
            setActiveDateTime(siteTimeToIso(d, minutes, timeZone));
          }}
        />
      )}
    </div>
  );
}

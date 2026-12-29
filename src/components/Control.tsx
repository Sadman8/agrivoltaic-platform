import { Droplets, X } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { dayName } from '../data/alerts';
import {
  holdText,
  minutesText,
  pumpBlock,
  SALT_SOURCE,
  saltLimit,
  soilAt,
  soilOf,
  type Controls,
} from '../data/control';
import { daysOf } from '../data/forecast';
import { WEATHER_SOURCE } from '../data/realWeather';
import { formatClock, siteClock } from '../geo/sunPosition';
import { loadForecast, send, useAlerts, useControls, useControlStore, useForecast } from '../store/useControlStore';
import { usePlatformStore } from '../store/usePlatformStore';
import type { SiteLayout } from '../types/platform';
import { AlertList } from './AlertList';
import { PageFrame, Section, TestMode } from './PageFrame';
import { Choices, inputBox, mainButton, quietButton, Slider } from './Readings';

/** "Today 14:05" or "28 Dec 14:05", on the clock of the field. */
export function whenAt(iso: string, now: string, timeZone: string): string {
  const { date, minutes } = siteClock(iso, timeZone);
  const day =
    date === siteClock(now, timeZone).date
      ? 'Today'
      : new Date(`${date}T12:00:00Z`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' });
  return `${day} ${formatClock(minutes)}`;
}

/** A number that counts only once it is finished, so that half-typed numbers change nothing. */
export function NumberBox(props: { label: string; unit: string; value: number; min: number; max: number; onChange: (n: number) => void }) {
  const [text, setText] = useState<string | null>(null);
  const done = () => {
    const n = Number(text);
    if (text !== null && text.trim() && Number.isFinite(n)) {
      const next = Math.round(Math.max(props.min, Math.min(props.max, n)));
      if (next !== props.value) props.onChange(next);
    }
    setText(null);
  };
  return (
    <label className="flex items-center justify-between gap-3">
      <span className="text-slate">{props.label}</span>
      <span className="flex shrink-0 items-center gap-2">
        <input
          inputMode="numeric"
          value={text ?? String(props.value)}
          onChange={(e) => setText(e.target.value)}
          onBlur={done}
          onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()}
          className={`w-16 px-2 py-1 text-right font-mono text-sm ${inputBox}`}
        />
        <span className="w-10 text-sm text-slate">{props.unit}</span>
      </span>
    </label>
  );
}

export function Switch(props: { label: string; note?: string; on: boolean; onChange: (on: boolean) => void }) {
  return (
    <label className="flex cursor-pointer items-start justify-between gap-3">
      <span>
        {props.label}
        {props.note && <span className="block text-sm text-slate">{props.note}</span>}
      </span>
      <input type="checkbox" role="switch" checked={props.on} onChange={(e) => props.onChange(e.target.checked)} className="switch mt-0.5" />
    </label>
  );
}

function Pump({ c, layout, now }: { c: Controls; layout: SiteLayout; now: string }) {
  const { timeZone } = layout.site;
  const block = pumpBlock(c, layout);
  const [start, setStart] = useState('06:00');
  const [minutes, setMinutes] = useState(30);
  const ran = c.pump ? Date.parse(now) - Date.parse(c.pump.from) : 0;
  const total = c.pump ? Date.parse(c.pump.until) - Date.parse(c.pump.from) : 1;
  const left = Math.max(1, Math.ceil((total - ran) / 60_000));
  return (
    <Section title="Water pump">
      <div className="flex flex-wrap items-center gap-4">
        <Droplets className={`size-9 shrink-0 ${c.pump ? 'text-accent' : 'text-chart-other'}`} strokeWidth={1.5} aria-hidden="true" />
        <div className="min-w-0 flex-1 basis-40" aria-live="polite">
          <p className="text-xl font-medium">{c.pump ? 'Pumping' : 'Off'}</p>
          <p className="text-sm text-slate">
            {c.pump
              ? `Stops by itself at ${formatClock(siteClock(c.pump.until, timeZone).minutes)}, in ${minutesText(left)}`
              : block
                ? `It may not run now: ${block}.`
                : `Stops by itself after ${minutesText(c.pumpMinutes)}`}
          </p>
        </div>
        {c.pump ? (
          <button type="button" onClick={() => send({ do: 'pump', on: false })} className="rounded-md bg-alert px-4 py-2 font-medium text-on-accent hover:brightness-110">
            Stop pump
          </button>
        ) : (
          <button type="button" disabled={!!block} onClick={() => send({ do: 'pump', on: true, minutes: c.pumpMinutes })} className={mainButton}>
            Start pump
          </button>
        )}
      </div>
      {c.pump && (
        <div className="h-1 overflow-hidden rounded-full bg-edge" aria-hidden="true">
          <div className="h-full bg-accent" style={{ width: `${Math.min(100, (ran / total) * 100)}%` }} />
        </div>
      )}
      <NumberBox label="Stop by itself after" unit="min" value={c.pumpMinutes} min={1} max={240} onChange={(pumpMinutes) => send({ do: 'set', change: { pumpMinutes } })} />
      <Switch
        label="Keep the pump off when the water is too salty"
        on={c.saltStop}
        onChange={(saltStop) => send({ do: 'set', change: { saltStop } })}
      />

      <div className="border-t border-line pt-3">
        <h3 className="font-medium">Watering times, every day</h3>
        {c.times.length > 0 && (
          <ul className="mt-1 divide-y divide-line">
            {c.times.map((t) => (
              <li key={t.id} className="flex items-center gap-3 py-1.5">
                <span className="font-mono">{formatClock(t.start)}</span>
                <span className="mr-auto text-slate">for {minutesText(t.minutes)}</span>
                <input
                  type="checkbox"
                  role="switch"
                  aria-label={`Watering at ${formatClock(t.start)}`}
                  checked={t.on}
                  onChange={(e) => send({ do: 'time', time: { ...t, on: e.target.checked } })}
                  className="switch"
                />
                <button
                  type="button"
                  aria-label={`Remove watering at ${formatClock(t.start)}`}
                  onClick={() => send({ do: 'forgetTime', id: t.id })}
                  className="grid size-8 place-items-center rounded text-slate hover:bg-mist hover:text-ink"
                >
                  <X className="size-4" aria-hidden="true" />
                </button>
              </li>
            ))}
          </ul>
        )}
        <form
          className="mt-2 flex flex-wrap items-end gap-3"
          onSubmit={(e) => {
            e.preventDefault();
            const [h, m] = start.split(':').map(Number);
            if (!Number.isFinite(h) || !Number.isFinite(m)) return;
            send({ do: 'time', time: { id: crypto.randomUUID(), start: h * 60 + m, minutes, on: true } });
          }}
        >
          <label className="text-sm text-slate">
            Start at
            <input type="time" required value={start} onChange={(e) => setStart(e.target.value)} className={`mt-1 block px-2 py-1 font-mono text-ink ${inputBox}`} />
          </label>
          <label className="text-sm text-slate">
            For
            <select value={minutes} onChange={(e) => setMinutes(Number(e.target.value))} className={`mt-1 block px-2 py-1.5 text-ink ${inputBox}`}>
              {[10, 15, 20, 30, 45, 60, 90, 120].map((n) => <option key={n} value={n}>{minutesText(n)}</option>)}
            </select>
          </label>
          <button type="submit" disabled={c.times.length >= 8} className={quietButton}>Add watering time</button>
        </form>
      </div>
    </Section>
  );
}

function Reading(props: { label: string; value: string; unit: string; note: ReactNode; warn?: boolean }) {
  return (
    <div className="min-w-0">
      <dt className="text-sm text-slate">{props.label}</dt>
      <dd>
        <span className="font-mono text-xl">{props.value}</span> <span className="text-sm text-slate">{props.unit}</span>
        <span className={`block text-sm ${props.warn ? 'text-alert' : 'text-slate'}`}>{props.note}</span>
      </dd>
    </div>
  );
}

function Water({ c, layout, now }: { c: Controls; layout: SiteLayout; now: string }) {
  const { zones } = layout;
  const soil = soilAt(c, now);
  const { level, salt } = c.readings;
  const limit = saltLimit(zones);
  const seen = new Set<string>();
  const crops = zones.filter((z) => !seen.has(z.plant) && seen.add(z.plant));
  return (
    <Section title="Water and salt">
      <dl className="grid grid-cols-2 gap-4 sm:grid-cols-3">
        <Reading label="Soil moisture" value={soil.toFixed(0)} unit="%" note={c.pump ? 'Going up' : 'Drying slowly'} />
        <Reading
          label="Water on the field"
          value={level.toFixed(0)}
          unit="cm"
          warn={level >= c.floodAt}
          note={level >= c.floodAt ? 'Flood' : `Warns at ${c.floodAt} cm`}
        />
        <Reading
          label="Salt in the water"
          value={salt.toFixed(1)}
          unit="dS/m"
          warn={!!limit && salt > limit.whole}
          note={limit ? (salt > limit.whole ? `Too much for ${limit.crop.toLowerCase()}` : `Fine up to ${limit.whole.toFixed(1)}`) : 'No known limit for these crops'}
        />
      </dl>
      <table className="w-full">
        <caption className="sr-only">Soil moisture for each crop</caption>
        <thead className="text-left text-sm text-slate">
          <tr>
            <th scope="col" className="py-1 font-normal">Crop</th>
            <th scope="col" className="py-1 text-right font-normal">Soil</th>
            <th scope="col" className="py-1 text-right font-normal">Likes</th>
            <th scope="col" className="py-1 pl-3 text-right font-normal">Now</th>
          </tr>
        </thead>
        <tbody>
          {crops.map((z) => {
            const here = soilOf(z, zones, soil);
            const [low, high] = z.moistureRange;
            const word = here < low ? 'Dry' : here > high ? 'Too wet' : 'Good';
            return (
              <tr key={z.id} className="border-t border-line">
                <th scope="row" className="py-1.5 text-left font-normal">
                  <span className="mr-2 inline-block size-2.5 rounded-sm" style={{ background: z.color }} />
                  {z.crop}
                </th>
                <td className="text-right font-mono text-sm">{here.toFixed(0)}%</td>
                <td className="text-right font-mono text-sm text-slate">{low}–{high}%</td>
                <td className={`pl-3 text-right ${word === 'Good' ? '' : 'text-alert'}`}>{word}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
      <NumberBox label="Flood warning from" unit="cm" value={c.floodAt} min={1} max={200} onChange={(floodAt) => send({ do: 'set', change: { floodAt } })} />
      <details className="border-t border-line pt-3">
        <summary className="cursor-pointer font-medium">Try it: pretend sensors</summary>
        <div className="mt-2 space-y-2">
          <p className="text-sm text-slate">No sensors are connected. Move these to see how the warnings and the safety stop work.</p>
          <Slider label="Soil moisture" text={`${soil.toFixed(0)}%`} value={Math.round(soil)} min={5} max={55} step={1} onChange={(v) => send({ do: 'pretend', change: { soil: v } })} />
          <Slider label="Water on the field" text={`${level} cm`} value={level} min={0} max={60} step={1} onChange={(v) => send({ do: 'pretend', change: { level: v } })} />
          <Slider label="Salt in the water" text={`${salt.toFixed(1)} dS/m`} value={salt} min={0} max={6} step={0.1} onChange={(v) => send({ do: 'pretend', change: { salt: v } })} />
        </div>
      </details>
      <p className="text-sm text-slate">
        Salt limits: <a href={SALT_SOURCE.url} target="_blank" rel="noreferrer" className="text-accent underline underline-offset-2">{SALT_SOURCE.name}</a>
      </p>
    </Section>
  );
}

function Panels({ c, layout }: { c: Controls; layout: SiteLayout }) {
  const turning = layout.rows.filter((r) => r.tilt === 'sun').length;
  const fixed = layout.rows.length - turning;
  const [angle, setAngle] = useState(c.hold || 30);
  const most = layout.tracker.maxTiltDeg;
  if (!turning) {
    return (
      <Section title="Panel tilt">
        <p>{fixed ? 'All rows in this field are fixed, so there is nothing to turn.' : 'This field has no panels.'}</p>
      </Section>
    );
  }
  const mode = c.hold === null ? 'sun' : c.hold === 0 ? 'flat' : 'angle';
  return (
    <Section
      title="Panel tilt"
      note={`${turning} ${turning === 1 ? 'row turns' : 'rows turn'}${fixed ? `, ${fixed} fixed` : ''}. The 3D view shows it.`}
    >
      <p className="text-xl font-medium" aria-live="polite">Panels {holdText(c.hold)}</p>
      <Choices
        label="Panel tilt"
        value={mode}
        options={[
          { value: 'sun', label: 'Follow sun' },
          { value: 'flat', label: 'Lie flat' },
          { value: 'angle', label: 'Hold angle' },
        ]}
        onChange={(m) => send({ do: 'hold', hold: m === 'sun' ? null : m === 'flat' ? 0 : angle })}
      />
      {mode === 'angle' && (
        <Slider
          label="Angle"
          text={`${Math.abs(angle)}° ${angle > 0 ? 'east' : 'west'}`}
          value={angle}
          min={-most}
          max={most}
          step={5}
          onChange={(v) => {
            // Zero is lying flat, which has its own button.
            const next = v === 0 ? (angle > 0 ? -5 : 5) : v;
            setAngle(next);
            send({ do: 'hold', hold: next });
          }}
        />
      )}
      <Switch
        label="Lie flat by itself in strong wind"
        note="Looks three hours ahead in the forecast. You put the panels back yourself."
        on={c.autoFlat}
        onChange={(autoFlat) => send({ do: 'set', change: { autoFlat } })}
      />
      <NumberBox label="Strong wind from gusts of" unit="km/h" value={c.windLimit} min={10} max={200} onChange={(windLimit) => send({ do: 'set', change: { windLimit } })} />
      <p className="text-sm text-slate">Ask your panel supplier for the right wind limit. 60 km/h is only a starting point.</p>
    </Section>
  );
}

/** The forecast, or the button to ask for it. */
export function ForecastButton({ why }: { why: string }) {
  const weather = useControlStore((s) => s.weather);
  return (
    <div className="space-y-2">
      <p>{why}</p>
      <button type="button" disabled={weather === 'loading'} onClick={() => void loadForecast()} className={mainButton}>
        {weather === 'loading' ? 'Getting the forecast…' : 'Get the forecast'}
      </button>
      {weather === 'failed' && <p className="text-alert">The weather service did not answer. Check the internet and try again.</p>}
      <p className="text-sm text-slate">Only a rounded location, about 1 km, is sent to {WEATHER_SOURCE.name}.</p>
    </div>
  );
}

function Weather({ c, layout, now }: { c: Controls; layout: SiteLayout; now: string }) {
  const forecast = useForecast();
  const weather = useControlStore((s) => s.weather);
  const { timeZone } = layout.site;
  if (!forecast) {
    return (
      <Section title="Weather this week">
        <ForecastButton why="The forecast gives warnings for storms, heavy rain, heat and plant diseases." />
      </Section>
    );
  }
  const today = siteClock(now, timeZone).date;
  return (
    <Section title="Weather this week">
      <table className="w-full">
        <thead className="text-sm text-slate">
          <tr>
            <th scope="col" className="py-1 text-left font-normal">Day</th>
            <th scope="col" className="py-1 text-right font-normal">°C</th>
            <th scope="col" className="py-1 text-right font-normal">Rain</th>
            <th scope="col" className="py-1 text-right font-normal">Gusts</th>
          </tr>
        </thead>
        <tbody>
          {daysOf(forecast, today).map((d) => (
            <tr key={d.date} className="border-t border-line">
              <th scope="row" className="py-1.5 text-left font-normal">{d.date === today ? 'Today' : dayName(d.date)}</th>
              <td className="text-right font-mono text-sm">{Math.round(d.min)}–{Math.round(d.max)}</td>
              <td className={`text-right font-mono text-sm ${d.rain >= 50 ? 'text-alert' : ''}`}>{Math.round(d.rain)} mm</td>
              <td className={`text-right font-mono text-sm ${d.gust >= c.windLimit ? 'text-alert' : ''}`}>{Math.round(d.gust)} km/h</td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className="text-sm text-slate">
        Updated: {whenAt(forecast.fetched, now, timeZone)}. Weather data by{' '}
        <a href={WEATHER_SOURCE.url} target="_blank" rel="noreferrer" className="text-accent underline underline-offset-2">{WEATHER_SOURCE.name}</a>.{' '}
        {weather === 'loading' ? 'Renewing…' : weather === 'failed' ? 'It could not be renewed just now.' : ''}
      </p>
    </Section>
  );
}

function History({ c, now, timeZone }: { c: Controls; now: string; timeZone: string }) {
  const [all, setAll] = useState(false);
  const [name, setName] = useState(c.name);
  const shown = all ? c.log : c.log.slice(0, 8);
  return (
    <Section title="History" note="Who changed what, and when.">
      <label className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <span className="text-slate">Your name</span>
        <input
          value={name}
          maxLength={40}
          placeholder="You"
          onChange={(e) => setName(e.target.value)}
          onBlur={() => name !== c.name && send({ do: 'set', change: { name } })}
          className={`w-44 px-2 py-1 ${inputBox}`}
        />
      </label>
      {shown.length ? (
        <ol className="divide-y divide-line">
          {shown.map((e) => (
            <li key={e.id} className="grid gap-x-4 py-1.5 sm:grid-cols-[7.5rem_1fr_auto]">
              <time dateTime={e.at} className="font-mono text-sm text-slate">{whenAt(e.at, now, timeZone)}</time>
              <span>{e.text}</span>
              <span className="text-sm text-slate">{e.who}</span>
            </li>
          ))}
        </ol>
      ) : (
        <p>Nothing yet. Every button you press here is written down.</p>
      )}
      {c.log.length > 8 && (
        <button type="button" onClick={() => setAll(!all)} className={quietButton}>
          {all ? 'Show fewer' : `Show all ${c.log.length}`}
        </button>
      )}
    </Section>
  );
}

/** Everything a person needs to look after the land from far away. */
export function Control({ onClose }: { onClose: () => void }) {
  const layout = usePlatformStore((s) => s.layout);
  const c = useControls();
  const now = useControlStore((s) => s.now);
  const notSaved = useControlStore((s) => s.notSaved);
  const alerts = useAlerts();
  const { site } = layout;
  return (
    <PageFrame page="control" title={`${site.name} control panel`} onClose={onClose}>
      <main className="mx-auto max-w-[76rem] space-y-4 px-3 pt-5 pb-16 sm:px-6">
        <header className="space-y-2">
          <h1 id="page-title" className="text-2xl leading-tight font-semibold">Control panel</h1>
          <p className="text-slate">
            {site.name}. It is {formatClock(siteClock(now, site.timeZone).minutes)} there now.
          </p>
          <TestMode>No machine or sensor is connected, so nothing on real land moves. The safety stops work the way the real ones should.</TestMode>
          {notSaved && <p className="text-alert">This browser did not save your last change.</p>}
        </header>
        <Section title={alerts.length ? `Needs attention: ${alerts.length}` : 'Needs attention'}>
          <AlertList alerts={alerts} />
        </Section>
        <div className="grid items-start gap-4 lg:grid-cols-2">
          <div className="grid min-w-0 gap-4">
            <Pump c={c} layout={layout} now={now} />
            <Weather c={c} layout={layout} now={now} />
          </div>
          <div className="grid min-w-0 gap-4">
            <Water c={c} layout={layout} now={now} />
            <Panels c={c} layout={layout} />
          </div>
        </div>
        <History c={c} now={now} timeZone={site.timeZone} />
      </main>
    </PageFrame>
  );
}

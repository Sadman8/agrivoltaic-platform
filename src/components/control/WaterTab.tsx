import { Droplets, X } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { autoPumpBlock, levelSaid, minutesText, OWN_SENSORS, pumpBlock, SALT_SOURCE, saltLimit, saltSaid, soilMean, soilsAt, unheard } from '../../data/control';
import { isBlind, MOST_TIMES } from '../../data/controlDo';
import { dayNumber, zoneOn } from '../../data/growthModel';
import { formatClock, siteClock } from '../../geo/sunPosition';
import { send } from '../../store/useControlStore';
import type { TabProps } from '../Control';
import { NumberBox, Switch } from '../ControlParts';
import { Section } from '../PageFrame';
import { inputBox, mainButton, quietButton } from '../Readings';
import { TroublesOf, TryTrouble } from './Troubles';

const LENGTHS = [5, 10, 15, 20, 30, 45, 60, 90, 120];
const left = (until: string, now: string) => Math.max(1, Math.ceil((Date.parse(until) - Date.parse(now)) / 60_000));

function Pump({ c, layout, now }: TabProps) {
  const block = pumpBlock(c, layout);
  const until = Object.values(c.pump?.zones ?? {}).sort().at(-1) ?? now;
  const ran = c.pump ? Date.parse(now) - Date.parse(c.pump.from) : 0;
  const total = c.pump ? Date.parse(until) - Date.parse(c.pump.from) : 1;
  const beds = Object.keys(c.pump?.zones ?? {}).length;
  return (
    <Section title="Water pump">
      <div className="flex flex-wrap items-center gap-4">
        <Droplets className={`size-9 shrink-0 ${c.pump ? 'text-accent' : 'text-chart-other'}`} strokeWidth={1.5} aria-hidden="true" />
        <div className="min-w-0 flex-1 basis-40" aria-live="polite">
          <p className="text-xl font-medium">{c.pump ? 'Pumping' : 'Off'}</p>
          <p className="text-sm text-slate">
            {c.pump
              ? `${beds} ${beds === 1 ? 'valve is' : 'valves are'} open. Stops in ${minutesText(left(until, now))}.`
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
            Water all beds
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
        label="Stop when the water is too salty"
        note="Keeps salt water from the river or the well off the crops."
        on={c.saltStop}
        onChange={(saltStop) => send({ do: 'set', change: { saltStop } })}
      />
    </Section>
  );
}

function Valves({ c, layout, now }: TabProps) {
  const today = dayNumber(siteClock(now, layout.site.timeZone).date);
  const soils = soilsAt(c, layout, now);
  const block = pumpBlock(c, layout);
  const [minutes, setMinutes] = useState(15);
  const auto = autoPumpBlock(c, layout);
  return (
    <Section title="A valve for each crop" note="Each bed gets its own water and its own time.">
      <label className="flex items-center justify-between gap-3">
        <span className="text-slate">Water one bed for</span>
        <select value={minutes} onChange={(e) => setMinutes(Number(e.target.value))} className={`px-2 py-1.5 ${inputBox}`}>
          {LENGTHS.map((n) => <option key={n} value={n}>{minutesText(n)}</option>)}
        </select>
      </label>
      <ul className="divide-y divide-line border-y border-line">
        {layout.zones.map((bed) => {
          const zone = zoneOn(bed, today);
          const soil = soils[bed.id];
          const [low, high] = zone.moistureRange;
          const word = soil < low ? 'Dry' : soil > high ? 'Too wet' : 'Good';
          const until = c.pump?.zones[bed.id];
          const open = !c.closed.includes(bed.id);
          const blind = isBlind(c, layout, bed.id);
          return (
            <li key={bed.id} className="flex flex-wrap items-center gap-x-3 gap-y-2 py-2.5">
              <span className="size-3 shrink-0 rounded-sm" style={{ background: zone.color }} aria-hidden="true" />
              <div className="min-w-0 flex-1 basis-40">
                <p className="font-medium">{zone.name}</p>
                <p className="text-sm text-slate">
                  {blind ? (
                    <span className="text-alert">{c.autoWater ? 'No soil reading, so it gets no water by itself' : 'No soil reading'}</span>
                  ) : (
                    <>
                      <span className="font-mono">{soil.toFixed(0)}%</span> <span className={word === 'Good' ? '' : 'text-alert'}>{word}</span>
                    </>
                  )}
                  {'. '}
                  <span>Likes {low}–{high}%</span>
                </p>
              </div>
              {until ? (
                <button type="button" onClick={() => send({ do: 'pump', on: false, zones: [bed.id] })} className={quietButton}>
                  Stop, {left(until, now)} min left
                </button>
              ) : (
                <button type="button" disabled={!!block || !open} onClick={() => send({ do: 'pump', on: true, minutes, zones: [bed.id] })} className={quietButton}>
                  Water now
                </button>
              )}
              <label className="flex items-center gap-2 text-sm text-slate">
                <span className="w-12 text-right">{open ? 'Open' : 'Closed'}</span>
                <input
                  type="checkbox"
                  role="switch"
                  aria-label={`Valve for ${zone.name.toLowerCase()}`}
                  checked={open}
                  onChange={(e) => send({ do: 'valve', zone: bed.id, open: e.target.checked })}
                  className="switch"
                />
              </label>
            </li>
          );
        })}
      </ul>
      <p className="text-sm text-slate">A closed valve gets no water at all, also not from the times and the soil sensors.</p>
      <Switch
        label="Water by soil"
        note="Looks once an hour. A bed that is too dry gets water until its soil is good again."
        on={c.autoWater}
        onChange={(autoWater) => send({ do: 'set', change: { autoWater } })}
      />
      {c.autoWater && auto && <p className="text-alert">It waits now: {auto}.</p>}
      {c.autoWater && c.timesPaused && <p className="text-alert">It waits now, because watering is paused.</p>}
    </Section>
  );
}

function Times({ c, layout }: TabProps) {
  const [start, setStart] = useState('06:00');
  const [minutes, setMinutes] = useState(30);
  const [bed, setBed] = useState('');
  const nameOf = (zones?: string[]) => (zones ? layout.zones.filter((z) => zones.includes(z.id)).map((z) => z.crop).join(', ') || 'No bed' : 'All beds');
  return (
    <Section title="Watering times" note="Every day, on the clock of the field.">
      {c.times.length > 0 && (
        <>
          <ul className="divide-y divide-line">
            {c.times.map((t) => (
              <li key={t.id} className="flex items-center gap-3 py-1.5">
                <span className="font-mono">{formatClock(t.start)}</span>
                <span className="mr-auto text-slate">
                  <span>for {minutesText(t.minutes)}</span>
                  {', '}
                  <span>{nameOf(t.zones)}</span>
                </span>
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
        </>
      )}
      <Switch
        label="Pause everything that starts by itself"
        note="No watering times, no water by soil and no washing until you turn this off."
        on={c.timesPaused}
        onChange={(timesPaused) => send({ do: 'set', change: { timesPaused } })}
      />
      <form
        className="flex flex-wrap items-end gap-3"
        onSubmit={(e) => {
          e.preventDefault();
          const [h, m] = start.split(':').map(Number);
          if (!Number.isFinite(h) || !Number.isFinite(m)) return;
          send({ do: 'time', time: { id: crypto.randomUUID(), start: h * 60 + m, minutes, on: true, ...(bed && { zones: [bed] }) } });
        }}
      >
        <label className="text-sm text-slate">
          Start at
          <input type="time" required value={start} onChange={(e) => setStart(e.target.value)} className={`mt-1 block px-2 py-1 font-mono text-ink ${inputBox}`} />
        </label>
        <label className="text-sm text-slate">
          For
          <select value={minutes} onChange={(e) => setMinutes(Number(e.target.value))} className={`mt-1 block px-2 py-1.5 text-ink ${inputBox}`}>
            {LENGTHS.map((n) => <option key={n} value={n}>{minutesText(n)}</option>)}
          </select>
        </label>
        <label className="text-sm text-slate">
          Which bed
          <select value={bed} onChange={(e) => setBed(e.target.value)} className={`mt-1 block max-w-44 px-2 py-1.5 text-ink ${inputBox}`}>
            <option value="">All beds</option>
            {layout.zones.map((z) => <option key={z.id} value={z.id}>{z.name}</option>)}
          </select>
        </label>
        <button type="submit" disabled={c.times.length >= MOST_TIMES} className={quietButton}>Add watering time</button>
      </form>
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

function Levels({ c, layout, now }: TabProps) {
  const today = dayNumber(siteClock(now, layout.site.timeZone).date);
  const [level, salt] = [levelSaid(c), saltSaid(c)];
  const limit = saltLimit(layout.zones.map((z) => zoneOn(z, today)));
  const off = (id: string) => unheard(c, id);
  const [noLevel, noSalt] = [off(OWN_SENSORS.level), off(OWN_SENSORS.salt)];
  return (
    <Section title="Water and salt">
      <dl className="grid grid-cols-2 gap-4 sm:grid-cols-3">
        <Reading label="Soil moisture" value={soilMean(c, layout, now).toFixed(0)} unit="%" note={c.pump ? 'Going up' : 'Drying slowly'} />
        <Reading
          label="Water on the field"
          value={noLevel ? '–' : level.toFixed(0)}
          unit={noLevel ? '' : 'cm'}
          warn={noLevel || level >= c.floodAt}
          note={noLevel ? 'Sensor sends nothing' : level >= c.floodAt ? 'Flood' : `Warns at ${c.floodAt} cm`}
        />
        <Reading
          label="Salt in the water"
          value={noSalt ? '–' : salt.toFixed(1)}
          unit={noSalt ? '' : 'dS/m'}
          warn={noSalt || (!!limit && salt > limit.whole)}
          note={noSalt ? 'Sensor sends nothing' : limit ? (salt > limit.whole ? `Too much for ${limit.crop.toLowerCase()}` : `Fine up to ${limit.whole.toFixed(1)}`) : 'No known limit for these crops'}
        />
      </dl>
      <NumberBox label="Flood warning from" unit="cm" value={c.floodAt} min={1} max={200} onChange={(floodAt) => send({ do: 'set', change: { floodAt } })} />
      <p className="text-sm text-slate">
        Salt limits: <a href={SALT_SOURCE.url} target="_blank" rel="noreferrer" className="text-accent underline underline-offset-2">{SALT_SOURCE.name}</a>
      </p>
    </Section>
  );
}

export function WaterTab(props: TabProps) {
  return (
    <div className="grid items-start gap-4 lg:grid-cols-2">
      <div className="grid min-w-0 gap-4">
        <TroublesOf sort="water" {...props} />
        <Pump {...props} />
        <Valves {...props} />
      </div>
      <div className="grid min-w-0 gap-4">
        <Levels {...props} />
        <Times {...props} />
        <TryTrouble only="water" {...props} />
      </div>
    </div>
  );
}

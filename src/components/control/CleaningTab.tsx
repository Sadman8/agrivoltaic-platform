import { useState } from 'react';
import {
  DUST_A_DAY,
  dustMean,
  dustOf,
  glassHot,
  minutesText,
  OWN_SENSORS,
  rowsText,
  spotsLeft,
  unheard,
  WASH_LITRES,
  WASH_MINUTES,
  washBlock,
} from '../../data/control';
import { formatClock } from '../../geo/sunPosition';
import { send, useForecast } from '../../store/useControlStore';
import type { TabProps } from '../Control';
import { NumberBox } from '../ControlParts';
import { Section } from '../PageFrame';
import { Choices, inputBox, mainButton, Readings } from '../Readings';
import { RowBoard } from './RowBoard';
import { TroublesOf, TryTrouble } from './Troubles';

const DAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];

function Washing({ c, layout, now }: TabProps) {
  const [chosen, setChosen] = useState<string[]>([]);
  const known = chosen.filter((id) => layout.rows.some((r) => r.id === id));
  const rows = known.length ? known : layout.rows.map((r) => r.id);
  const panels = layout.rows.filter((r) => rows.includes(r.id)).reduce((s, r) => s + r.moduleCount, 0);
  const block = washBlock(c);
  const spots = spotsLeft(c, layout);
  const dustOff = unheard(c, OWN_SENSORS.dust);
  const done = c.wash ? Math.min(c.wash.rows.length, Math.floor((Date.parse(c.wash.held?.at ?? now) - Date.parse(c.wash.from)) / 60_000 / WASH_MINUTES)) : 0;
  return (
    <Section title="Cleaning pump" note="Washes the glass of the panels, one row after the other.">
      <div className="flex flex-wrap items-center gap-4">
        <div className="min-w-0 flex-1 basis-40" aria-live="polite">
          <p className="text-xl font-medium">{c.wash?.held ? <span className="text-alert">It waits</span> : c.wash ? 'Washing' : 'Off'}</p>
          <p className="text-sm text-slate">
            {c.wash?.held
              ? `Something is in its way after ${done} of ${c.wash.rows.length} rows. It goes on when you press “It is fixed”.`
              : c.wash
              ? `${done} of ${c.wash.rows.length} rows done. These rows are off until it is finished.`
              : block
                ? `It may not run now: ${block}.`
                : `${known.length ? rowsText(known, layout) : 'All rows'}: about ${minutesText(rows.length * WASH_MINUTES)} and ${(panels * WASH_LITRES).toLocaleString('en')} litres of water`}
          </p>
        </div>
        {c.wash ? (
          <button type="button" onClick={() => send({ do: 'wash', on: false })} className="rounded-md bg-alert px-4 py-2 font-medium text-on-accent hover:brightness-110">
            Stop washing
          </button>
        ) : (
          <button
            type="button"
            disabled={!!block}
            onClick={() => {
              send({ do: 'wash', on: true, rows });
              setChosen([]);
            }}
            className={mainButton}
          >
            {known.length ? 'Wash these rows' : 'Wash all rows'}
          </button>
        )}
      </div>
      {!c.wash && !block && glassHot(now, layout) && (
        <p className="text-sun">The glass is hot at this time of the day, and cold water can crack it. Early morning is better.</p>
      )}
      <RowBoard c={c} layout={layout} chosen={known} onChoose={setChosen} />
      {known.length === 1 && !dustOff && <Readings rows={[[`Dust on row ${known[0]}`, `${dustOf(c, known[0], now).toFixed(1)}%`]]} />}
      {spots.length > 0 && !dustOff && (
        <p className="text-sm">
          <span>{spots.length === 1 ? 'One row has' : `${spots.length} rows have`} panels that are dirtier than the rest: </span>
          <span className="font-mono">{spots.map((r) => r.id).join(', ')}</span>
        </p>
      )}
    </Section>
  );
}

function ByItself({ c, layout, now }: TabProps) {
  const forecast = useForecast();
  const dust = dustMean(c, layout, now);
  const off = unheard(c, OWN_SENSORS.dust);
  const last = Object.values(c.washed).sort().at(-1);
  const flip = (day: number) => send({ do: 'set', change: { washDays: c.washDays.includes(day) ? c.washDays.filter((d) => d !== day) : [...c.washDays, day].sort() } });
  return (
    <>
      <Section title="Dust">
        <p>
          <span className="mr-1 font-mono text-2xl">{off ? '–' : `${dust.toFixed(1)}%`}</span>{' '}
          <span className="text-slate">{off ? 'The dust sensor sends nothing' : 'less power because of dust'}</span>
        </p>
        <Readings rows={[['Last washed', last ? minutesOrDays(last, now) : 'Never in this app']]} />
        <p className="text-sm text-slate">
          The app counts {DUST_A_DAY}% more dust each day. That is our own estimate: a dusty road or a dry month makes it more, rain makes it less.
        </p>
      </Section>
      <Section title="Clean by itself">
        <Choices
          label="Clean by itself"
          value={c.autoWash}
          options={[
            { value: 'off', label: 'Off' },
            { value: 'days', label: 'On set days' },
            { value: 'dust', label: 'When dusty' },
          ]}
          onChange={(autoWash) => send({ do: 'set', change: { autoWash } })}
        />
        {c.autoWash === 'days' && (
          <div className="flex flex-wrap gap-1.5" role="group" aria-label="Washing days">
            {DAYS.map((name, i) => {
              const on = c.washDays.includes(i + 1);
              return (
                <button
                  key={name}
                  type="button"
                  aria-pressed={on}
                  onClick={() => flip(i + 1)}
                  className={`rounded-md border px-2.5 py-1 text-sm ${on ? 'border-accent bg-mist font-medium' : 'border-edge bg-well text-slate hover:border-accent'}`}
                >
                  {name}
                </button>
              );
            })}
          </div>
        )}
        {c.autoWash === 'dust' && (
          <NumberBox label="Wash when dust costs more than" unit="%" value={c.washFrom} min={1} max={40} onChange={(washFrom) => send({ do: 'set', change: { washFrom } })} />
        )}
        {c.autoWash !== 'off' && (
          <>
            <label className="flex items-center justify-between gap-3">
              <span className="text-slate">Start at</span>
              <input
                type="time"
                required
                value={formatClock(c.washStart)}
                onChange={(e) => {
                  const [h, m] = e.target.value.split(':').map(Number);
                  if (Number.isFinite(h) && Number.isFinite(m)) send({ do: 'set', change: { washStart: h * 60 + m } });
                }}
                className={`px-2 py-1 font-mono ${inputBox}`}
              />
            </label>
            {c.timesPaused && <p className="text-alert">It waits now, because everything that starts by itself is paused.</p>}
            <p className="text-sm text-slate">
              {forecast
                ? 'It skips a day with 5 mm of rain or more, because rain cleans for free.'
                : 'Get the forecast on the Overview, and it skips days when rain is coming.'}
            </p>
          </>
        )}
        <p className="text-sm text-slate">Washing stops by itself when the water is too salty for the glass, or in an emergency.</p>
      </Section>
    </>
  );
}

function minutesOrDays(iso: string, now: string): string {
  const minutes = Math.floor((Date.parse(now) - Date.parse(iso)) / 60_000);
  if (minutes < 60) return minutes < 1 ? 'Just now' : `${minutesText(minutes)} ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 48) return `${hours} ${hours === 1 ? 'hour' : 'hours'} ago`;
  return `${Math.floor(hours / 24)} days ago`;
}

export function CleaningTab(props: TabProps) {
  if (!props.layout.rows.length) return <Section title="Cleaning pump"><p>This field has no panels, so there is nothing to wash.</p></Section>;
  return (
    <div className="grid items-start gap-4 lg:grid-cols-2">
      <div className="grid min-w-0 gap-4">
        <TroublesOf sort="wash" {...props} />
        <Washing {...props} />
      </div>
      <div className="grid min-w-0 gap-4">
        <TryTrouble only="wash" {...props} />
        <ByItself {...props} />
      </div>
    </div>
  );
}

import { Droplets, Lightbulb, Lock, LockOpen, OctagonX, Radio, SprayCan, Sun } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { dayName } from '../data/alerts';
import {
  dustMean,
  lightsOn,
  minutesText,
  MODES,
  pumpBlock,
  shareOn,
  washBlock,
  type Controls,
  type Mode,
} from '../data/control';
import { daysOf } from '../data/forecast';
import { madeAt } from '../data/powerFlow';
import { WEATHER_SOURCE } from '../data/realWeather';
import { sensorsOf } from '../data/sensors';
import { formatClock, siteClock } from '../geo/sunPosition';
import { openControl, send, useAlerts, useControls, useControlStore, useForecast, type ControlTab } from '../store/useControlStore';
import { usePlatformStore } from '../store/usePlatformStore';
import type { SiteLayout } from '../types/platform';
import { AlertList } from './AlertList';
import { CamerasTab } from './control/CamerasTab';
import { CleaningTab } from './control/CleaningTab';
import { GuardTab } from './control/GuardTab';
import { PinDialog } from './control/PinDialog';
import { RulesTab } from './control/RulesTab';
import { SensorsTab } from './control/SensorsTab';
import { SolarTab } from './control/SolarTab';
import { TroublesTab } from './control/Troubles';
import { WaterTab } from './control/WaterTab';
import { WiringTab } from './control/WiringTab';
import { ForecastButton, SwitchLine, whenAt, whenIn } from './ControlParts';
import { PageFrame, Section, TestMode } from './PageFrame';
import { Choices, inputBox, quietButton } from './Readings';

const TABS = [
  { value: 'overview', label: 'Overview' },
  { value: 'sensors', label: 'Sensors' },
  { value: 'solar', label: 'Solar' },
  { value: 'water', label: 'Watering' },
  { value: 'cleaning', label: 'Cleaning' },
  { value: 'cameras', label: 'Cameras' },
  { value: 'wiring', label: 'Wiring' },
  { value: 'troubles', label: 'Problems' },
  { value: 'guard', label: 'Lights and gate' },
  { value: 'rules', label: 'Own rules' },
  { value: 'history', label: 'History' },
] as const satisfies readonly { value: ControlTab; label: string }[];

export interface TabProps {
  c: Controls;
  layout: SiteLayout;
  now: string;
}

const minutesLeft = (until: string, now: string) => minutesText(Math.max(1, Math.ceil((Date.parse(until) - Date.parse(now)) / 60_000)));
const lastEnd = (c: Controls) => Object.values(c.pump?.zones ?? {}).sort().at(-1) ?? '';

function Modes({ c }: { c: Controls }) {
  return (
    <Section title="Modes" note="One press sets everything at once. You can still change single things afterwards.">
      <div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-3">
        {Object.entries(MODES).map(([id, { label, does }]) => (
          <button
            key={id}
            type="button"
            disabled={!!c.stopped}
            aria-pressed={c.mode === id}
            onClick={() => send({ do: 'mode', mode: id as Mode })}
            className={`rounded-md border px-3 py-2 text-left disabled:opacity-40 ${
              c.mode === id ? 'border-accent bg-mist' : 'border-edge bg-well hover:border-accent'
            }`}
          >
            <span className="block font-medium">{label}</span>
            <span className="block text-sm text-slate">{does}</span>
          </button>
        ))}
      </div>
    </Section>
  );
}

function Switches({ c, layout, now, open }: TabProps & { open: (tab: ControlTab) => void }) {
  const sensors = sensorsOf(layout);
  const sensorsOn = sensors.filter((s) => !c.sensorsOff.includes(s.id)).length;
  const share = shareOn(c, layout);
  const dust = dustMean(c, layout, now);
  const lit = lightsOn(c, now, layout);
  const more = (tab: ControlTab) => (
    <button type="button" onClick={() => open(tab)} className={quietButton}>Details</button>
  );
  const flip = (label: string, on: boolean, disabled: boolean, onChange: (on: boolean) => void) => (
    <input type="checkbox" role="switch" aria-label={label} checked={on} disabled={disabled} onChange={(e) => onChange(e.target.checked)} className="switch" />
  );
  return (
    <Section title="Switches">
      <ul className="divide-y divide-line">
        {layout.rows.length > 0 && (
          <SwitchLine
            icon={<Sun className="size-5" />}
            name="Solar"
            warn={share < 1}
            state={share === 0 ? 'Turned off' : share < 1 ? `On for ${Math.round(share * 100)}% of the panels` : `On, making ${Math.round(madeAt(now, c, layout)).toLocaleString('en')} kW now`}
          >
            {/* Turning everything off asks once more, so that lives on its own page. */}
            {share < 1 && !c.stopped && !c.wash && (
              <button type="button" onClick={() => send({ do: 'solar', on: true })} className={quietButton}>Turn on</button>
            )}
            {more('solar')}
          </SwitchLine>
        )}
        <SwitchLine
          icon={<Droplets className="size-5" />}
          name="Water pump"
          state={c.pump ? `On, stops in ${minutesLeft(lastEnd(c), now)}` : pumpBlock(c, layout) ? 'Off, and it may not run now' : 'Off'}
          warn={!c.pump && !!pumpBlock(c, layout)}
        >
          {flip('Water pump', !!c.pump, !c.pump && !!pumpBlock(c, layout), (on) => send(on ? { do: 'pump', on, minutes: c.pumpMinutes } : { do: 'pump', on }))}
          {more('water')}
        </SwitchLine>
        {layout.rows.length > 0 && (
          <SwitchLine
            icon={<SprayCan className="size-5" />}
            name="Cleaning pump"
            warn={!!c.wash?.held}
            state={c.wash?.held ? 'It waits, something is in the way' : c.wash ? `On, ready in ${minutesLeft(c.wash.until, now)}` : `Off, dust costs ${dust.toFixed(1)}% power`}
          >
            {flip('Cleaning pump', !!c.wash, !c.wash && !!washBlock(c), (on) => send({ do: 'wash', on }))}
            {more('cleaning')}
          </SwitchLine>
        )}
        <SwitchLine icon={<Radio className="size-5" />} name="Sensors" state={`${sensorsOn} of ${sensors.length} on`} warn={sensorsOn < sensors.length}>
          {flip('All sensors', sensorsOn === sensors.length, false, (on) => send({ do: 'sensor', ids: sensors.map((s) => s.id), on }))}
          {more('sensors')}
        </SwitchLine>
        <SwitchLine
          icon={<Lightbulb className="size-5" />}
          name="Field lights"
          state={c.lights === 'dark' ? (lit ? 'On, because it is dark' : 'Off, on when it gets dark') : lit ? 'On' : 'Off'}
        >
          {flip('Field lights', lit, false, (on) => send({ do: 'set', change: { lights: on ? 'on' : 'off' } }))}
          {more('guard')}
        </SwitchLine>
        <SwitchLine icon={c.gateOpen ? <LockOpen className="size-5" /> : <Lock className="size-5" />} name="Gate" state={c.gateOpen ? 'Unlocked' : 'Locked'} warn={c.gateOpen}>
          <button type="button" onClick={() => send({ do: 'gate', open: !c.gateOpen })} className={quietButton}>{c.gateOpen ? 'Lock' : 'Unlock'}</button>
          {more('guard')}
        </SwitchLine>
      </ul>
    </Section>
  );
}

function Weather({ c, layout, now }: TabProps) {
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

function History({ c, now, layout }: TabProps) {
  const { timeZone } = layout.site;
  const [all, setAll] = useState(false);
  const [name, setName] = useState(c.name);
  const shown = all ? c.log : c.log.slice(0, 20);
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
      {c.log.length > 20 && (
        <button type="button" onClick={() => setAll(!all)} className={quietButton}>
          {all ? 'Show fewer' : `Show all ${c.log.length}`}
        </button>
      )}
    </Section>
  );
}

/** Always in reach: one press turns everything off. It never asks, and never needs the PIN. */
function EmergencyBar({ c, now, layout }: TabProps) {
  return (
    <div className={`sticky bottom-0 z-20 border-t px-3 py-2.5 sm:px-6 ${c.stopped ? 'border-alert bg-alert/15 backdrop-blur-sm' : 'border-line bg-paper'}`}>
      <div className="mx-auto flex max-w-[76rem] flex-wrap items-center justify-between gap-x-4 gap-y-2">
        {c.stopped ? (
          <>
            <p className="min-w-0 flex-1 basis-64" role="alert">
              <strong className="font-semibold">Emergency stop is on.</strong>{' '}
              <span>Everything is off since {whenIn(c.stopped, now, layout.site.timeZone)}. </span>
              <span>Make sure nobody is near the machines before you release it.</span>
            </p>
            <button type="button" onClick={() => send({ do: 'clear' })} className={`${quietButton} py-2`}>Release the stop</button>
          </>
        ) : (
          <>
            <p className="min-w-0 flex-1 basis-40 text-sm text-slate">The emergency stop turns off the solar and all pumps, and lays the panels flat.</p>
            <button
              type="button"
              onClick={() => send({ do: 'stop' })}
              className="flex items-center gap-2 rounded-full bg-alert px-5 py-2.5 font-semibold text-on-accent ring-2 ring-alert/40 ring-offset-2 ring-offset-paper hover:brightness-110"
            >
              <OctagonX className="size-5" aria-hidden="true" />
              Emergency stop
            </button>
          </>
        )}
      </div>
    </div>
  );
}

/** Everything a person needs to look after the land from far away. */
export function Control({ onClose }: { onClose: () => void }) {
  const layout = usePlatformStore((s) => s.layout);
  const c = useControls();
  const now = useControlStore((s) => s.now);
  const notSaved = useControlStore((s) => s.notSaved);
  const alerts = useAlerts();
  const tab = useControlStore((s) => s.tab);
  const { site } = layout;
  // On a phone the open part may lie outside the screen.
  const tabs = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const [bar, open] = [tabs.current, tabs.current?.querySelector<HTMLElement>('[aria-pressed="true"]')];
    if (bar && open) bar.scrollLeft = open.offsetLeft - (bar.clientWidth - open.offsetWidth) / 2;
  }, [tab]);
  const props: TabProps = { c, layout, now };
  return (
    <PageFrame page="control" title={`${site.name} control panel`} onClose={onClose}>
      <main className="mx-auto min-h-[calc(100dvh-8.5rem)] max-w-[76rem] space-y-4 px-3 pt-5 pb-10 sm:px-6">
        <header className="space-y-2">
          <h1 id="page-title" className="text-2xl leading-tight font-semibold">Control panel</h1>
          <p className="text-slate">
            {site.name}. It is {formatClock(siteClock(now, site.timeZone).minutes)} there now.
          </p>
          <TestMode>No machine or sensor is connected, so nothing on real land moves. The safety stops work the way the real ones should.</TestMode>
          {notSaved && <p className="text-alert">This browser did not save your last change.</p>}
        </header>
        <div ref={tabs} className="-mx-3 overflow-x-auto px-3 sm:mx-0 sm:px-0">
          <Choices label="Part of the control panel" value={tab} options={TABS} onChange={openControl} className="w-max" />
        </div>
        {tab === 'overview' && (
          <div className="grid items-start gap-4 lg:grid-cols-2">
            <div className="grid min-w-0 gap-4">
              <Switches {...props} open={openControl} />
              <Weather {...props} />
            </div>
            <div className="grid min-w-0 gap-4">
              <Section title={alerts.length ? `Needs attention: ${alerts.length}` : 'Needs attention'}>
                <AlertList alerts={alerts} />
              </Section>
              <Modes c={c} />
            </div>
          </div>
        )}
        {tab === 'sensors' && <SensorsTab {...props} />}
        {tab === 'solar' && <SolarTab {...props} />}
        {tab === 'water' && <WaterTab {...props} />}
        {tab === 'cleaning' && <CleaningTab {...props} />}
        {tab === 'cameras' && <CamerasTab key={site.id} {...props} />}
        {tab === 'wiring' && <WiringTab key={site.id} {...props} />}
        {tab === 'troubles' && <TroublesTab {...props} />}
        {tab === 'guard' && <GuardTab {...props} />}
        {tab === 'rules' && <RulesTab {...props} />}
        {tab === 'history' && <History {...props} />}
      </main>
      <EmergencyBar {...props} />
      <PinDialog />
    </PageFrame>
  );
}

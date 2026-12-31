import { useMemo } from 'react';
import { create } from 'zustand';
import { alertsOf, type Alert } from '../data/alerts';
import { type Controls, holdOf, newControls, offAfter, runningOf, turns } from '../data/control';
import { apply, caughtUp, nextFound, ruled, type Command } from '../data/controlDo';
import { readControls, writeControls } from '../data/controlKeep';
import { forgetDiary } from '../data/diary';
import {
  fetchForecast,
  forecastKey,
  readForecasts,
  STALE,
  strongWind,
  writeForecasts,
  type Forecast,
} from '../data/forecast';
import { powerUse } from '../data/ownPower';
import { hasPin, needsOwner, PIN_MINUTES, pinFits, removePin, savePin } from '../data/pin';
import { chargeAt, roomOf, type PowerSetup } from '../data/powerFlow';
import { pumpSetup } from '../data/water';
import type { SiteLayout } from '../types/platform';
import { forgetKept, keepFor, keptOf } from './useKept';
import { usePlatformStore } from './usePlatformStore';

export type ControlTab = 'overview' | 'sensors' | 'solar' | 'water' | 'cleaning' | 'cameras' | 'wiring' | 'troubles' | 'guard' | 'rules' | 'history';

interface ControlState {
  /** The part of the control panel that is open. */
  tab: ControlTab;
  controls: Record<string, Controls>;
  forecasts: Record<string, Forecast>;
  weather: 'idle' | 'loading' | 'failed';
  /** The real time, as ISO-8601. The control panel has nothing to do with the clock of the 3D view. */
  now: string;
  notSaved: boolean;
  /** True when the big switches ask for a PIN. */
  pinned: boolean;
  /** Until when the owner's switches are open, in ms. */
  openUntil: number;
  /** A command that waits for the PIN. */
  waiting: Command | null;
}

export const useControlStore = create<ControlState>(() => ({
  controls: readControls(),
  forecasts: readForecasts(),
  weather: 'idle',
  now: new Date().toISOString(),
  notSaved: false,
  pinned: hasPin(),
  openUntil: 0,
  waiting: null,
  tab: 'overview',
}));

const { getState, setState } = useControlStore;
const field = () => usePlatformStore.getState().layout;
const forecastOf = (layout: SiteLayout): Forecast | null => getState().forecasts[forecastKey(layout.site.origin)] ?? null;
/** Controls of fields that nobody has touched yet; they are not saved. */
const untouched = new Map<string, Controls>();

function controlsOf(controls: Record<string, Controls>, layout: SiteLayout): Controls {
  const { id } = layout.site;
  if (controls[id]) return controls[id];
  if (!untouched.has(id)) untouched.set(id, newControls(layout, new Date().toISOString()));
  return untouched.get(id)!;
}

/** Tells the 3D view and the readings what runs now. */
function showRunning(): void {
  const layout = field();
  usePlatformStore.getState().setRunning(runningOf(controlsOf(getState().controls, layout), layout, getState().now));
}

function keep(id: string, next: Controls): void {
  const controls = { ...getState().controls, [id]: next };
  setState({ controls, notSaved: !writeControls(controls) });
  showRunning();
}

/** Opens the control panel at one of its parts. */
export function openControl(tab: ControlTab): void {
  setState({ tab });
  usePlatformStore.getState().openTool('control');
}

/** The controls of the field on screen. */
export const controlsNow = (): Controls => controlsOf(getState().controls, field());

export const setupOf = (id: string): PowerSetup => ({ use: keptOf('power', id, powerUse), pump: keptOf('water', id, pumpSetup) });

/** Writes down how full the battery is, before something changes that fills or empties it. */
function charged(c: Controls, now: string, layout: SiteLayout): Controls {
  const setup = setupOf(layout.site.id);
  return roomOf(setup) ? { ...c, charge: { at: now, kwh: chargeAt(now, c, layout, setup) } } : c;
}

/** Inverters need a grid or a battery to follow. Without both they stop, and start again by themselves. */
function followed(c: Controls, layout: SiteLayout): Controls {
  const still = c.gridOff && (c.batteryOff || !roomOf(setupOf(layout.site.id)));
  return still === c.still ? c : { ...c, still };
}

function run(command: Command): void {
  const layout = field();
  const now = new Date().toISOString();
  setState({ now });
  const before = charged(controlsOf(getState().controls, layout), now, layout);
  keep(layout.site.id, followed(apply(before, command, now, layout, forecastOf(layout)), layout));
}

const locked = () => getState().pinned && Date.now() > getState().openUntil;

/** Sends a command to the open field. The big switches wait for the PIN when there is one. */
export function send(command: Command): void {
  if (needsOwner(command)) {
    if (locked()) {
      setState({ waiting: command });
      return;
    }
    // The switches stay open while the owner is busy with them.
    if (getState().pinned) setState({ openUntil: Date.now() + PIN_MINUTES * 60_000 });
  }
  run(command);
}

/** Opens the owner's switches, and does what was waiting for it. */
export async function unlock(pin: string): Promise<boolean> {
  if (!(await pinFits(pin))) return false;
  const { waiting } = getState();
  setState({ openUntil: Date.now() + PIN_MINUTES * 60_000, waiting: null });
  if (waiting) run(waiting);
  return true;
}

export const lock = (): void => setState({ openUntil: 0, waiting: null });
export const dropWaiting = (): void => setState({ waiting: null });

export async function setPin(pin: string | null): Promise<boolean> {
  if (locked()) return false;
  if (pin === null) removePin();
  else if (!(await savePin(pin))) return false;
  setState({ pinned: hasPin(), openUntil: pin === null ? 0 : Date.now() + PIN_MINUTES * 60_000 });
  return true;
}

/** Puts a battery in the field, or takes it away with 0. A new one starts half full. */
export function setBattery(kwh: number): void {
  const layout = field();
  const { id } = layout.site;
  const now = new Date().toISOString();
  const before = charged(controlsOf(getState().controls, layout), now, layout);
  const had = roomOf(setupOf(id));
  keepFor('power', id, powerUse, (use) => ({ ...use, battery: kwh }));
  const room = roomOf(setupOf(id));
  const kept = had && before.charge ? Math.min(room, before.charge.kwh) : room / 2;
  setState({ now });
  keep(id, followed({ ...before, batteryOff: false, charge: room ? { at: now, kwh: kept } : null }, layout));
}

/** Starts to keep count of the battery, once someone looks at it. */
export function watchBattery(): void {
  const layout = field();
  const c = controlsOf(getState().controls, layout);
  if (!c.charge) keep(layout.site.id, charged(c, new Date().toISOString(), layout));
}

/** Asks for the forecast of the open field. */
export async function loadForecast(): Promise<void> {
  const { site } = field();
  if (getState().weather === 'loading') return;
  setState({ weather: 'loading' });
  try {
    const forecast = await fetchForecast(site.origin, site.timeZone);
    const forecasts = { ...getState().forecasts, [forecastKey(site.origin)]: forecast };
    writeForecasts(forecasts);
    setState({ forecasts, weather: 'idle' });
    tick();
  } catch (error) {
    console.warn('The forecast could not be loaded', error);
    setState({ weather: 'failed' });
  }
}

/** Moves the clock on, and does what the box on the land would do by itself. */
function tick(): void {
  const now = new Date().toISOString();
  const layout = field();
  const { id, timeZone } = layout.site;
  setState({ now });
  const forecast = forecastOf(layout);
  const saved = getState().controls[id];
  if (saved) {
    const next = followed(ruled(caughtUp(saved, now, layout, forecast), now, layout, forecast), layout);
    if (next !== saved) keep(id, next);
  }
  showRunning();
  if (!forecast) return;
  const c = getState().controls[id];
  if (c?.autoFlat && layout.rows.some((r) => turns(r) && holdOf(c, r.id) !== 0)) {
    const wind = strongWind(forecast, now, timeZone, c.windLimit, 3);
    if (wind) run({ do: 'hold', hold: 0, why: `gusts of ${Math.round(wind.gust)} km/h are close` });
  }
  if (Date.parse(now) - Date.parse(forecast.fetched) > STALE && getState().weather === 'idle') void loadForecast();
}

/** Things that take less than ten seconds to matter: what is due then is done on time. */
function nextDue(): number {
  const c = getState().controls[field().site.id];
  const ends = [c?.siren, c && nextFound(c, field())?.at, c?.wash?.held ? null : c?.wash?.until, ...Object.values(c?.pump?.zones ?? {})].filter((t) => typeof t === 'string').map((t) => Date.parse(t));
  return Math.max(250, Math.min(10_000, ...ends.map((t) => t - Date.now() + 50)));
}

/** Runs for as long as the app is open. Returns a function that stops it. */
export function runControls(): () => void {
  tick();
  let timer = 0;
  const again = () => {
    timer = window.setTimeout(() => {
      tick();
      again();
    }, nextDue());
  };
  again();
  const unsaid = useControlStore.subscribe((s, before) => {
    if (s.controls === before.controls) return;
    clearTimeout(timer);
    again();
  });
  const stop = usePlatformStore.subscribe((s, before) => {
    if (s.revision === before.revision) {
      if (s.layout.rows !== before.layout.rows) {
        const saved = getState().controls[s.layout.site.id];
        const next = saved && offAfter(saved, before.layout, s.layout);
        if (next && next !== saved) keep(s.layout.site.id, next);
      }
      if (s.layout !== before.layout) showRunning();
      return;
    }
    setState({ weather: 'idle' });
    tick();
    // The control panel of a removed field goes with it.
    const gone = before.fields.filter((f) => !s.fields.some((x) => x.id === f.id)).map((f) => f.id);
    forget(gone);
    forgetKept(gone);
    for (const id of gone) forgetDiary(id).catch((e) => console.warn('The diary could not be removed', e));
  });
  return () => {
    clearTimeout(timer);
    unsaid();
    stop();
  };
}

function forget(ids: string[]): void {
  const { controls } = getState();
  if (!ids.some((id) => controls[id])) return;
  const rest = Object.fromEntries(Object.entries(controls).filter(([id]) => !ids.includes(id)));
  setState({ controls: rest, notSaved: !writeControls(rest) });
}

export function useControls(): Controls {
  const layout = usePlatformStore((s) => s.layout);
  const controls = useControlStore((s) => s.controls);
  return controlsOf(controls, layout);
}

export function useForecast(): Forecast | null {
  const origin = usePlatformStore((s) => s.layout.site.origin);
  return useControlStore((s) => s.forecasts[forecastKey(origin)]) ?? null;
}

export function useAlerts(): Alert[] {
  const layout = usePlatformStore((s) => s.layout);
  const controls = useControls();
  const forecast = useForecast();
  // Once a minute is soon enough for a list.
  const minute = useControlStore((s) => s.now.slice(0, 16));
  return useMemo(() => alertsOf(layout, controls, forecast, new Date().toISOString()), [layout, controls, forecast, minute]);
}

/** True while the big switches ask for the PIN. */
export const useLocked = (): boolean => useControlStore((s) => s.pinned && Date.parse(s.now) > s.openUntil);

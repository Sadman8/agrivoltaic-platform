import { useMemo } from 'react';
import { create } from 'zustand';
import { alertsOf, type Alert } from '../data/alerts';
import { apply, caughtUp, newControls, readControls, writeControls, type Command, type Controls } from '../data/control';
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
import type { SiteLayout } from '../types/platform';
import { usePlatformStore } from './usePlatformStore';

interface ControlState {
  controls: Record<string, Controls>;
  forecasts: Record<string, Forecast>;
  weather: 'idle' | 'loading' | 'failed';
  /** The real time, as ISO-8601. The control panel has nothing to do with the clock of the 3D view. */
  now: string;
  notSaved: boolean;
}

export const useControlStore = create<ControlState>(() => ({
  controls: readControls(),
  forecasts: readForecasts(),
  weather: 'idle',
  now: new Date().toISOString(),
  notSaved: false,
}));

const { getState, setState } = useControlStore;
const field = () => usePlatformStore.getState().layout;
/** Controls of fields that nobody has touched yet; they are not saved. */
const untouched = new Map<string, Controls>();

function controlsOf(controls: Record<string, Controls>, layout: SiteLayout): Controls {
  const { id } = layout.site;
  if (controls[id]) return controls[id];
  if (!untouched.has(id)) untouched.set(id, newControls(layout, new Date().toISOString()));
  return untouched.get(id)!;
}

function keep(id: string, next: Controls): void {
  const controls = { ...getState().controls, [id]: next };
  setState({ controls, notSaved: !writeControls(controls) });
  if (field().site.id === id) usePlatformStore.getState().setHold(next.hold);
}

/** Sends a command to the open field. */
export function send(command: Command): void {
  const layout = field();
  const now = new Date().toISOString();
  setState({ now });
  keep(layout.site.id, apply(controlsOf(getState().controls, layout), command, now, layout));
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
  const { id, origin, timeZone } = layout.site;
  setState({ now });
  const saved = getState().controls[id];
  if (saved) {
    const next = caughtUp(saved, now, layout);
    if (next !== saved) keep(id, next);
  }
  const forecast = getState().forecasts[forecastKey(origin)];
  if (!forecast) return;
  const c = getState().controls[id];
  if (c?.autoFlat && c.hold !== 0) {
    const wind = strongWind(forecast, now, timeZone, c.windLimit, 3);
    if (wind) send({ do: 'hold', hold: 0, why: `gusts of ${Math.round(wind.gust)} km/h are close` });
  }
  if (Date.parse(now) - Date.parse(forecast.fetched) > STALE && getState().weather === 'idle') void loadForecast();
}

/** Runs for as long as the app is open. Returns a function that stops it. */
export function runControls(): () => void {
  tick();
  const timer = setInterval(tick, 10_000);
  const stop = usePlatformStore.subscribe((s, before) => {
    if (s.revision === before.revision) return;
    setState({ weather: 'idle' });
    tick();
    // The control panel of a removed field goes with it.
    const gone = before.fields.filter((f) => !s.fields.some((x) => x.id === f.id)).map((f) => f.id);
    forget(gone);
    for (const id of gone) forgetDiary(id).catch((e) => console.warn('The diary could not be removed', e));
  });
  return () => {
    clearInterval(timer);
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

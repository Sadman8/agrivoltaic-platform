import { useState, type ReactNode } from 'react';
import { WEATHER_SOURCE } from '../data/realWeather';
import { formatClock, siteClock } from '../geo/sunPosition';
import { loadForecast, useControlStore } from '../store/useControlStore';
import { inputBox, mainButton, quietButton } from './Readings';

/** Small pieces that the control panel shares with the other pages. */

/** "Today 14:05" or "28 Dec 14:05", on the clock of the field. */
/** The same inside a sentence. */
export const whenIn = (...of: Parameters<typeof whenAt>): string => whenAt(...of).replace(/^Today/, 'today');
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

export function Switch(props: { label: string; note?: string; on: boolean; disabled?: boolean; onChange: (on: boolean) => void }) {
  return (
    <label className={`flex items-start justify-between gap-3 ${props.disabled ? 'opacity-50' : 'cursor-pointer'}`}>
      <span>
        {props.label}
        {props.note && <span className="block text-sm text-slate">{props.note}</span>}
      </span>
      <input type="checkbox" role="switch" checked={props.on} disabled={props.disabled} onChange={(e) => props.onChange(e.target.checked)} className="switch mt-0.5" />
    </label>
  );
}

/** A button for something big: it asks once more before it does it. */
export function SureButton(props: { label: string; question: string; yes: string; disabled?: boolean; onYes: () => void }) {
  const [asking, setAsking] = useState(false);
  if (!asking) {
    return <button type="button" disabled={props.disabled} onClick={() => setAsking(true)} className={quietButton}>{props.label}</button>;
  }
  return (
    <div className="flex flex-wrap items-center gap-2" role="group" aria-label={props.question}>
      <span className="font-medium">{props.question}</span>
      <button
        type="button"
        autoFocus
        onClick={() => {
          setAsking(false);
          props.onYes();
        }}
        className="rounded-md bg-alert px-3 py-1.5 text-sm font-medium text-on-accent hover:brightness-110"
      >
        {props.yes}
      </button>
      <button type="button" onClick={() => setAsking(false)} className={quietButton}>No</button>
    </div>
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

/** One thing that can be switched, with its state in words. */
export function SwitchLine(props: { icon: ReactNode; name: string; state: string; warn?: boolean; children: ReactNode }) {
  return (
    <li className="flex flex-wrap items-center gap-x-3 gap-y-2 py-2.5 first:pt-0 last:pb-0">
      <span className={props.warn ? 'text-alert' : 'text-slate'} aria-hidden="true">{props.icon}</span>
      <span className="min-w-0 flex-1 basis-36">
        <span className="block font-medium">{props.name}</span>
        <span className={`block text-sm ${props.warn ? 'text-alert' : 'text-slate'}`}>{props.state}</span>
      </span>
      {props.children}
    </li>
  );
}

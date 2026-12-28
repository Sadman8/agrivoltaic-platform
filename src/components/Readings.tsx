import type { ReactNode } from 'react';
import { STATUS_COLORS } from '../maps/layerSync';
import type { Status } from '../types/platform';

export function StatusLine({ status, children }: { status: Status; children: ReactNode }) {
  return (
    <p className="flex items-start gap-2">
      <span
        className="mt-1.5 size-2.5 shrink-0 rounded-full"
        style={{ background: STATUS_COLORS[status] }}
      />
      {children}
    </p>
  );
}

export function Readings({ rows }: { rows: [string, string][] }) {
  return (
    <dl className="divide-y divide-line">
      {rows.map(([label, value]) => (
        <div key={label} className="flex justify-between gap-4 py-1.5">
          <dt className="text-slate">{label}</dt>
          <dd className="text-right font-medium tabular-nums">{value}</dd>
        </div>
      ))}
    </dl>
  );
}

/** A slider with its value written beside the name. */
export function Slider(props: {
  label: string;
  text: string;
  value: number;
  min: number;
  max: number;
  step: number;
  onChange: (value: number) => void;
}) {
  const { label, text, value, min, max, step, onChange } = props;
  return (
    <label className="block">
      <span className="flex justify-between gap-3">
        <span className="text-slate">{label}</span>
        <span className="font-medium tabular-nums">{text}</span>
      </span>
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        aria-valuetext={text}
        onChange={(e) => onChange(Number(e.target.value))}
        className="mt-1 block h-6 w-full accent-cell"
      />
    </label>
  );
}

export const quietButton =
  'rounded border border-line bg-white px-3 py-1.5 text-sm font-medium hover:bg-mist disabled:opacity-40 disabled:hover:bg-white';
export const mainButton =
  'rounded bg-ink px-3 py-2 font-medium text-white hover:bg-cell disabled:opacity-40 disabled:hover:bg-ink';

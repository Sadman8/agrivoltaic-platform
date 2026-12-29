import type { CSSProperties, ReactNode } from 'react';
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
          <dd className="text-right font-mono text-sm">{value}</dd>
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
        <span className="text-right font-mono text-sm">{text}</span>
      </span>
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        aria-valuetext={text}
        onChange={(e) => onChange(Number(e.target.value))}
        style={{ '--fill': `${((value - min) / (max - min || 1)) * 100}%` } as CSSProperties}
        className="slider mt-0.5 block w-full"
      />
    </label>
  );
}

/** Two or more choices side by side, one of them on. */
export function Choices<T extends string>(props: {
  label: string;
  value: T;
  options: readonly { value: T; label: string; icon?: ReactNode }[];
  onChange: (value: T) => void;
  className?: string;
}) {
  return (
    <div
      role="group"
      aria-label={props.label}
      className={`flex rounded-md border border-edge bg-well p-0.5 text-sm ${props.className ?? ''}`}
    >
      {props.options.map(({ value, label, icon }) => (
        <button
          key={value}
          type="button"
          aria-pressed={props.value === value}
          onClick={() => props.onChange(value)}
          className={`flex flex-1 items-center justify-center gap-1.5 rounded px-2.5 py-1 whitespace-nowrap ${
            props.value === value
              ? 'bg-mist font-medium text-ink ring-1 ring-edge ring-inset'
              : 'text-slate hover:text-ink'
          }`}
        >
          {icon}
          {label}
        </button>
      ))}
    </div>
  );
}

export const inputBox = 'rounded-md border border-edge bg-well';
export const quietButton =
  'rounded-md border border-edge bg-raise px-3 py-1.5 text-sm font-medium hover:border-accent disabled:opacity-40 disabled:hover:border-edge';
export const mainButton =
  'rounded-md bg-accent px-3 py-2 font-medium text-on-accent hover:brightness-110 disabled:opacity-40 disabled:hover:brightness-100';

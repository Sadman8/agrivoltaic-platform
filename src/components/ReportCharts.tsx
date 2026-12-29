import type { CropResult, Money } from '../data/results';
import { formatMoney } from '../data/results';
import { MONTHS, YEARS, type Lever } from '../data/reportData';
import { formatDayShort } from '../data/growthModel';

/** Power in each month, in MWh. */
export function MonthChart({ months }: { months: number[] }) {
  const most = Math.max(...months, 1);
  const tall = 110;
  return (
    <svg viewBox="0 0 600 150" className="w-full max-w-[42rem] min-w-[30rem]" role="img" aria-label="Power in each month, in MWh">
      <line x1="0" x2="600" y1="130" y2="130" stroke="var(--color-edge)" />
      {months.map((kwh, i) => {
        const h = Math.max(1, (kwh / most) * tall);
        const x = i * 50 + 12;
        const y = 130 - h;
        const r = Math.min(4, h);
        return (
          <g key={MONTHS[i]}>
            <title>{`${MONTHS[i]}: ${(kwh / 1000).toFixed(1)} MWh`}</title>
            <path d={`M${x} 130V${y + r}q0 ${-r} ${r} ${-r}h${26 - r * 2}q${r} 0 ${r} ${r}V130z`} fill="var(--color-chart)" />
            <text x={x + 13} y={y - 5} textAnchor="middle" fontSize="13" fill="var(--color-ink)">
              {kwh >= 10_000 ? Math.round(kwh / 1000) : (kwh / 1000).toFixed(1)}
            </text>
            <text x={x + 13} y="146" textAnchor="middle" fontSize="13" fill="var(--color-slate)">{MONTHS[i]}</text>
          </g>
        );
      })}
    </svg>
  );
}

/** Average power by hour and month. Every cell has its number, so the colour is only a help. */
export function HourTable({ table }: { table: number[][] }) {
  const most = Math.max(...table.flat(), 0.1);
  const small = most < 10;
  const hours = table.flatMap((row, hour) => (row.some((v) => v >= most * 0.005) ? [{ hour, row }] : []));
  return (
    <table className="w-full table-fixed border-separate border-spacing-px text-center text-[10px] tabular-nums sm:text-xs">
      <caption className="sr-only">Average power in kW for each hour of the day and each month</caption>
      <thead>
        <tr className="text-slate">
          <th scope="col" className="w-9 font-normal sm:w-12">Hour</th>
          {MONTHS.map((m) => <th key={m} scope="col" className="font-normal">{m}</th>)}
        </tr>
      </thead>
      <tbody>
        {hours.map(({ hour, row }) => (
          <tr key={hour}>
            <th scope="row" className="font-normal text-slate">{hour}:00</th>
            {row.map((v, i) => (
              <td key={MONTHS[i]} className="relative py-0.5" title={`${MONTHS[i]}, ${hour}:00 to ${hour + 1}:00: ${v.toFixed(1)} kW`}>
                <span className="absolute inset-0 rounded-[2px] bg-chart" style={{ opacity: 0.05 + 0.6 * (v / most) }} />
                <span className="relative">{v < most * 0.0005 ? '\u00a0' : small ? v.toFixed(1) : Math.round(v)}</span>
              </td>
            ))}
          </tr>
        ))}
      </tbody>
    </table>
  );
}

const DAY_ONE = Date.UTC(2026, 0, 1) / 86_400_000;

/** When each crop is in the ground, and when it is ripe. */
export function CropCalendar({ crops }: { crops: CropResult[] }) {
  const line = 34;
  const [left, width] = [140, 456];
  const H = crops.length * line + 24;
  const x = (day: number) => left + (day / 365) * width;
  /** A piece of the year; one that runs past December goes on in January. */
  const pieces = (from: number, to: number): [number, number][] => {
    const start = (((from - DAY_ONE) % 365) + 365) % 365;
    const end = start + Math.min(365, to - from);
    return end > 365 ? [[start, 365], [0, end - 365]] : [[start, end]];
  };
  return (
    <svg viewBox={`0 0 600 ${H}`} className="w-full max-w-[42rem] min-w-[30rem]" role="img" aria-label="When each crop grows and is ripe">
      {MONTHS.map((m, i) => (
        <g key={m}>
          <line x1={x(i * 30.42)} x2={x(i * 30.42)} y1="0" y2={H - 20} stroke="var(--color-edge)" strokeWidth="0.6" />
          <text x={x((i + 0.5) * 30.42)} y={H - 5} textAnchor="middle" fontSize="12" fill="var(--color-slate)">{m}</text>
        </g>
      ))}
      {crops.map(({ zone, season }, i) => {
        const y = i * line + 6;
        const ripe = season.ready;
        return (
          <g key={zone.id}>
            <title>
              {`${zone.name}: planted ${formatDayShort(season.planted)}, ${ripe === null ? 'does not ripen' : `ripe from ${formatDayShort(ripe)}`}`}
            </title>
            <text x="0" y={y + 14} fontSize="12.5" fill="var(--color-ink)">{zone.name.length > 21 ? `${zone.name.slice(0, 20)}…` : zone.name}</text>
            {pieces(season.planted, ripe ?? season.end).map(([a, b]) => (
              <rect key={a} x={x(a)} width={Math.max(1, x(b) - x(a))} y={y} height="18" rx="3" fill="var(--color-chart)" />
            ))}
            {ripe !== null && pieces(ripe, season.end).map(([a, b]) => (
              <rect key={a} x={x(a) + 1} width={Math.max(2, x(b) - x(a) - 1)} y={y} height="18" rx="3" fill="var(--color-chart-pick)" />
            ))}
          </g>
        );
      })}
    </svg>
  );
}

/** Money added up over the years, with the panels and with crops only. */
export function CashChart({ money, currency }: { money: Money; currency: string }) {
  const [W, H] = [600, 230];
  const pad = { left: 8, right: 8, top: 24, bottom: 24 };
  const withPanels = Array.from({ length: YEARS + 1 }, (_, n) => money.yearly * n - money.build);
  const cropsOnly = withPanels.map((_, n) => money.yearlyWithout * n);
  const all = [...withPanels, ...cropsOnly, 0];
  const [low, high] = [Math.min(...all), Math.max(...all)];
  const x = (n: number) => pad.left + (n / YEARS) * (W - pad.left - pad.right);
  const y = (v: number) => pad.top + ((high - v) / (high - low || 1)) * (H - pad.top - pad.bottom);
  const path = (list: number[]) => list.map((v, n) => `${n ? 'L' : 'M'}${x(n).toFixed(1)} ${y(v).toFixed(1)}`).join('');
  const { years } = money;
  return (
    <figure>
      <figcaption className="flex flex-wrap gap-x-5 gap-y-1 text-sm">
        <span className="flex items-center gap-2"><span className="h-0.5 w-5 bg-chart" />With panels</span>
        <span className="flex items-center gap-2"><span className="h-0.5 w-5 bg-chart-other" />Crops only</span>
      </figcaption>
      <svg viewBox={`0 0 ${W} ${H}`} className="mt-1 w-full max-w-[42rem] min-w-[30rem]" role="img" aria-label={`Money over ${YEARS} years, with panels and with crops only`}>
        <line x1={pad.left} x2={W - pad.right} y1={y(0)} y2={y(0)} stroke="var(--color-edge)" />
        <text x={pad.left} y={y(0) - 4} fontSize="12" fill="var(--color-slate)">0</text>
        {[5, 10, 15, 20, 25].map((n) => (
          <text key={n} x={x(n)} y={H - 6} textAnchor={n === YEARS ? 'end' : 'middle'} fontSize="12" fill="var(--color-slate)">{n === 5 ? 'Year 5' : n}</text>
        ))}
        <path d={path(cropsOnly)} fill="none" stroke="var(--color-chart-other)" strokeWidth="2" />
        <path d={path(withPanels)} fill="none" stroke="var(--color-chart)" strokeWidth="2" />
        {years !== null && years < YEARS && (
          <g>
            <circle cx={x(years)} cy={y(money.yearlyWithout * years)} r="5" fill="var(--color-chart)" stroke="var(--color-raise)" strokeWidth="2" />
            <text x={x(years) + (years > 15 ? -10 : 10)} y={y(money.yearlyWithout * years) + 18} textAnchor={years > 15 ? 'end' : 'start'} fontSize="13" fill="var(--color-ink)">
              Ahead after {years.toFixed(1)} years
            </text>
          </g>
        )}
        <text x={W - pad.right} y={y(withPanels[YEARS]) + (withPanels[YEARS] >= cropsOnly[YEARS] ? -8 : 18)} textAnchor="end" fontSize="13" fill="var(--color-ink)">
          {formatMoney(withPanels[YEARS], currency)}
        </text>
      </svg>
    </figure>
  );
}

/** What changes the result most when it turns out 20% lower or higher. */
export function LeverTable({ levers, gain, currency }: { levers: Lever[]; gain: number; currency: string }) {
  const reach = Math.max(...levers.flatMap((l) => [Math.abs(l.less - gain), Math.abs(l.more - gain)]), 1);
  const bar = (value: number) => {
    const share = (Math.abs(value - gain) / reach) * 50;
    return { left: value < gain ? `${50 - share}%` : '50%', width: `${share}%` };
  };
  return (
    <table className="w-full">
      <thead className="text-sm text-slate">
        <tr>
          <th scope="col" className="py-1 text-left font-normal">If this changes</th>
          <th scope="col" className="hidden w-[36%] py-1 font-normal sm:table-cell">Effect</th>
          <th scope="col" className="py-1 pl-3 text-right font-normal"><span className="mr-1.5 hidden size-2.5 rounded-sm bg-chart-other sm:inline-block" />20% lower</th>
          <th scope="col" className="py-1 pl-3 text-right font-normal"><span className="mr-1.5 hidden size-2.5 rounded-sm bg-chart sm:inline-block" />20% higher</th>
        </tr>
      </thead>
      <tbody>
        {levers.map((l) => (
          <tr key={l.name} className="border-t border-line">
            <th scope="row" className="py-2 text-left font-normal">{l.name}</th>
            <td className="hidden sm:table-cell" aria-hidden="true">
              <div className="relative h-4">
                <span className="absolute inset-y-0 rounded-sm bg-chart-other" style={bar(l.less)} />
                <span className="absolute inset-y-0 rounded-sm bg-chart" style={bar(l.more)} />
                <span className="absolute inset-y-[-3px] left-1/2 w-px bg-ink" />
              </div>
            </td>
            <td className="pl-3 text-right font-mono text-sm">{formatMoney(l.less, currency)}</td>
            <td className="pl-3 text-right font-mono text-sm">{formatMoney(l.more, currency)}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

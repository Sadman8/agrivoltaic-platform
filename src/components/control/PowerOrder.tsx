import { ArrowDown, ArrowUp } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { GOAL_NAMES, type Controls, type Goal } from '../../data/control';
import { batterySize, powerPlan, USE_LIMITS } from '../../data/ownPower';
import { chargeDay, roomOf, type ChargeStep, type PowerSetup } from '../../data/powerFlow';
import type { SiteLayout } from '../../types/platform';
import { send, setBattery, watchBattery } from '../../store/useControlStore';
import { NumberBox } from '../ControlParts';
import { quietButton, Slider } from '../Readings';

const TELLS: Record<Goal, string> = {
  farm: 'homes, cold store and machines',
  pump: 'while it waters',
  battery: 'filled for the night',
  grid: 'takes all that is left',
};

/** Who gets the solar power first. The grid takes everything, so nothing after it gets sun. */
export function PowerOrder({ c }: { c: Controls }) {
  const { order } = c;
  const move = (i: number, by: -1 | 1) => {
    const next = [...order];
    [next[i], next[i + by]] = [next[i + by], next[i]];
    send({ do: 'set', change: { order: next } });
  };
  const after = order.slice(order.indexOf('grid') + 1);
  return (
    <div>
      <p className="font-medium">Who gets the solar power first</p>
      <ol className="mt-1.5 divide-y divide-line rounded-md border border-edge">
        {order.map((goal, i) => (
          <li key={goal} className="flex items-center gap-3 py-1.5 pr-1.5 pl-3">
            <span className="grid size-6 shrink-0 place-items-center rounded-full bg-mist font-mono text-sm">{i + 1}</span>
            <span className="min-w-0 flex-1">
              {GOAL_NAMES[goal]}
              <span className="block text-sm text-slate">{TELLS[goal]}</span>
            </span>
            <button type="button" disabled={i === 0} aria-label={`Move ${GOAL_NAMES[goal].toLowerCase()} up`} onClick={() => move(i, -1)} className="grid size-9 place-items-center rounded hover:bg-mist disabled:opacity-30">
              <ArrowUp className="size-4" aria-hidden="true" />
            </button>
            <button type="button" disabled={i === order.length - 1} aria-label={`Move ${GOAL_NAMES[goal].toLowerCase()} down`} onClick={() => move(i, 1)} className="grid size-9 place-items-center rounded hover:bg-mist disabled:opacity-30">
              <ArrowDown className="size-4" aria-hidden="true" />
            </button>
          </li>
        ))}
      </ol>
      {after.length > 0 && !c.gridOff && (
        <p className="mt-1.5 text-sm text-slate">Everything below the grid gets no solar power, because the grid takes all of it. The farm and the pump then buy what they need.</p>
      )}
    </div>
  );
}

const time = (hour: number) => `${String(Math.floor(hour)).padStart(2, '0')}:${hour % 1 ? '30' : '00'}`;

/** How full the battery is through the day. */
function ChargeChart({ day, room, reserve }: { day: ChargeStep[]; room: number; reserve: number }) {
  const [at, setAt] = useState<number | null>(null);
  const [W, H, L, T, B] = [320, 128, 34, 8, 20];
  const x = (hour: number) => L + (hour / 24) * (W - L - 6);
  const y = (kwh: number) => H - B - (kwh / room) * (H - T - B);
  const line = day.map((s) => `${x(s.hour).toFixed(1)} ${y(s.kept).toFixed(1)}`).join('L');
  const step = at === null ? null : day[at];
  const low = day.reduce((a, b) => (b.kept < a.kept ? b : a));
  const high = day.reduce((a, b) => (b.kept > a.kept ? b : a));
  const full = (s: ChargeStep) => `${Math.round((s.kept / room) * 100)}%`;
  return (
    <figure>
      <figcaption className="text-sm text-slate" aria-live="polite">
        {step ? `At ${time(step.hour)}: ${full(step)} full, ${step.kept.toFixed(1)} kWh` : `On a day like today: lowest ${full(low)} at ${time(low.hour)}, fullest ${full(high)} at ${time(high.hour)}`}
      </figcaption>
      <svg
        viewBox={`0 0 ${W} ${H}`}
        className="mt-1 w-full touch-pan-y"
        role="img"
        aria-label={`Battery through the day: lowest ${full(low)} at ${time(low.hour)}, fullest ${full(high)} at ${time(high.hour)}`}
        onPointerMove={(e) => {
          const box = e.currentTarget.getBoundingClientRect();
          const hour = ((((e.clientX - box.left) / box.width) * W - L) / (W - L - 6)) * 24;
          setAt(Math.max(0, Math.min(day.length - 1, Math.round(hour * 2))));
        }}
        onPointerLeave={() => setAt(null)}
      >
        {[0, 0.5, 1].map((p) => (
          <g key={p}>
            <line x1={L} x2={W - 6} y1={y(room * p)} y2={y(room * p)} stroke="var(--color-line)" />
            <text x={L - 5} y={y(room * p) + 4} textAnchor="end" fontSize="11" fill="var(--color-slate)">{p * 100}%</text>
          </g>
        ))}
        {[0, 6, 12, 18, 24].map((h) => <text key={h} x={x(h)} y={H - 5} textAnchor={h === 24 ? 'end' : h ? 'middle' : 'start'} fontSize="11" fill="var(--color-slate)">{time(h)}</text>)}
        <path d={`M${x(0)} ${y(0)}L${line}L${x(24)} ${y(0)}Z`} fill="var(--color-chart)" opacity="0.18" />
        <path d={`M${line}`} fill="none" stroke="var(--color-chart)" strokeWidth="2" strokeLinejoin="round" />
        {reserve > 0 && <line x1={L} x2={W - 6} y1={y((room * reserve) / 100)} y2={y((room * reserve) / 100)} stroke="var(--color-slate)" strokeDasharray="3 4" />}
        {step && (
          <>
            <line x1={x(step.hour)} x2={x(step.hour)} y1={T} y2={H - B} stroke="var(--color-slate)" />
            <circle cx={x(step.hour)} cy={y(step.kept)} r="4.5" fill="var(--color-chart)" stroke="var(--color-raise)" strokeWidth="2" />
          </>
        )}
      </svg>
      <details className="text-sm">
        <summary className="cursor-pointer text-slate">Show as a table</summary>
        <table className="mt-1 w-full">
          <thead className="text-slate"><tr><th className="text-left font-normal">Time</th><th className="text-right font-normal">Battery</th><th className="text-right font-normal">Solar</th></tr></thead>
          <tbody className="font-mono">
            {day.filter((s) => s.hour % 3 === 0).map((s) => (
              <tr key={s.hour} className="border-t border-line"><td>{time(s.hour)}</td><td className="text-right">{full(s)}</td><td className="text-right">{s.made.toFixed(1)} kW</td></tr>
            ))}
          </tbody>
        </table>
      </details>
    </figure>
  );
}

const SIZES = [0, 10, 25, 50, 100, 200];

/** Choose a battery, and see it fill and empty. */
export function BatteryBox({ c, layout, setup, kept, day }: { c: Controls; layout: SiteLayout; setup: PowerSetup; kept: number; /** Any moment of the day to show. */ day: string }) {
  const { use, pump } = setup;
  const room = roomOf(setup);
  const full = room ? Math.round((kept / room) * 100) : 0;
  useEffect(() => {
    if (room) watchBattery();
  }, [room, layout.site.id]);
  // The hours of a day only change with the date.
  const date = day.slice(0, 10);
  const steps = useMemo(() => (room ? chargeDay(`${date}T12:00:00.000Z`, c, layout, setup) : []), [room, date, c, layout, setup]);
  const fits = useMemo(() => batterySize(powerPlan(layout, use, pump).fits), [layout, use, pump]);
  return (
    <div className="space-y-3">
      <div>
        <p className="font-medium">Battery size</p>
        <div className="mt-1.5 flex flex-wrap gap-1.5" role="group" aria-label="Battery size">
          {SIZES.map((kwh) => (
            <button key={kwh} type="button" aria-pressed={use.battery === kwh} onClick={() => setBattery(kwh)} className={`${quietButton} px-2.5! ${use.battery === kwh ? 'border-accent! bg-accent/15 text-accent' : ''}`}>
              {kwh ? `${kwh} kWh` : 'No battery'}
            </button>
          ))}
        </div>
      </div>
      <NumberBox label="Or your own size" unit="kWh" value={use.battery} min={USE_LIMITS.battery[0]} max={USE_LIMITS.battery[1]} onChange={setBattery} />
      {fits > 0 && fits <= USE_LIMITS.battery[1] && use.battery !== fits && (
        <p className="flex flex-wrap items-center gap-2 text-sm text-slate">
          About {fits.toLocaleString('en')} kWh gets a usual day through its night.
          <button type="button" onClick={() => setBattery(fits)} className={quietButton}>Use this size</button>
        </p>
      )}
      {room > 0 && (
        <>
          <div>
            <div className="flex justify-between gap-3">
              <span className="text-slate">In the battery now</span>
              <span className="font-mono text-sm">{full}%, {kept.toFixed(1)} kWh</span>
            </div>
            <div className="relative mt-1.5 h-4 overflow-hidden rounded-sm bg-well ring-1 ring-edge" role="img" aria-label={`Battery ${full}% full`}>
              <span className="absolute inset-y-0 left-0 bg-chart" style={{ width: `${full}%` }} />
              <span className="absolute inset-y-0 w-0.5 bg-ink" style={{ left: `${c.reserve}%` }} />
            </div>
          </div>
          <Slider label="Always keep in the battery" text={`${c.reserve}%`} value={c.reserve} min={0} max={100} step={5} onChange={(reserve) => send({ do: 'set', change: { reserve } })} />
          <p className="text-sm text-slate">The farm takes nothing below this line, so there is power left when the grid fails.</p>
          <ChargeChart day={steps} room={room} reserve={c.reserve} />
        </>
      )}
      <p className="text-sm text-slate">A plan, not a real battery. 80% of its size is used so it lasts. The Own power page has the same size.</p>
    </div>
  );
}

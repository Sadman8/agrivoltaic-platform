import { ChevronDown, RefreshCw, SignalHigh, SignalLow, SignalMedium } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { dustMean, soilMean, unheard, type Controls } from '../../data/control';
import { historyOf, lastSent, sensorsOf, sensorTable, valueAt, type FieldSensor, type Reading, type Span } from '../../data/sensors';
import { formatClock, siteClock } from '../../geo/sunPosition';
import { KINDS } from '../../data/trouble';
import { say } from '../../i18n/language';
import { send } from '../../store/useControlStore';
import { usePlatformStore } from '../../store/usePlatformStore';
import type { TabProps } from '../Control';
import { SureButton, whenIn } from '../ControlParts';
import { Section } from '../PageFrame';
import { Choices, inputBox, mainButton, quietButton, Slider } from '../Readings';
import { TroublesOf, TryTrouble } from './Troubles';

const SPANS = [
  { value: 'day', label: 'Day' },
  { value: 'week', label: 'Week' },
  { value: 'month', label: 'Month' },
] as const;

const SIGNALS = ['', 'Weak signal', 'Good signal', 'Strong signal'];
const Signal = ({ of }: { of: number }) => {
  const Icon = [SignalLow, SignalLow, SignalMedium, SignalHigh][of];
  return <Icon className="size-4.5 shrink-0 text-slate" role="img" aria-label={SIGNALS[of]} />;
};

const shortDay = (date: string) => new Date(`${date}T12:00:00Z`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' });

/** One line over time, with the limits a person set. */
function HistoryChart({ sensor, list, limits, timeZone, span }: { sensor: FieldSensor; list: Reading[]; limits: Controls['limits'][string] | undefined; timeZone: string; span: Span }) {
  const [at, setAt] = useState<number | null>(null);
  // As wide as its place, so the words on the axes keep their size on a phone.
  const [W, setWidth] = useState(600);
  const [H, top, base] = [190, 14, 162];
  const values = list.flatMap((r) => (r.value === null ? [] : [r.value]));
  if (!values.length) return <p className="text-slate">This sensor sent nothing in this time.</p>;
  const marks = [limits?.low, limits?.high].filter((v): v is number => typeof v === 'number');
  const [min, max] = [Math.min(...values, ...marks), Math.max(...values, ...marks)];
  const room = Math.max((max - min) * 0.12, 10 ** -sensor.digits);
  const [low, high] = [min >= 0 ? Math.max(0, min - room) : min - room, max + room];
  const [start, end] = [Date.parse(list[0].at), Date.parse(list.at(-1)!.at)];
  const left = 44;
  const x = (iso: string) => left + ((Date.parse(iso) - start) / (end - start || 1)) * (W - left - 6);
  const y = (v: number) => base - ((v - low) / (high - low)) * (base - top);
  let pen = false;
  const path = list.map((r) => {
    if (r.value === null) {
      pen = false;
      return '';
    }
    const step = `${pen ? 'L' : 'M'}${x(r.at).toFixed(1)} ${y(r.value).toFixed(1)}`;
    pen = true;
    return step;
  }).join('');
  const words = (iso: string) => {
    const { date, minutes } = siteClock(iso, timeZone);
    return `${shortDay(date)} ${formatClock(minutes)}`;
  };
  const ticks = Array.from({ length: 5 }, (_, i) => new Date(start + ((end - start) * i) / 4).toISOString());
  const chosen = at === null ? null : list[at];
  const find = (clientX: number, box: DOMRect) => {
    const t = start + (((clientX - box.left) / box.width) * W - left) / (W - left - 6) * (end - start);
    let best = 0;
    list.forEach((r, i) => {
      if (Math.abs(Date.parse(r.at) - t) < Math.abs(Date.parse(list[best].at) - t)) best = i;
    });
    return best;
  };
  return (
    <figure ref={(el) => { if (el?.clientWidth) setWidth(el.clientWidth); }}>
      <figcaption className="flex min-h-5 flex-wrap justify-between gap-x-4 text-sm text-slate">
        <span>{`Lowest ${Math.min(...values).toFixed(sensor.digits)}, highest ${Math.max(...values).toFixed(sensor.digits)} ${sensor.unit}`}</span>
        {chosen && (
          <span className="font-mono text-ink">
            {words(chosen.at)}, {chosen.value === null ? 'no reading' : `${chosen.value.toFixed(sensor.digits)} ${sensor.unit}`}
          </span>
        )}
      </figcaption>
      <svg
        viewBox={`0 0 ${W} ${H}`}
        className="mt-1 w-full touch-pan-y"
        role="img"
        aria-label={`${sensor.name}, history`}
        onPointerMove={(e) => setAt(find(e.clientX, e.currentTarget.getBoundingClientRect()))}
        onPointerDown={(e) => setAt(find(e.clientX, e.currentTarget.getBoundingClientRect()))}
        onPointerLeave={() => setAt(null)}
      >
        {[low, (low + high) / 2, high].map((v) => (
          <g key={v}>
            <line x1={left} x2={W} y1={y(v)} y2={y(v)} stroke="var(--color-line)" />
            <text x={left - 6} y={y(v) + 4} textAnchor="end" fontSize="13" fill="var(--color-slate)">{v.toFixed(high - low < 8 ? Math.max(1, sensor.digits) : 0)}</text>
          </g>
        ))}
        {ticks.map((t, i) => {
          const { date, minutes } = siteClock(t, timeZone);
          return (
            <text key={t} x={x(t)} y={H - 8} textAnchor={i === 0 ? 'start' : i === 4 ? 'end' : 'middle'} fontSize="13" fill="var(--color-slate)">
              {span === 'day' ? formatClock(minutes) : shortDay(date)}
            </text>
          );
        })}
        {marks.map((v) => <line key={v} x1={left} x2={W} y1={y(v)} y2={y(v)} stroke="var(--color-sun)" strokeDasharray="6 5" />)}
        <path d={path} fill="none" stroke="var(--color-chart)" strokeWidth="2" strokeLinejoin="round" />
        {chosen && (
          <g>
            <line x1={x(chosen.at)} x2={x(chosen.at)} y1={top} y2={base} stroke="var(--color-slate)" />
            {chosen.value !== null && <circle cx={x(chosen.at)} cy={y(chosen.value)} r="5" fill="var(--color-chart)" stroke="var(--color-raise)" strokeWidth="2" />}
          </g>
        )}
      </svg>
    </figure>
  );
}

function LimitBox({ label, unit, value, onChange }: { label: string; unit: string; value: number | null; onChange: (v: number | null) => void }) {
  const [text, setText] = useState<string | null>(null);
  const done = () => {
    if (text === null) return;
    const n = Number(text.replace(',', '.'));
    if (!text.trim()) onChange(null);
    else if (Number.isFinite(n) && Math.abs(n) < 1e6) onChange(n);
    setText(null);
  };
  return (
    <label className="text-sm text-slate">
      {label}
      <span className="mt-1 flex items-center gap-2">
        <input
          inputMode="decimal"
          placeholder="None"
          value={text ?? (value === null ? '' : String(value))}
          onChange={(e) => setText(e.target.value)}
          onBlur={done}
          onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()}
          className={`w-24 px-2 py-1 font-mono text-ink ${inputBox}`}
        />
        <span>{unit}</span>
      </span>
    </label>
  );
}

function Details({ sensor, c, layout, now }: TabProps & { sensor: FieldSensor }) {
  const [span, setSpan] = useState<Span>('day');
  const { selectEntity, focusSelection } = usePlatformStore.getState();
  const minute = now.slice(0, 16);
  const list = useMemo(() => historyOf(sensor, span, `${minute}:00.000Z`, c, layout), [sensor, span, minute, c, layout]);
  const limit = c.limits[sensor.id];
  const { low, high } = limit ?? { low: null, high: null };
  const change = (next: { low?: number | null; high?: number | null }) => {
    const limit = { low, high, ...next };
    // The other way round they would warn all the time.
    if (limit.low !== null && limit.high !== null && limit.low > limit.high) send({ do: 'limit', id: sensor.id, limit: { low: limit.high, high: limit.low } });
    else send({ do: 'limit', id: sensor.id, limit });
  };
  const first = c.past[0]?.at;
  return (
    <div className="space-y-3 rounded-md bg-well p-3">
      <Choices label="How far back" value={span} options={SPANS} onChange={setSpan} className="w-max max-w-full" />
      <HistoryChart sensor={sensor} list={list} limits={limit} timeZone={layout.site.timeZone} span={span} />
      <p className="text-sm text-slate">
        {sensor.sort === 'light' || sensor.sort === 'weather' || sensor.sort === 'power'
          ? 'Worked out from the sun and the usual weather, not measured.'
          : first
            ? `Test values. Before ${whenIn(first, now, layout.site.timeZone)} it is an example.`
            : 'Test values: an example until you use the control panel.'}
      </p>
      <div className="flex flex-wrap items-end gap-3">
        <LimitBox label="Warn me below" unit={sensor.unit} value={low} onChange={(v) => change({ low: v })} />
        <LimitBox label="Warn me above" unit={sensor.unit} value={high} onChange={(v) => change({ high: v })} />
        {(sensor.inField || sensor.id.startsWith('#')) && (
          <button
            type="button"
            onClick={() => {
              selectEntity('sensor', sensor.id);
              focusSelection();
            }}
            className={quietButton}
          >
            Show in the field
          </button>
        )}
      </div>
    </div>
  );
}

function SensorRow(props: TabProps & { sensor: FieldSensor; open: boolean; asking: boolean; silent: boolean; onOpen: () => void; onPull: () => void }) {
  const { sensor, c, layout, now, open, asking, silent } = props;
  const off = c.sensorsOff.includes(sensor.id);
  const trouble = c.troubles.find((t) => t.target === sensor.id && t.found);
  // A broken sensor stays in the list, without a value.
  const works = sensor.works && !(!off && unheard(c, sensor.id));
  const sent = lastSent(c, sensor.id, now);
  const value = valueAt(sensor, sent, c, layout);
  const limit = c.limits[sensor.id];
  const bad = !off && works && !!limit && ((limit.low !== null && value < limit.low) || (limit.high !== null && value > limit.high));
  const { date, minutes } = siteClock(sent, layout.site.timeZone);
  const state = off
    ? 'Turned off'
    : asking
      ? 'Asking…'
      : trouble
        ? KINDS[trouble.kind].label
        : !works
        ? (silent && !sensor.works ? 'It did not answer. Replace its battery.' : 'Not sending')
        : `Sent at ${date === siteClock(now, layout.site.timeZone).date ? '' : `${shortDay(date)} `}${formatClock(minutes)}`;
  return (
    <li className="space-y-3 py-2.5 first:pt-0 last:pb-0">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
        <button type="button" aria-expanded={open} onClick={props.onOpen} className="flex min-w-0 flex-1 basis-48 items-start gap-2 rounded text-left">
          <ChevronDown className={`mt-0.5 size-4.5 shrink-0 text-slate transition-transform ${open ? '' : '-rotate-90'}`} aria-hidden="true" />
          <span className="min-w-0">
            <span className="block font-medium">{sensor.name}</span>
            <span className={`block text-sm ${off || ((!works || trouble) && !asking) ? 'text-alert' : 'text-slate'}`}>{state}</span>
          </span>
        </button>
        <span className={`w-28 text-right ${bad ? 'text-alert' : ''}`}>
          <span className="font-mono text-lg">{off || !works ? '–' : value.toFixed(sensor.digits)}</span>{' '}
          {!off && works && <span className="text-sm text-slate">{sensor.unit}</span>}
          {bad && <span className="block text-sm">Past your limit</span>}
        </span>
        <span className="flex w-20 items-center justify-end gap-1.5 text-sm text-slate">
          <Signal of={sensor.works ? sensor.signal : 1} />
          <span className={sensor.battery !== null && sensor.battery < 20 ? 'text-alert' : ''}>{sensor.battery === null ? 'Cable' : `${sensor.battery}%`}</span>
        </span>
        <button
          type="button"
          disabled={off || asking}
          onClick={props.onPull}
          aria-label={`Pull data: ${sensor.name}`}
          title="Pull data now"
          className="grid size-9 place-items-center rounded-md border border-edge bg-raise hover:border-accent disabled:opacity-40"
        >
          <RefreshCw className={`size-4 ${asking ? 'animate-spin motion-reduce:animate-none' : ''}`} aria-hidden="true" />
        </button>
        <input
          type="checkbox"
          role="switch"
          aria-label={sensor.name}
          checked={!off}
          onChange={(e) => send({ do: 'sensor', ids: [sensor.id], on: e.target.checked })}
          className="switch"
        />
      </div>
      {open && <Details {...props} />}
    </li>
  );
}

/** Asking takes a moment, as it does with a real sensor. */
const ANSWER = 800;

function save(text: string, name: string): void {
  const url = URL.createObjectURL(new Blob([text], { type: 'text/csv;charset=utf-8' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 30_000);
}

export function SensorsTab({ c, layout, now }: TabProps) {
  const sensors = sensorsOf(layout);
  const [open, setOpen] = useState<string | null>(null);
  const [asking, setAsking] = useState<string[]>([]);
  const [silent, setSilent] = useState<string[]>([]);
  const [span, setSpan] = useState<Span>('week');
  const timers = useRef<number[]>([]);
  useEffect(() => () => timers.current.forEach(clearTimeout), []);
  const working = sensors.filter((s) => !c.sensorsOff.includes(s.id)).map((s) => s.id);
  const pull = (ids: string[]) => {
    setAsking((list) => [...list, ...ids]);
    timers.current.push(window.setTimeout(() => {
      send({ do: 'pull', ids });
      setAsking((list) => list.filter((id) => !ids.includes(id)));
      setSilent(sensors.filter((s) => !s.works && ids.includes(s.id)).map((s) => s.id));
    }, ANSWER));
  };
  const props = { c, layout, now };
  const { level, salt } = c.readings;
  const [soil, dust] = [soilMean(c, layout, now), dustMean(c, layout, now)];
  return (
    <div className="grid items-start gap-4 lg:grid-cols-[1.7fr_1fr]">
      <div className="grid min-w-0 gap-4">
      <TroublesOf sort="sensor" {...props} />
      <Section title={`Sensors: ${working.length} of ${sensors.length} on`} note="Press a name to see its history and to set your own limits.">
        <div className="flex flex-wrap items-center gap-2">
          <button type="button" disabled={!working.length || asking.length > 0} onClick={() => pull(working)} className={mainButton}>
            {asking.length > 1 ? 'Asking all sensors…' : 'Pull all data now'}
          </button>
          {working.length < sensors.length && (
            <button type="button" onClick={() => send({ do: 'sensor', ids: sensors.map((s) => s.id), on: true })} className={quietButton}>Turn all on</button>
          )}
          {working.length > 0 && (
            <SureButton
              label="Turn all off"
              question="Turn off every sensor? The safety stops need them."
              yes="Yes, turn them off"
              onYes={() => send({ do: 'sensor', ids: sensors.map((s) => s.id), on: false })}
            />
          )}
        </div>
        <ul className="divide-y divide-line">
          {sensors.map((s) => (
            <SensorRow
              key={s.id}
              {...props}
              sensor={s}
              open={open === s.id}
              asking={asking.includes(s.id)}
              silent={silent.includes(s.id)}
              onOpen={() => setOpen(open === s.id ? null : s.id)}
              onPull={() => pull([s.id])}
            />
          ))}
        </ul>
      </Section>
      </div>
      <div className="grid min-w-0 gap-4">
        <TryTrouble only="sensor" {...props} />
        <Section title="How often they send">
          <Choices
            label="How often they send"
            value={String(c.every)}
            options={[
              { value: '5', label: '5 min' },
              { value: '15', label: '15 min' },
              { value: '60', label: '1 hour' },
            ]}
            onChange={(v) => send({ do: 'set', change: { every: Number(v) } })}
          />
          <p className="text-sm text-slate">Sending often empties the batteries of real sensors faster.</p>
        </Section>
        <Section title="Download the data" note="A file for Excel with one column for each sensor.">
          <div className="flex flex-wrap items-center gap-3">
            <Choices label="How far back" value={span} options={SPANS} onChange={setSpan} />
            <button
              type="button"
              onClick={() => save(sensorTable(sensors.filter((s) => s.works), span, now, c, layout, say), `sensors-${span}-${siteClock(now, layout.site.timeZone).date}.csv`)}
              className={quietButton}
            >
              Download
            </button>
          </div>
          <p className="text-sm text-slate">These are test values. The file says so in its first line.</p>
        </Section>
        <Section title="Try it: pretend sensors" note="No sensors are connected. Move these to see how the warnings and the safety stops work.">
          <Slider label="Soil moisture" text={`${soil.toFixed(0)}%`} value={Math.round(soil)} min={5} max={55} step={1} onChange={(v) => send({ do: 'pretend', change: { soil: v } })} />
          <Slider label="Water on the field" text={`${level} cm`} value={level} min={0} max={60} step={1} onChange={(v) => send({ do: 'pretend', change: { level: v } })} />
          <Slider label="Salt in the water" text={`${salt.toFixed(1)} dS/m`} value={salt} min={0} max={6} step={0.1} onChange={(v) => send({ do: 'pretend', change: { salt: v } })} />
          {layout.rows.length > 0 && (
            <Slider label="Dust on the panels" text={`${dust.toFixed(0)}%`} value={Math.round(dust)} min={0} max={40} step={1} onChange={(v) => send({ do: 'pretend', change: { dust: v } })} />
          )}
        </Section>
      </div>
    </div>
  );
}

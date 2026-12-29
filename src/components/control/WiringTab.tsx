import { useMemo, useState, type ReactNode } from 'react';
import { dead, rowOff, type Controls } from '../../data/control';
import { IN_A_STRING } from '../../data/parts';
import { chargeAt } from '../../data/powerFlow';
import { MACHINES, wiringOf, type MachineId, type Wire, type Wiring } from '../../data/wiring';
import { formatClock, siteClock } from '../../geo/sunPosition';
import { setupOf } from '../../store/useControlStore';
import { usePlatformStore } from '../../store/usePlatformStore';
import type { TabProps } from '../Control';
import { Section } from '../PageFrame';
import { Choices, mainButton, Readings } from '../Readings';
import { TroublesOf, TryTrouble } from './Troubles';

const num = (n: number) => (n >= 100 ? Math.round(n).toLocaleString('en') : n.toFixed(1));
const kw = (n: number) => `${num(Math.abs(n))} kW`;
const amps = (n: number) => `${num(n)} A`;

type Part = { type: 'row'; id: string } | { type: 'machine'; id: MachineId };

/** A cable in the plan: dashes run along it while current flows. */
function Line({ d, live, back, broken, water }: { d: string; live: boolean; back?: boolean; broken?: boolean; water?: boolean }) {
  return (
    <>
      <path d={d} className="fill-none stroke-edge" strokeWidth="5" />
      {(live || broken) && (
        <path d={d} className={`fill-none ${broken ? 'stroke-alert' : water ? 'stroke-[#3fb4ff]' : 'stroke-sun'} ${live ? `plan-flow ${back ? 'is-back' : ''}` : ''}`} strokeWidth="3" strokeDasharray={broken ? '2 6' : undefined} />
      )}
    </>
  );
}

function Box({ x, y, w, h, on, chosen, name, note, onPress }: { x: number; y: number; w: number; h: number; on: boolean; chosen: boolean; name: string; note: string; onPress: () => void }) {
  return (
    <g
      role="button"
      tabIndex={0}
      aria-pressed={chosen}
      aria-label={`${name}. ${note}`}
      onClick={onPress}
      onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && (e.preventDefault(), onPress())}
      className="plan-part"
    >
      <rect x={x} y={y} width={w} height={h} rx="6" className={`${chosen ? 'fill-mist stroke-accent' : on ? 'fill-raise stroke-slate' : 'fill-raise stroke-edge'}`} strokeWidth={chosen ? 2 : 1.2} />
      <text x={x + w / 2} y={y + h / 2 - 3} textAnchor="middle" className="fill-ink text-[13px] font-medium">{name}</text>
      <text x={x + w / 2} y={y + h / 2 + 14} textAnchor="middle" className="fill-slate font-mono text-[12px]">{note}</text>
    </g>
  );
}

const Words = ({ x, y, children, end }: { x: number; y: number; children: ReactNode; end?: boolean }) => (
  <text x={x} y={y} textAnchor={end ? 'end' : 'middle'} className="fill-ink font-mono text-[12px]">{children}</text>
);

function PowerPlan({ w, c, part, onPart }: { w: Wiring; c: Controls; part: Part | null; onPart: (p: Part) => void }) {
  const { rows, flow, inverters } = w;
  const [top, tall] = [34, 372];
  const step = tall / Math.max(rows.length, 1);
  const thick = Math.min(16, step * 0.72);
  const best = Math.max(1, ...rows.map((r) => r.most));
  const made = flow.made > 0.05;
  const is = (id: MachineId) => part?.type === 'machine' && part.id === id;
  const pick = (id: MachineId) => () => onPart({ type: 'machine', id });
  const mid = top + tall / 2;
  const battery = w.room > 0;
  const dc = rows.reduce((s, r) => s + r.amps, 0);
  return (
    <svg viewBox="0 0 860 440" className="block w-full min-w-[46rem]" role="group" aria-label="Wiring plan of the field">
      <text x="64" y="20" className="fill-slate text-[13px]">Panel rows</text>
      <path d={`M232 ${top + step / 2}V${top + tall - step / 2}`} className={made ? 'stroke-sun/60' : 'stroke-edge'} strokeWidth="5" />
      {rows.map((r, i) => {
        const y = top + (i + 0.5) * step;
        const broken = dead(c, r.id);
        const off = rowOff(c, r.id);
        const chosen = part?.type === 'row' && part.id === r.id;
        return (
          <g
            key={r.id}
            role="button"
            tabIndex={0}
            aria-pressed={chosen}
            aria-label={`Row ${r.id}: ${broken ? 'broken' : off ? 'off' : `${kw(r.kw)}, ${amps(r.amps)}`}`}
            onClick={() => onPart({ type: 'row', id: r.id })}
            onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && (e.preventDefault(), onPart({ type: 'row', id: r.id }))}
            className="plan-part"
          >
            <Line d={`M176 ${y}H232`} live={r.kw > 0.05} broken={broken} />
            <rect x="64" y={y - step / 2} width="170" height={step} className="fill-transparent" />
            <rect x="64" y={y - thick / 2} width="112" height={thick} rx="2" className={`${broken ? 'fill-alert/25 stroke-alert' : off ? 'fill-well stroke-slate' : 'fill-[#23407c] stroke-[#8fa9dc]'} ${chosen ? '!stroke-accent' : ''}`} strokeWidth={chosen ? 2.4 : 0.8} />
            {!off && <rect x="64" y={y - thick / 2} width={112 * Math.min(1, r.amps / best)} height={thick} rx="2" className="fill-sun/70" />}
            {(rows.length <= 28 || i % 2 === 0) && <text x="56" y={y + 4} textAnchor="end" className={`font-mono text-[11px] ${broken ? 'fill-alert' : 'fill-slate'}`}>{r.id}</text>}
            {broken && <text x="120" y={y + 4} textAnchor="middle" className="fill-ink text-[11px] font-semibold">Broken</text>}
          </g>
        );
      })}
      <Line d={`M232 ${mid}H330`} live={made} />
      <Words x={281} y={mid - 26}>{kw(flow.made)}</Words>
      <Words x={281} y={mid - 11}>{amps(dc)}</Words>
      <Words x={281} y={mid + 22}>650 V</Words>
      <Box x={330} y={mid - 42} w={150} h={84} on={made} chosen={is('cabin')} name="Inverters" note={`${inverters.count} × ${inverters.size} kW`} onPress={pick('cabin')} />

      <Line d={`M480 ${mid}H540`} live={made || flow.fromGrid > 0.05} />
      <path d="M540 70V370" className={made || flow.fromGrid > 0.05 ? 'stroke-sun/60' : 'stroke-edge'} strokeWidth="5" />
      <text x="528" y="36" className="fill-slate text-[13px]">Main switchboard</text>

      <Line d="M540 70H680" live={Math.abs(flow.battery) > 0.05} back={flow.battery < 0} />
      <Words x={610} y={58}>{battery ? kw(w.battery.kw) : ''}</Words>
      <Words x={610} y={90}>{battery ? `${amps(w.battery.amps)}, ${w.battery.volts} V` : ''}</Words>
      <Box x={680} y={36} w={164} h={68} on={battery} chosen={is('battery')} name="Battery" note={!battery ? 'None planned' : flow.battery > 0.05 ? 'Filling' : flow.battery < -0.05 ? 'Giving power' : 'Resting'} onPress={pick('battery')} />

      <Line d="M540 170H680" live={w.farm.kw > 0.05} />
      <Words x={610} y={158}>{kw(w.farm.kw)}</Words>
      <Words x={610} y={190}>{`${amps(w.farm.amps)}, ${w.farm.volts} V`}</Words>
      <Box x={680} y={136} w={164} h={68} on={w.farm.kw > 0.05} chosen={is('box')} name="Farm and control box" note={kw(flow.need)} onPress={pick('box')} />

      <Line d="M540 270H680" live={w.pump.kw > 0.01} />
      <Words x={610} y={258}>{kw(w.pump.kw)}</Words>
      <Words x={610} y={290}>{`${amps(w.pump.amps)}, ${w.pump.volts} V`}</Words>
      <Box x={680} y={236} w={164} h={68} on={!!c.pump} chosen={is('pump')} name="Water pump" note={c.pump ? 'Running' : 'Off'} onPress={pick('pump')} />

      <Line d="M540 370H680" live={Math.abs(w.grid.kw) > 0.05} back={w.grid.kw < 0} />
      <Words x={610} y={358}>{kw(w.grid.kw)}</Words>
      <Words x={610} y={390}>{`${amps(w.grid.amps)}, ${w.grid.volts} V`}</Words>
      <Box x={680} y={336} w={164} h={68} on={Math.abs(w.grid.kw) > 0.05} chosen={is('pole')} name="Transformer and grid" note={w.grid.kw < -0.05 ? 'Buying power' : w.grid.kw > 0.05 ? 'Selling power' : 'Nothing now'} onPress={pick('pole')} />
    </svg>
  );
}

function WaterPlan({ w, c, layout, now }: { w: Wiring } & TabProps) {
  const beds = layout.zones;
  const step = 46;
  const tall = Math.max(150, beds.length * step + 20);
  const mid = tall / 2;
  const { flow, pressure } = w.water;
  const y = (i: number) => mid + (i - (beds.length - 1) / 2) * step;
  const machine = (id: MachineId) => () => {
    const { selectEntity, focusSelection } = usePlatformStore.getState();
    selectEntity('machine', id);
    focusSelection();
  };
  return (
    <svg viewBox={`0 0 860 ${tall}`} className="block w-full min-w-[46rem]" role="group" aria-label="Water plan of the field">
      <Line d={`M120 ${mid}H190`} live={flow > 0} water />
      <Box x={6} y={mid - 34} w={114} h={68} on chosen={false} name="Water tank" note="" onPress={machine('tank')} />
      <Box x={190} y={mid - 34} w={114} h={68} on={!!c.pump} chosen={false} name="Water pump" note={c.pump ? 'Running' : 'Off'} onPress={machine('pump')} />
      <Line d={`M304 ${mid}H470`} live={flow > 0} water />
      <Words x={387} y={mid - 14}>{`${Math.round(flow).toLocaleString('en')} L/min`}</Words>
      <Words x={387} y={mid + 24}>{`${pressure.toFixed(1)} bar`}</Words>
      <path d={`M470 ${y(0)}V${y(beds.length - 1)}`} className={flow > 0 ? 'stroke-[#3fb4ff]/60' : 'stroke-edge'} strokeWidth="5" />
      {beds.map((z, i) => {
        const open = (c.pump?.zones[z.id] ?? '') > now;
        const trouble = c.troubles.find((t) => t.target === z.id && t.found);
        const litres = w.water.beds[z.id] ?? 0;
        const state = trouble ? 'Problem' : c.closed.includes(z.id) ? 'Closed' : open ? `${Math.round(litres)} L/min` : 'Waiting';
        return (
          <g key={z.id}>
            <Line d={`M470 ${y(i)}H620`} live={litres > 0} broken={!!trouble} water />
            <circle cx={545} cy={y(i)} r="8" className={trouble ? 'fill-alert' : open ? 'fill-[#3fb4ff]' : c.closed.includes(z.id) ? 'fill-well stroke-sun' : 'fill-well stroke-slate'} strokeWidth="2" />
            <text x={632} y={y(i) - 2} className="fill-ink text-[13px]">{z.name}</text>
            <text x={632} y={y(i) + 14} className={`font-mono text-[12px] ${trouble ? 'fill-alert' : 'fill-slate'}`}>{state}</text>
          </g>
        );
      })}
    </svg>
  );
}

function Details({ part, w, c }: { part: Part; w: Wiring; c: Controls }) {
  const { selectEntity, focusSelection } = usePlatformStore.getState();
  const lines = (x: Wire): [string, string][] => [
    ['Power now', kw(x.kw)], ['Current now', amps(x.amps)], ['Voltage', `${x.volts} V`], ['Current at most', amps(x.most)], ['Length of the cable', `${Math.round(x.metres)} m`],
  ];
  const row = part.type === 'row' ? w.rows.find((r) => r.id === part.id) : undefined;
  if (part.type === 'row' && !row) return null;
  const machine = part.type === 'machine' ? MACHINES[part.id] : null;
  const wire = part.type === 'machine' ? ({ battery: w.battery, box: w.farm, pump: w.pump, pole: w.grid } as Partial<Record<MachineId, Wire>>)[part.id] : undefined;
  return (
    <Section title={row ? `Row ${row.id}` : machine!.name}>
      {machine && <p className="text-slate">{machine.does}</p>}
      {row && (
        <p className={dead(c, row.id) ? 'text-alert' : 'text-slate'}>
          {dead(c, row.id) ? 'Its cable or its fuse is broken, so no current comes.' : rowOff(c, row.id) ? 'This row is off.' : `${row.strings} lines of ${IN_A_STRING} panels, each with its own fuse.`}
        </p>
      )}
      {row && <Readings rows={lines(row)} />}
      {wire && (part.type !== 'machine' || part.id !== 'battery' || w.room > 0) && <Readings rows={lines(wire)} />}
      {part.type === 'machine' && part.id === 'cabin' && (
        <Readings rows={[['Coming in', kw(w.flow.made)], ['Inverters', `${w.inverters.count} × ${w.inverters.size} kW`], ['Rows that work', `${w.rows.filter((r) => !rowOff(c, r.id)).length} of ${w.rows.length}`]]} />
      )}
      <button
        type="button"
        onClick={() => {
          selectEntity(part.type === 'row' ? 'panel' : 'machine', part.id);
          focusSelection();
        }}
        className={mainButton}
      >
        Show in the field
      </button>
    </Section>
  );
}

/** How everything is joined, with what goes through it. */
export function WiringTab(props: TabProps) {
  const { c, layout, now } = props;
  const viewTime = usePlatformStore((s) => s.activeDateTime);
  const minute = now.slice(0, 16);
  const setup = useMemo(() => setupOf(layout.site.id), [layout.site.id]);
  const kept = useMemo(() => chargeAt(`${minute}:00.000Z`, c, layout, setup), [minute, c, layout, setup]);
  const live = useMemo(() => wiringOf(now, now, c, layout, setup, kept), [now, c, layout, setup, kept]);
  // At night there is nothing to see, so the plan opens with the sun of the 3D view.
  const [when, setWhen] = useState<'now' | 'view'>(() => (live.flow.made > 0.05 ? 'now' : 'view'));
  const shown = useMemo(() => (when === 'now' ? live : wiringOf(viewTime, now, c, layout, setup, kept)), [when, live, viewTime, now, c, layout, setup, kept]);
  const [part, setPart] = useState<Part | null>(null);
  const clock = (iso: string) => formatClock(siteClock(iso, layout.site.timeZone).minutes);
  return (
    <div className="grid items-start gap-4 lg:grid-cols-[2.1fr_1fr]">
      <div className="grid min-w-0 gap-4">
        {layout.rows.length > 0 && (
          <Section title="Electricity" note="Press a part to see more about it.">
            <Choices label="Time" value={when} options={[{ value: 'now', label: `Now, ${clock(now)}` }, { value: 'view', label: `Time of the 3D view, ${clock(viewTime)}` }]} onChange={setWhen} className="w-max max-w-full" />
            <div className="overflow-x-auto"><PowerPlan w={shown} c={c} part={part} onPart={setPart} /></div>
          </Section>
        )}
        <Section title="Water">
          <div className="overflow-x-auto"><WaterPlan w={shown} {...props} /></div>
        </Section>
        <p className="rounded-md border border-sun/50 bg-sun/10 px-3 py-2 text-sm">
          All numbers are estimates from usual sizes. An electrician must make and check the real plan, with the right cables, fuses, earthing and lightning protection.
        </p>
      </div>
      <div className="grid min-w-0 gap-4">
        {part && <Details part={part} w={shown} c={c} />}
        <TroublesOf sort="wire" {...props} />
        {layout.rows.length > 0 && <TryTrouble only="wire" {...props} />}
      </div>
    </div>
  );
}

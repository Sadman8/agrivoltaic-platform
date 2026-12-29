import { useEffect, useMemo, useState } from 'react';
import { holdOf, holdText, rowOff, rowsText, turns, type Controls } from '../../data/control';
import { powerUse } from '../../data/ownPower';
import { chargeAt, flowAt, madeAt, roomOf } from '../../data/powerFlow';
import { pumpSetup } from '../../data/water';
import { send, watchBattery } from '../../store/useControlStore';
import { useKept } from '../../store/useKept';
import { usePlatformStore } from '../../store/usePlatformStore';
import type { TabProps } from '../Control';
import { NumberBox, SureButton, Switch } from '../ControlParts';
import { Section } from '../PageFrame';
import { Choices, mainButton, quietButton, Readings, Slider } from '../Readings';
import { RowBoard } from './RowBoard';
import { TroublesOf } from './Troubles';

const kw = (n: number) => `${n >= 100 ? Math.round(n).toLocaleString('en') : n.toFixed(1)} kW`;

function Main({ c, layout, now }: TabProps) {
  const made = madeAt(now, c, layout);
  const off = layout.rows.filter((r) => rowOff(c, r.id)).length;
  const all = layout.rows.length;
  return (
    <Section title="Solar power">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div aria-live="polite">
          <p className={`text-xl font-medium ${off ? 'text-alert' : ''}`}>
            {off === all ? 'Turned off' : off ? `${off} of ${all} rows are off` : 'On'}
          </p>
          <p className="text-sm text-slate">
            {off === all ? 'The field makes no power.' : made > 0.05 ? `Making ${kw(made)} now` : 'No sun there now, so no power'}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {off > 0 && (
            <button type="button" disabled={!!c.stopped || !!c.wash} onClick={() => send({ do: 'solar', on: true })} className={mainButton}>
              Turn all solar on
            </button>
          )}
          {!c.solarOff && (
            <SureButton label="Turn all solar off" question="Turn the whole field off?" yes="Yes, turn it off" onYes={() => send({ do: 'solar', on: false })} />
          )}
        </div>
      </div>
      <p className="rounded-md border border-sun/50 bg-sun/10 px-3 py-2 text-sm">
        A switch stops the power going out. In daylight the panels and their cables still carry a dangerous voltage, so keep people away from them.
      </p>
    </Section>
  );
}

/** What the chosen rows do now, or null when they differ. */
function sameHold(c: Controls, rows: string[]): number | null | undefined {
  const [first] = rows;
  const hold = first === undefined ? undefined : holdOf(c, first);
  return rows.every((id) => holdOf(c, id) === hold) ? hold : undefined;
}

function Rows({ c, layout }: TabProps) {
  const [chosen, setChosen] = useState<string[]>([]);
  const rows = chosen.filter((id) => layout.rows.some((r) => r.id === id));
  const able = layout.rows.filter((r) => rows.includes(r.id) && turns(r)).map((r) => r.id);
  const hold = sameHold(c, able);
  const [angle, setAngle] = useState(30);
  const most = layout.tracker.maxTiltDeg;
  const mode = hold === undefined ? 'mixed' : hold === null ? 'sun' : hold === 0 ? 'flat' : 'angle';
  const turn = (to: number | null) => send({ do: 'hold', hold: to, rows: able });
  const offNow = rows.filter((id) => rowOff(c, id)).length;
  return (
    <Section title="Panel rows" note="Turn single rows or groups on and off, or tilt them. The 3D view shows it.">
      <RowBoard c={c} layout={layout} chosen={rows} onChoose={setChosen} />
      {rows.length === 0 ? (
        <p>Choose one or more rows first.</p>
      ) : (
        <div className="space-y-3 border-t border-line pt-3">
          <div className="flex flex-wrap items-center gap-2">
            <p className="mr-auto font-medium" aria-live="polite">{rowsText(rows, layout)}</p>
            <button type="button" disabled={!!c.stopped || !offNow || !!c.wash} onClick={() => send({ do: 'solar', on: true, rows })} className={quietButton}>Turn on</button>
            <button type="button" disabled={offNow === rows.length} onClick={() => send({ do: 'solar', on: false, rows })} className={quietButton}>Turn off</button>
          </div>
          {able.length === 0 ? (
            <p className="text-slate">These rows are fixed, so they cannot turn.</p>
          ) : (
            <>
              <p className="text-slate">{hold === undefined ? 'The chosen rows stand at different angles.' : `Panels ${holdText(hold)}`}</p>
              <Choices
                label="Panel tilt"
                value={mode as string}
                options={[
                  { value: 'sun', label: 'Follow sun' },
                  { value: 'flat', label: 'Lie flat' },
                  { value: 'angle', label: 'Hold angle' },
                ]}
                onChange={(m) => turn(m === 'sun' ? null : m === 'flat' ? 0 : angle)}
              />
              {mode === 'angle' && (
                <Slider
                  label="Angle"
                  text={`${Math.abs(hold!)}° ${hold! > 0 ? 'east' : 'west'}`}
                  value={hold!}
                  min={-most}
                  max={most}
                  step={5}
                  onChange={(v) => {
                    // Zero is lying flat, which has its own button.
                    const next = v === 0 ? (hold! > 0 ? -5 : 5) : v;
                    setAngle(next);
                    turn(next);
                  }}
                />
              )}
              {c.stopped && <p className="text-alert">The emergency stop keeps the panels flat.</p>}
            </>
          )}
        </div>
      )}
      <div className="space-y-3 border-t border-line pt-3">
        <Switch
          label="Lie flat by itself in strong wind"
          note="Looks three hours ahead in the forecast. You put the panels back yourself."
          on={c.autoFlat}
          onChange={(autoFlat) => send({ do: 'set', change: { autoFlat } })}
        />
        <NumberBox label="Strong wind from gusts of" unit="km/h" value={c.windLimit} min={10} max={200} onChange={(windLimit) => send({ do: 'set', change: { windLimit } })} />
        <p className="text-sm text-slate">Ask your panel supplier for the right wind limit. 60 km/h is only a starting point.</p>
      </div>
    </Section>
  );
}

function PowerUseBox({ c, layout, now }: TabProps) {
  const [use] = useKept('power', powerUse);
  const [pump] = useKept('water', pumpSetup);
  const openTool = usePlatformStore((s) => s.openTool);
  const setup = useMemo(() => ({ use, pump }), [use, pump]);
  const minute = now.slice(0, 16);
  const room = roomOf(setup);
  useEffect(() => {
    if (room) watchBattery();
  }, [room, layout.site.id]);
  const { kept, flow } = useMemo(() => {
    const at = `${minute}:00.000Z`;
    const kept = chargeAt(at, c, layout, setup);
    return { kept, flow: flowAt(at, c, layout, setup, kept) };
  }, [minute, c, layout, setup]);
  const full = room ? Math.round((kept / room) * 100) : 0;
  const rows: [string, string][] = [
    ['Solar makes', kw(flow.made)],
    ['Used on the farm now', kw(flow.need)],
    ...(room ? [[flow.battery < 0 ? 'Out of the battery' : 'Into the battery', kw(Math.abs(flow.battery))] as [string, string]] : []),
    ['Sold to the grid', kw(flow.toGrid)],
    ['Bought from the grid', kw(flow.fromGrid)],
  ];
  return (
    <Section title="Where the power goes">
      <Choices
        label="Who gets the solar power first"
        value={c.first}
        options={[
          { value: 'farm', label: 'Farm first' },
          { value: 'battery', label: 'Battery first' },
          { value: 'sell', label: 'Sell all' },
        ]}
        onChange={(first) => send({ do: 'set', change: { first } })}
      />
      <p className="text-sm text-slate">
        {{
          farm: 'The farm uses the power first, the rest fills the battery, and what is left is sold.',
          battery: 'The battery fills up first, then the farm gets power, and what is left is sold.',
          sell: 'All solar power is sold, and the farm buys what it needs from the grid.',
        }[c.first]}
      </p>
      {room > 0 ? (
        <>
          <div>
            <div className="flex justify-between gap-3">
              <span className="text-slate">Battery</span>
              <span className="font-mono text-sm">{full}%</span>
            </div>
            <div className="relative mt-1.5 h-4 overflow-hidden rounded-sm bg-well ring-1 ring-edge" role="img" aria-label={`Battery ${full}% full`}>
              <span className="absolute inset-y-0 left-0 bg-chart" style={{ width: `${full}%` }} />
              <span className="absolute inset-y-0 w-0.5 bg-ink" style={{ left: `${c.reserve}%` }} />
            </div>
          </div>
          <Slider
            label="Always keep in the battery"
            text={`${c.reserve}%`}
            value={c.reserve}
            min={0}
            max={100}
            step={5}
            onChange={(reserve) => send({ do: 'set', change: { reserve } })}
          />
          <p className="text-sm text-slate">The farm takes nothing below this line, so there is power left when the grid fails.</p>
        </>
      ) : (
        <p>This field has no battery yet. Type its size on the Own power page.</p>
      )}
      <Readings rows={rows} />
      <button type="button" onClick={() => openTool('power')} className={quietButton}>Open the Own power page</button>
      <p className="text-sm text-slate">Worked out from the sun and from what you typed on the Own power page, not measured.</p>
    </Section>
  );
}

export function SolarTab(props: TabProps) {
  if (!props.layout.rows.length) return <Section title="Solar power"><p>This field has no panels.</p></Section>;
  return (
    <div className="grid items-start gap-4 lg:grid-cols-2">
      <Rows {...props} />
      <div className="grid min-w-0 gap-4">
        <Main {...props} />
        <TroublesOf sort="wire" {...props} />
        <PowerUseBox {...props} />
      </div>
    </div>
  );
}

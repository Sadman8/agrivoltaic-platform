import { BatteryBox, PowerOrder } from './PowerOrder';
import { RowActions } from './RowActions';
import { useMemo, useState } from 'react';
import { rowOff } from '../../data/control';
import { powerUse } from '../../data/ownPower';
import { chargeAt, flowAt, madeAt, roomOf } from '../../data/powerFlow';
import { pumpSetup } from '../../data/water';
import { send } from '../../store/useControlStore';
import { useKept } from '../../store/useKept';
import { usePlatformStore } from '../../store/usePlatformStore';
import type { TabProps } from '../Control';
import { NumberBox, SureButton, Switch } from '../ControlParts';
import { Section } from '../PageFrame';
import { mainButton, quietButton, Readings } from '../Readings';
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

function Rows({ c, layout }: TabProps) {
  const [chosen, setChosen] = useState<string[]>([]);
  const rows = chosen.filter((id) => layout.rows.some((r) => r.id === id));
  return (
    <Section title="Panel rows" note="Turn single rows or groups on and off, or tilt them. The 3D view shows it.">
      <RowBoard c={c} layout={layout} chosen={rows} onChoose={setChosen} />
      {rows.length === 0 ? (
        <p>Choose one or more rows first.</p>
      ) : (
        <div className="border-t border-line pt-3"><RowActions c={c} layout={layout} rows={rows} /></div>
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
  const { kept, flow } = useMemo(() => {
    const at = `${minute}:00.000Z`;
    const kept = chargeAt(at, c, layout, setup);
    return { kept, flow: flowAt(at, c, layout, setup, kept) };
  }, [minute, c, layout, setup]);
  const rows: [string, string][] = [
    ['Solar makes', kw(flow.made)],
    ['Farm', kw(flow.farm)],
    ['Pump', kw(flow.pump)],
    ...(room ? [[flow.battery < 0 ? 'Out of the battery' : 'Into the battery', kw(Math.abs(flow.battery))] as [string, string]] : []),
    ['Sold to the grid', kw(flow.toGrid)],
    ['Bought from the grid', kw(flow.fromGrid)],
    ...(flow.lost > 0.05 ? [['Has nowhere to go', kw(flow.lost)] as [string, string]] : []),
    ...(flow.missing > 0.05 ? [['Missing on the farm', kw(flow.missing)] as [string, string]] : []),
  ];
  return (
    <Section title="Where the power goes">
      <PowerOrder c={c} />
      <BatteryBox c={c} layout={layout} setup={setup} kept={kept} day={now} />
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

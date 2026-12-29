import type { SiteLayout } from '../types/platform';
import { runningOf, waterNow, type Controls } from './control';
import { equipmentOf, lengthOf } from './equipment';
import { IN_A_STRING, invertersFor } from './parts';
import { flowAt, roomOf, type Flow, type PowerSetup } from './powerFlow';
import { frameAt } from './telemetrySocket';
import { PUMP_GIVES } from './water';

/** The electric plan of a field in numbers. All of it is an estimate, made from usual sizes. */

export type MachineId = 'cabin' | 'battery' | 'box' | 'transformer' | 'pole' | 'tank' | 'pump';
export const MACHINES: Record<MachineId, { name: string; does: string }> = {
  cabin: { name: 'Inverter cabin', does: 'The cables of all rows end here. The inverters make the current fit for machines and for the grid.' },
  battery: { name: 'Battery', does: 'Keeps power for the evening and for cloudy hours.' },
  box: { name: 'Control box', does: 'Gets the messages of all sensors and cameras, and switches the machines.' },
  transformer: { name: 'Transformer', does: 'Raises the voltage, so that the power can travel far.' },
  pole: { name: 'Grid pole', does: 'Here the field is joined to the power line, with a meter for what goes out and what comes in.' },
  tank: { name: 'Water tank', does: 'Keeps water for days without sun.' },
  pump: { name: 'Water pump', does: 'Pushes the water through a filter and two meters to the beds.' },
};
export const isMachine = (id: string | null): id is MachineId => id !== null && Object.hasOwn(MACHINES, id);

/** Usual volts: 16 panels in a line, the battery, and three-phase current. */
export const VOLTS = { row: 650, battery: 400, grid: 400 };
const PHASES = Math.sqrt(3);

export interface Wire {
  kw: number;
  volts: number;
  amps: number;
  /** Amps the cable has to carry at most. */
  most: number;
  metres: number;
}

export interface RowWire extends Wire {
  id: string;
  strings: number;
}

export interface Wiring {
  rows: RowWire[];
  inverters: { size: number; count: number };
  flow: Flow;
  room: number;
  battery: Wire;
  farm: Wire;
  pump: Wire;
  grid: Wire;
  /** Litres a minute and bar. */
  water: ReturnType<typeof waterNow>;
}

const wire = (kw: number, volts: number, mostKw: number, metres: number, phases = PHASES): Wire => ({
  kw, volts, amps: (Math.abs(kw) * 1000) / volts / phases, most: (mostKw * 1000) / volts / phases, metres,
});

/** Power the pump needs for this much water, in kW. */
export const pumpKw = (litres: number, lift: number): number => ((litres / 60) * lift * 9.81) / 1000 / PUMP_GIVES;

/** What goes through every cable at `iso`, while the pump and the switches are as they are now. */
export function wiringOf(iso: string, now: string, c: Controls, layout: SiteLayout, setup: PowerSetup, kept: number): Wiring {
  const { rowKw } = frameAt(iso, layout, 0, runningOf(c, layout, iso));
  const places = equipmentOf(layout);
  const flow = flowAt(iso, c, layout, setup, kept);
  const all = layout.rows.reduce((s, r) => s + r.ratedKw, 0);
  const water = waterNow(c, layout, now);
  const open = waterNow({ ...c, troubles: [], pump: { from: now, zones: Object.fromEntries(layout.zones.map((z) => [z.id, '9999'])) } }, layout, now);
  return {
    rows: layout.rows.map((r, i) => ({
      id: r.id, strings: Math.ceil(r.moduleCount / IN_A_STRING), ...wire(rowKw[r.id] ?? 0, VOLTS.row, r.ratedKw, lengthOf(places.cables[i].points), 1),
    })),
    inverters: invertersFor(all),
    flow,
    room: roomOf(setup),
    battery: wire(flow.battery, VOLTS.battery, setup.use.battery / 2, lengthOf(places.toBattery), 1),
    farm: wire(flow.toFarm + flow.fromGrid + Math.max(0, -flow.battery), VOLTS.grid, Math.max(5, flow.need * 2), lengthOf(places.toPump)),
    pump: wire(pumpKw(water.flow, setup.pump.lift), VOLTS.grid, pumpKw(open.flow, setup.pump.lift), lengthOf(places.toPump)),
    grid: wire(flow.toGrid - flow.fromGrid, VOLTS.grid, all, lengthOf(places.toGrid)),
    water,
  };
}

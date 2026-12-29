import { useMemo } from 'react';
import { camOn, camsOf, type Cam } from '../data/cameras';
import { OWN_SENSORS, unheard } from '../data/control';
import { chargeAt } from '../data/powerFlow';
import { lastSent, sensorsOf, valueAt, type FieldSensor } from '../data/sensors';
import { needsSensor } from '../data/trouble';
import { aimsAt } from '../data/watch';
import { MACHINES, wiringOf, type MachineId } from '../data/wiring';
import { openControl, setupOf, useControls, useControlStore } from '../store/useControlStore';
import { usePlatformStore } from '../store/usePlatformStore';
import { CamPicture } from './control/CamPicture';
import { TroubleCard } from './control/Troubles';
import { quietButton, Readings, StatusLine } from './Readings';

/** What the details panel shows for things that belong to the control panel. */

const useField = () => {
  const layout = usePlatformStore((s) => s.layout);
  return { c: useControls(), layout, now: useControlStore((s) => s.now) };
};
const TestNote = () => <p className="text-sm text-slate">Test mode: this is not a real machine.</p>;

/** What is wrong with this sensor, if anything. */
export function SensorTrouble({ id }: { id: string }) {
  const field = useField();
  const trouble = field.c.troubles.find((t) => t.target === id);
  return trouble ? <TroubleCard trouble={trouble} {...field} inField /> : null;
}

const SIGNAL = ['', 'Weak', 'Good', 'Strong'];

export function OwnSensorDetails({ sensor }: { sensor: FieldSensor }) {
  const { c, layout, now } = useField();
  const off = c.sensorsOff.includes(sensor.id);
  const broken = c.troubles.some((t) => t.target === sensor.id);
  const silent = unheard(c, sensor.id);
  const made = usePlatformStore((s) => s.telemetry?.powerKw);
  // Power belongs to the sun, so it follows the time of the 3D view.
  const value = sensor.id === OWN_SENSORS.power && made !== undefined ? made : valueAt(sensor, lastSent(c, sensor.id, now), c, layout);
  return (
    <>
      {broken ? <SensorTrouble id={sensor.id} /> : <StatusLine status={off ? 'offline' : 'nominal'}>{off ? 'Turned off on the Control page.' : 'Working normally.'}</StatusLine>}
      <Readings
        rows={[
          ...(silent ? [] : [['Reading', `${value.toFixed(sensor.digits)} ${sensor.unit}`] as [string, string]]),
          ['Power', sensor.battery === null ? 'From the cable' : `Battery ${sensor.battery}%`],
          ['Signal', SIGNAL[sensor.signal]],
        ]}
      />
      {!broken && <p className="text-sm text-slate"><span>Without it: </span><span>{needsSensor(sensor)}</span></p>}
      <button type="button" onClick={() => openControl('sensors')} className={`w-full ${quietButton}`}>Open its history</button>
      <TestNote />
    </>
  );
}

export function CameraDetails({ cam }: { cam: Cam }) {
  const { c, layout, now } = useField();
  const doing = useMemo(() => aimsAt(c, layout, Date.parse(now))[cam.id]?.on, [c, layout, now, cam.id]);
  const on = camOn(c, cam);
  return (
    <>
      <CamPicture cam={cam} on={on} night={false} every={1} />
      <p className={doing ? 'font-medium text-sun' : 'text-slate'}>{!on ? 'This camera is turned off.' : (doing?.text ?? 'Looks where it was put')}</p>
      <Readings rows={[['Height', `${cam.height.toFixed(1)} m`]]} />
      <button type="button" onClick={() => openControl('cameras')} className={`w-full ${quietButton}`}>Open all cameras</button>
      <p className="text-sm text-slate">The picture is drawn from the 3D field. No real camera is connected.</p>
    </>
  );
}

export function TroubleDetails({ id }: { id: string }) {
  const field = useField();
  const trouble = field.c.troubles.find((t) => t.id === id);
  if (!trouble) return <p>This problem is fixed.</p>;
  return (
    <>
      <TroubleCard trouble={trouble} {...field} inField />
      <p className="text-sm text-slate">Test mode: someone placed this problem to try it.</p>
    </>
  );
}

export function MachineReadings({ id }: { id: MachineId }) {
  const { c, layout, now } = useField();
  const viewTime = usePlatformStore((s) => s.activeDateTime);
  const w = useMemo(() => {
    const setup = setupOf(layout.site.id);
    return wiringOf(viewTime, now, c, layout, setup, chargeAt(now, c, layout, setup));
  }, [viewTime, now, c, layout]);
  const kw = (n: number) => `${Math.abs(n).toFixed(1)} kW`;
  const rows: Partial<Record<MachineId, [string, string][]>> = {
    cabin: [['Power coming in', kw(w.flow.made)], ['Inverters', `${w.inverters.count} × ${w.inverters.size} kW`]],
    battery: w.room > 0 ? [[w.flow.battery < 0 ? 'Gives' : 'Takes', kw(w.flow.battery)]] : [['Size', 'None planned']],
    box: [['Sensors and machines need', kw(w.flow.need)]],
    transformer: [['Power through it', kw(w.grid.kw)]],
    pole: [[w.grid.kw < 0 ? 'Bought' : 'Sold', kw(w.grid.kw)]],
    pump: [['Water', `${Math.round(w.water.flow)} L/min`], ['Pressure', `${w.water.pressure.toFixed(1)} bar`], ['Power', kw(w.pump.kw)]],
  };
  return (
    <>
      <p>{MACHINES[id].does}</p>
      {rows[id] && <Readings rows={rows[id]} />}
      {layout.rows.length > 0 && <button type="button" onClick={() => openControl('wiring')} className={`w-full ${quietButton}`}>See the wiring plan</button>}
      <TestNote />
    </>
  );
}

/** Name for the head of the details panel, and what goes below it. */
export function machinePart(type: string, id: string | null, c: ReturnType<typeof useControls>, layout: ReturnType<typeof useField>['layout']) {
  if (type === 'camera') {
    const cam = camsOf(c, layout).find((x) => x.id === id);
    return cam && { name: cam.name, body: <CameraDetails cam={cam} /> };
  }
  if (type === 'trouble') return c.troubles.some((t) => t.id === id) ? { name: 'Problem', body: <TroubleDetails id={id!} /> } : undefined;
  if (type === 'machine') return { name: MACHINES[id as MachineId].name, body: <MachineReadings id={id as MachineId} /> };
  if (type === 'sensor') {
    const own = sensorsOf(layout).find((s) => s.id === id && s.id.startsWith('#'));
    return own && { name: own.name, body: <OwnSensorDetails sensor={own} /> };
  }
  return undefined;
}

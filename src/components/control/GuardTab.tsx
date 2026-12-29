import { useState } from 'react';
import { lightsOn } from '../../data/control';
import { isPin } from '../../data/pin';
import { lock, openControl, send, setPin, useControlStore, useLocked } from '../../store/useControlStore';
import { usePlatformStore } from '../../store/usePlatformStore';
import type { TabProps } from '../Control';
import { SureButton, Switch, whenIn } from '../ControlParts';
import { Section } from '../PageFrame';
import { Choices, inputBox, mainButton, quietButton } from '../Readings';

function Lights({ c, layout, now }: TabProps) {
  const lit = lightsOn(c, now, layout);
  return (
    <Section title="Field lights">
      <p className={`text-xl font-medium ${lit ? 'text-sun' : ''}`} aria-live="polite">{lit ? 'On' : 'Off'}</p>
      <Choices
        label="Field lights"
        value={c.lights}
        options={[
          { value: 'on', label: 'On' },
          { value: 'off', label: 'Off' },
          { value: 'dark', label: 'When it is dark' },
        ]}
        onChange={(lights) => send({ do: 'set', change: { lights } })}
      />
      <p className="text-sm text-slate">Light at night draws insects to the crops, so keep it short near the beds.</p>
    </Section>
  );
}

function Cameras({ c }: TabProps) {
  const openTool = usePlatformStore((s) => s.openTool);
  return (
    <Section title="Cameras">
      <Switch label="Entry camera" note="Warns when a person or an animal comes in." on={c.watch} onChange={(watch) => send({ do: 'set', change: { watch } })} />
      <Switch label="Field cameras" note="Look over the rows and the beds." on={c.fieldCam} onChange={(fieldCam) => send({ do: 'set', change: { fieldCam } })} />
      <Switch label="Pump camera" note="Looks at the pump and the water tank." on={c.pumpCam} onChange={(pumpCam) => send({ do: 'set', change: { pumpCam } })} />
      <div className="flex flex-wrap gap-2">
        <button type="button" onClick={() => openControl('cameras')} className={mainButton}>See the pictures</button>
        <button type="button" onClick={() => openTool('pests')} className={quietButton}>See the alarms on the Pests page</button>
      </div>
      <p className="text-sm text-slate">No real camera is connected, so the pictures are drawn from the 3D field. Tell people who work there that cameras are watching.</p>
    </Section>
  );
}

function Gate({ c }: TabProps) {
  return (
    <Section title="Gate and siren">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className={`text-xl font-medium ${c.gateOpen ? 'text-alert' : ''}`} aria-live="polite">{c.gateOpen ? 'Gate is unlocked' : 'Gate is locked'}</p>
        <button type="button" onClick={() => send({ do: 'gate', open: !c.gateOpen })} className={mainButton}>{c.gateOpen ? 'Lock the gate' : 'Unlock the gate'}</button>
      </div>
      <Switch label="Lock by itself when it gets dark" on={c.gateNight} onChange={(gateNight) => send({ do: 'set', change: { gateNight } })} />
      <div className="flex flex-wrap items-center justify-between gap-3 border-t border-line pt-3">
        <p aria-live="polite">{c.siren ? <span className="font-medium text-alert">The siren is sounding</span> : 'The siren is quiet'}</p>
        <button type="button" disabled={!!c.stopped} onClick={() => send({ do: 'siren', on: !c.siren })} className={quietButton}>{c.siren ? 'Stop the siren' : 'Sound the siren'}</button>
      </div>
      <Switch
        label="Siren when an animal comes in"
        note={c.watch ? 'Half a minute, then it stops by itself.' : 'Needs the entry camera, which is off.'}
        on={c.sirenAuto}
        onChange={(sirenAuto) => send({ do: 'set', change: { sirenAuto } })}
      />
      <p className="text-sm text-slate">People must be able to get out of a locked gate without a key.</p>
    </Section>
  );
}

function PinBox({ now, layout }: TabProps) {
  const pinned = useControlStore((s) => s.pinned);
  const openUntil = useControlStore((s) => s.openUntil);
  const locked = useLocked();
  const [pin, setText] = useState('');
  const [again, setAgain] = useState('');
  const [failed, setFailed] = useState(false);
  const fits = isPin(pin) && pin === again;
  const box = `mt-1 block w-32 px-2 py-1 font-mono text-ink ${inputBox}`;
  return (
    <Section title="PIN lock" note="The big switches ask for a PIN first. It counts for all your fields in this browser.">
      {pinned ? (
        <>
          <p className="text-xl font-medium" aria-live="polite">{locked ? 'Locked: worker' : 'Open: owner'}</p>
          {!locked && (
            <>
              <p className="text-slate">{`Locks again by itself: ${whenIn(new Date(openUntil).toISOString(), now, layout.site.timeZone)}`}</p>
              <div className="flex flex-wrap gap-2">
                <button type="button" onClick={lock} className={mainButton}>Lock now</button>
                <SureButton label="Remove the PIN" question="Let everyone use all switches?" yes="Yes, remove it" onYes={() => void setPin(null)} />
              </div>
            </>
          )}
          {locked && <p className="text-slate">Press any big switch, and it asks for the PIN.</p>}
        </>
      ) : (
        <form
          className="flex flex-wrap items-end gap-3"
          onSubmit={async (e) => {
            e.preventDefault();
            if (!fits) return;
            setFailed(!(await setPin(pin)));
            setText('');
            setAgain('');
          }}
        >
          <label className="text-sm text-slate">
            New PIN, 4 to 8 digits
            <input type="password" inputMode="numeric" autoComplete="new-password" value={pin} onChange={(e) => setText(e.target.value)} className={box} />
          </label>
          <label className="text-sm text-slate">
            The same PIN again
            <input type="password" inputMode="numeric" autoComplete="new-password" value={again} onChange={(e) => setAgain(e.target.value)} className={box} />
          </label>
          <button type="submit" disabled={!fits} className={mainButton}>Set the PIN</button>
          {again.length >= 4 && pin !== again && <p className="w-full text-alert">The two PINs are not the same.</p>}
          {failed && <p className="w-full text-alert">This browser did not save the PIN.</p>}
        </form>
      )}
      <div className="grid gap-3 border-t border-line pt-3 text-sm sm:grid-cols-2">
        <div>
          <p className="font-medium">Without the PIN</p>
          <p className="text-slate">Emergency stop, pump, valves, washing, lights, siren, pulling data.</p>
        </div>
        <div>
          <p className="font-medium">Only with the PIN</p>
          <p className="text-slate">Solar, panel tilt, modes, sensors, gate, cameras, times, rules and all settings.</p>
        </div>
      </div>
      <p className="text-sm text-slate">
        This is a light lock against wrong presses. Someone who knows computers can get past it, so it does not replace a login. If you forget the PIN, save a backup file, clear the data of this website in the browser, and open the backup again.
      </p>
    </Section>
  );
}

export function GuardTab(props: TabProps) {
  return (
    <div className="grid items-start gap-4 lg:grid-cols-2">
      <div className="grid min-w-0 gap-4">
        <Lights {...props} />
        <Cameras {...props} />
      </div>
      <div className="grid min-w-0 gap-4">
        <Gate {...props} />
        <PinBox {...props} />
      </div>
    </div>
  );
}

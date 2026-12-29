import { useState } from 'react';
import { PIN_MINUTES } from '../../data/pin';
import { dropWaiting, unlock, useControlStore } from '../../store/useControlStore';
import { inputBox, mainButton, quietButton } from '../Readings';
import { Window } from '../ShareDialogs';

/** After this many wrong PINs in a row, each next try has to wait. */
const FREE_TRIES = 5;
const WAIT = 30_000;
let wrong = 0;
let waitUntil = 0;

function Ask() {
  const [pin, setPin] = useState('');
  const [problem, setProblem] = useState('');
  const [busy, setBusy] = useState(false);
  return (
    <Window title="This switch needs the PIN" onClose={dropWaiting}>
      <form
        className="space-y-3"
        onSubmit={async (e) => {
          e.preventDefault();
          if (Date.now() < waitUntil) {
            setProblem('Too many wrong PINs. Wait half a minute.');
            return;
          }
          setBusy(true);
          const right = await unlock(pin);
          setBusy(false);
          if (right) {
            wrong = 0;
            return;
          }
          wrong++;
          if (wrong >= FREE_TRIES) waitUntil = Date.now() + WAIT;
          setProblem('That is not the PIN.');
          setPin('');
        }}
      >
        <label className="block text-sm text-slate">
          PIN
          <input
            type="password"
            inputMode="numeric"
            autoComplete="off"
            autoFocus
            value={pin}
            onChange={(e) => setPin(e.target.value)}
            className={`mt-1 block w-40 px-2 py-1.5 font-mono text-lg text-ink ${inputBox}`}
          />
        </label>
        {problem && <p className="text-alert" role="alert">{problem}</p>}
        <p className="text-sm text-slate">Then the big switches stay open for {PIN_MINUTES} minutes. The emergency stop never needs a PIN.</p>
        <div className="flex flex-wrap gap-2">
          <button type="submit" disabled={busy || !pin} className={mainButton}>Continue</button>
          <button type="button" onClick={dropWaiting} className={quietButton}>Do not change it</button>
        </div>
      </form>
    </Window>
  );
}

/** Opens when a big switch is pressed while the PIN lock is on. */
export function PinDialog() {
  const waiting = useControlStore((s) => s.waiting !== null);
  return waiting ? <Ask /> : null;
}

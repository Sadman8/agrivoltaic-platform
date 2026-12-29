import { useState } from 'react';
import { MOST_FLOORS, setFloors } from '../data/houseFloors';
import { floorsIn, type HouseOnMap } from '../maps/EarthMap';
import { inputBox, mainButton, quietButton } from './Readings';

/** Lets someone who knows a building say how many floors it has. */
export function HouseFloors({ house, onSaved, onClose }: { house: HouseOnMap; onSaved: () => void; onClose: () => void }) {
  const now = floorsIn(house.height);
  const [text, setText] = useState(String(house.counted ?? now));
  const [failed, setFailed] = useState(false);
  const save = (count: number | null) => {
    if (setFloors(house.name, count)) onSaved();
    else setFailed(true);
  };
  const floors = now === 1 ? '1 floor' : `${now} floors`;
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        save(Number(text));
      }}
      className="space-y-3"
    >
      <div>
        <h2 className="text-base font-semibold">This building</h2>
        <p className="text-slate">
          {house.counted
            ? `You counted ${floors}, about ${Math.round(house.height)} m high.`
            : house.measured
              ? `The map says ${Math.round(house.height)} m high, about ${floors}.`
              : `We guess ${floors}, about ${Math.round(house.height)} m high.`}
        </p>
      </div>
      <label className="block">
        <span className="text-sm text-slate">How many floors does it really have?</span>
        <input
          required
          autoFocus
          type="number"
          min={1}
          max={MOST_FLOORS}
          step={1}
          value={text}
          onChange={(e) => setText(e.target.value)}
          className={`mt-1 w-full px-2.5 py-2 ${inputBox}`}
        />
      </label>
      <p className="text-sm text-slate">
        The 3D view and the shade on your field use this number. It is kept in this browser.
      </p>
      {failed && <p role="status" className="text-sm text-alert">Your browser did not keep the number.</p>}
      <div className="flex flex-wrap gap-2">
        <button type="submit" className={`flex-1 ${mainButton}`}>Save floors</button>
        {house.counted && (
          <button type="button" onClick={() => save(null)} className={quietButton}>Use the guess</button>
        )}
        <button type="button" onClick={onClose} className={quietButton}>Cancel</button>
      </div>
    </form>
  );
}

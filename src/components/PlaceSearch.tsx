import { Search } from 'lucide-react';
import { useId, useState, type KeyboardEvent } from 'react';
import { findPlaces, type Bangladesh, type NamedPlace } from '../data/bangladesh';
import { inputBox } from './Readings';

/** Finds a district or upazila while someone types. Arrow keys and Enter work too. */
export function PlaceSearch({ country, onPick }: { country: Bangladesh | null; onPick: (place: NamedPlace) => void }) {
  const [text, setText] = useState('');
  const [open, setOpen] = useState(false);
  const [at, setAt] = useState(0);
  const id = useId();
  const found = country && open ? findPlaces(country, text) : [];

  const pick = (place: NamedPlace) => {
    setText(place.key);
    setOpen(false);
    onPick(place);
  };

  const onKey = (e: KeyboardEvent) => {
    if (e.key === 'Escape' && open && text) {
      // Closes the list first; the page stays.
      e.stopPropagation();
      e.nativeEvent.stopImmediatePropagation();
      setOpen(false);
      return;
    }
    if (!found.length) return;
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      setAt((i) => (i + (e.key === 'ArrowDown' ? 1 : found.length - 1)) % found.length);
    } else if (e.key === 'Enter') {
      e.preventDefault();
      pick(found[Math.min(at, found.length - 1)]);
    }
  };

  return (
    <div className="relative">
      <label className="block">
        <span className="text-sm text-slate">District or upazila</span>
        <span className="relative mt-1 block">
          <Search className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-slate" aria-hidden="true" />
          <input
            type="text"
            role="combobox"
            autoComplete="off"
            spellCheck={false}
            aria-expanded={found.length > 0}
            aria-controls={id}
            aria-activedescendant={found.length ? `${id}-${Math.min(at, found.length - 1)}` : undefined}
            placeholder="For example Savar"
            value={text}
            onChange={(e) => {
              setText(e.target.value);
              setAt(0);
              setOpen(true);
            }}
            onFocus={(e) => e.target.select()}
            onBlur={() => setOpen(false)}
            onKeyDown={onKey}
            className={`w-full py-2 pr-2.5 pl-8.5 ${inputBox}`}
          />
        </span>
      </label>
      {open && text.trim() !== '' && country && (
        <ul
          id={id}
          role="listbox"
          aria-label="Places"
          className="absolute inset-x-0 top-full z-10 mt-1 max-h-72 overflow-y-auto rounded-md border border-edge bg-raise p-1 shadow-panel"
        >
          {found.map((p, i) => (
            <li
              key={p.key}
              id={`${id}-${i}`}
              role="option"
              aria-selected={i === at}
              // The text box keeps the focus, so its list is still there when the click arrives.
              onMouseDown={(e) => e.preventDefault()}
              onMouseEnter={() => setAt(i)}
              onClick={() => pick(p)}
              className={`cursor-pointer rounded px-2.5 py-1.5 ${i === at ? 'bg-accent/15 text-accent' : ''}`}
            >
              {p.name}
              <span className="text-slate">{p.district ? `, ${p.district}` : ' district'}</span>
            </li>
          ))}
          {!found.length && (
            <li className="px-2.5 py-1.5 text-slate">No district or upazila with this name. Try another spelling.</li>
          )}
        </ul>
      )}
    </div>
  );
}

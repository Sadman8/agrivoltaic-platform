import { X } from 'lucide-react';
import { CROP_KINDS, CROPS } from '../data/crops';
import { spotOf } from '../data/cropLight';
import { formatDayShort, growSeason, yearlyDay } from '../data/growthModel';
import { MOST_LATER, turnsOf } from '../data/turns';
import type { CropKind, CropZone, SiteLayout } from '../types/platform';
import { inputBox, quietButton } from './Readings';

/** Chooses the crops that follow in the same beds, and says when each of them grows. */
export function LaterCrops({ value, zone, layout, onChange }: {
  value: CropKind[];
  /** The beds as they are planned now; undefined while the field is not finished. */
  zone?: CropZone;
  layout: SiteLayout | null;
  onChange: (crops: CropKind[]) => void;
}) {
  const turns = zone ? turnsOf(zone) : [];
  const missing = zone?.noRoom ?? [];
  return (
    <div className="space-y-2">
      {value.map((crop, i) => (
        <div key={i} className="flex items-center gap-2">
          <span className="shrink-0 text-slate">Then</span>
          <select
            aria-label={`Crop ${i + 2} of the year`}
            value={crop}
            onChange={(e) => onChange(value.map((c, j) => (j === i ? (e.target.value as CropKind) : c)))}
            className={`min-w-0 flex-1 px-2 py-1.5 ${inputBox}`}
          >
            {CROP_KINDS.map((k) => <option key={k} value={k}>{CROPS[k].crop}</option>)}
          </select>
          <button
            type="button"
            aria-label={`Remove crop ${i + 2} of the year`}
            onClick={() => onChange(value.filter((_, j) => j !== i))}
            className="grid size-8 shrink-0 place-items-center rounded text-slate hover:bg-mist hover:text-ink"
          >
            <X className="size-4" aria-hidden="true" />
          </button>
        </div>
      ))}
      {turns.length > 1 && layout && (
        <ol className="text-sm text-slate">
          {turns.map((t) => {
            const { planted, ready } = growSeason(t.plant, spotOf(layout, t), yearlyDay(t.planted, 2026));
            return (
              <li key={t.turn}>
                {t.crop}: {formatDayShort(planted)} to {ready === null ? 'never ripe' : formatDayShort(ready)}
              </li>
            );
          })}
        </ol>
      )}
      {missing.length > 0 && (
        <p role="status" className="text-sm text-alert">
          No good time is left in the year for {missing.map((k) => CROPS[k].crop.toLowerCase()).join(' and ')}. Choose a
          faster crop, or another planting day for the first one.
        </p>
      )}
      {value.length < MOST_LATER && (
        <button type="button" onClick={() => onChange([...value, value.length ? 'spinach' : 'potato'])} className={quietButton}>
          Grow another crop after it
        </button>
      )}
    </div>
  );
}

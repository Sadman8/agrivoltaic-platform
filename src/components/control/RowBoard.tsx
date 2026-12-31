import { baysOff, dead, holdOf, holdText, rowOff, turns, washing, type Controls } from '../../data/control';
import { slabBounds } from '../../geo/rowShape';
import type { PanelRow, SiteLayout } from '../../types/platform';
import { quietButton } from '../Readings';

type State = 'on' | 'held' | 'part' | 'off' | 'wet' | 'dead';

const LOOKS: Record<State, { fill: string; label: string }> = {
  on: { fill: 'bg-chart', label: 'On' },
  held: { fill: 'bg-chart-pick', label: 'Held at an angle' },
  part: { fill: 'row-part', label: 'Partly off' },
  off: { fill: 'bg-well ring-2 ring-alert ring-inset', label: 'Off' },
  wet: { fill: 'row-wet', label: 'Being washed' },
  dead: { fill: 'row-dead', label: 'Broken cable or fuse' },
};

const stateOf = (c: Controls, row: PanelRow): State =>
  dead(c, row.id) ? 'dead' : washing(c, row.id) ? 'wet' : rowOff(c, row.id) ? 'off' : baysOff(c, row).length ? 'part' : turns(row) && holdOf(c, row.id) !== null ? 'held' : 'on';

/** The field from above. Every bar is a panel row that can be chosen. */
export function RowBoard(props: { c: Controls; layout: SiteLayout; chosen: string[]; onChoose: (rows: string[]) => void }) {
  const { c, layout, chosen, onChoose } = props;
  const { rows, tracker } = layout;
  const half = Math.max(tracker.width / 2, 1);
  const west = Math.min(...rows.map((r) => slabBounds(r, half * 2).minX));
  const east = Math.max(...rows.map((r) => slabBounds(r, half * 2).maxX));
  const north = Math.min(...rows.map((r) => slabBounds(r, half * 2).minZ));
  const south = Math.max(...rows.map((r) => slabBounds(r, half * 2).maxZ));
  const [w, h] = [Math.max(east - west, 10), Math.max(south - north, 10)];
  const states = new Set(rows.map((r) => stateOf(c, r)));
  const side = (letter: string) => rows.filter((r) => r.id.startsWith(`${letter}-`)).map((r) => r.id);
  const [n, s] = [side('N'), side('S')];
  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center gap-2">
        <button type="button" onClick={() => onChoose(rows.map((r) => r.id))} className={quietButton}>All rows</button>
        {n.length > 0 && s.length > 0 && (
          <>
            <button type="button" onClick={() => onChoose(n)} className={quietButton}>North side</button>
            <button type="button" onClick={() => onChoose(s)} className={quietButton}>South side</button>
          </>
        )}
        <button type="button" disabled={!chosen.length} onClick={() => onChoose([])} className={quietButton}>None</button>
      </div>
      <p className="text-sm text-slate">The field from above, north at the top. Press the rows you want to change.</p>
      <div
        role="group"
        aria-label="Panel rows"
        className="relative w-full rounded-md bg-well"
        style={{ aspectRatio: `${w + 6} / ${h + 6}`, maxWidth: `${Math.max(12, (24 * (w + 6)) / (h + 6))}rem` }}
      >
        <div className="absolute inset-2">
          {rows.map((r) => {
            const picked = chosen.includes(r.id);
            const state = stateOf(c, r);
            const tilt = turns(r) ? `panels ${holdText(holdOf(c, r.id), r.turn)}` : 'fixed';
            return (
              <button
                key={r.id}
                type="button"
                aria-pressed={picked}
                aria-label={`Row ${r.id}: ${LOOKS[state].label.toLowerCase()}, ${tilt}`}
                title={`Row ${r.id}: ${LOOKS[state].label.toLowerCase()}, ${tilt}`}
                onClick={() => onChoose(picked ? chosen.filter((id) => id !== r.id) : [...chosen, r.id])}
                className="group absolute grid"
                style={{
                  left: `${((r.center.x - tracker.width / 2 - west) / w) * 100}%`,
                  top: `${((r.center.z - r.length / 2 - north) / h) * 100}%`,
                  width: `${(tracker.width / w) * 100}%`,
                  height: `${(r.length / h) * 100}%`,
                  transform: r.turn ? `rotate(${r.turn}deg)` : undefined,
                }}
              >
                <span className={`rounded-[2px] ${LOOKS[state].fill} ${picked ? 'outline-2 outline-offset-2 outline-ink' : 'group-hover:brightness-125'}`} />
              </button>
            );
          })}
        </div>
      </div>
      <ul className="flex flex-wrap gap-x-4 gap-y-1 text-sm text-slate">
        {(Object.keys(LOOKS) as State[]).filter((k) => states.has(k)).map((k) => (
          <li key={k} className="flex items-center gap-1.5">
            <span aria-hidden="true" className={`h-3.5 w-2 rounded-[2px] ${LOOKS[k].fill}`} />
            {LOOKS[k].label}
          </li>
        ))}
      </ul>
    </div>
  );
}

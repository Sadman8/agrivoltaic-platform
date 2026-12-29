import { useEffect, useState } from 'react';
import { KINDS, PANEL_KINDS, PANEL_SIZES, panelOf, SIZES, USUAL_PANEL, usualWatts, wattRange, wattsOf } from '../data/panelTypes';
import { usePlatformStore } from '../store/usePlatformStore';
import type { PanelChoice, PanelKind, PanelSize } from '../types/platform';
import { inputBox } from './Readings';

/** Which panels stand on the field. Everything that depends on them changes at once. */
export function PanelType() {
  const tracker = usePlatformStore((s) => s.layout.tracker);
  const rows = usePlatformStore((s) => s.layout.rows.length);
  const setPanel = usePlatformStore((s) => s.setPanel);
  const [lost, setLost] = useState(0);
  const panel = panelOf(tracker);
  const watts = wattsOf(panel);
  const [low, high] = wattRange(panel);
  const [text, setText] = useState(String(watts));
  useEffect(() => setText(String(watts)), [watts]);

  const change = (next: PanelChoice, key?: string) => {
    const usual = next.size === USUAL_PANEL.size && next.kind === USUAL_PANEL.kind && next.watts === undefined;
    setPanel(usual ? undefined : next, key);
    setLost(rows - usePlatformStore.getState().layout.rows.length);
  };
  const row = 'flex items-center justify-between gap-3';
  const select = `min-w-0 max-w-[60%] px-2 py-1.5 ${inputBox}`;
  const n = Number(text);
  const wrong = !(n >= low && n <= high);

  return (
    <fieldset className="space-y-2 border-b border-line pb-3">
      <legend className="float-left mb-2 w-full font-medium">Kind of panel</legend>
      <label className={`clear-both ${row}`}>
        <span className="text-slate">Type</span>
        <select value={panel.kind} onChange={(e) => change({ size: panel.size, kind: e.target.value as PanelKind })} className={select}>
          {PANEL_KINDS.map((k) => <option key={k} value={k}>{KINDS[k].label}</option>)}
        </select>
      </label>
      <label className={row}>
        <span className="text-slate">Size</span>
        <select value={panel.size} onChange={(e) => change({ kind: panel.kind, size: e.target.value as PanelSize })} className={select}>
          {PANEL_SIZES.map((k) => <option key={k} value={k}>{SIZES[k].label}</option>)}
        </select>
      </label>
      <label className={row}>
        <span className="text-slate">Power of one panel, W</span>
        <input
          type="number"
          min={low}
          max={high}
          step={5}
          value={text}
          onChange={(e) => {
            setText(e.target.value);
            const v = Number(e.target.value);
            if (v >= low && v <= high) change({ ...panel, watts: v === usualWatts(panel) ? undefined : v }, 'watts');
          }}
          onBlur={() => setText(String(watts))}
          className={`w-24 px-2 py-1.5 text-right font-mono text-sm ${inputBox}`}
        />
      </label>
      {wrong && <p role="status" className="text-sm text-alert">Between {low} and {high} W for this size.</p>}
      <p className="text-sm text-slate">{KINDS[panel.kind].text}</p>
      {lost > 0 && (
        <p role="status" className="text-sm text-alert">
          {lost === 1 ? 'One row had' : `${lost} rows had`} no room with these wider panels and went away. Undo brings them back.
        </p>
      )}
    </fieldset>
  );
}

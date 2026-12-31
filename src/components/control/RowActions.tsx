import { useState } from 'react';
import { holdOf, holdText, rowOff, rowsText, sameTurn, turns, washing, type Controls } from '../../data/control';
import { facing } from '../../geo/rowShape';
import { send } from '../../store/useControlStore';
import type { SiteLayout } from '../../types/platform';
import { Choices, quietButton, Slider } from '../Readings';

/** What the chosen rows do now; undefined when they differ. */
function sameHold(c: Controls, rows: string[]): number | null | undefined {
  const [first] = rows;
  const hold = first === undefined ? undefined : holdOf(c, first);
  return rows.every((id) => holdOf(c, id) === hold) ? hold : undefined;
}

/** Switches, tilts and washes the chosen rows together. */
export function RowActions({ c, layout, rows, onNone }: { c: Controls; layout: SiteLayout; rows: string[]; onNone?: () => void }) {
  const able = layout.rows.filter((r) => rows.includes(r.id) && turns(r)).map((r) => r.id);
  const hold = sameHold(c, able);
  const [angle, setAngle] = useState(30);
  const most = layout.tracker.maxTiltDeg;
  const mode = hold === undefined ? 'mixed' : hold === null ? 'sun' : hold === 0 ? 'flat' : 'angle';
  const turn = (to: number | null) => send({ do: 'hold', hold: to, rows: able });
  const offNow = rows.filter((id) => rowOff(c, id)).length;
  const way = sameTurn(layout.rows.filter((r) => able.includes(r.id)));
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <p className="mr-auto font-medium" aria-live="polite">{rowsText(rows, layout)}</p>
        <button type="button" disabled={!!c.stopped || !offNow || !!c.wash} onClick={() => send({ do: 'solar', on: true, rows })} className={quietButton}>Turn on</button>
        <button type="button" disabled={offNow === rows.length} onClick={() => send({ do: 'solar', on: false, rows })} className={quietButton}>Turn off</button>
        <button type="button" disabled={!!c.stopped || !!c.wash} onClick={() => send({ do: 'wash', on: true, rows })} className={quietButton}>
          {rows.some((id) => washing(c, id)) ? 'Being washed' : 'Wash'}
        </button>
        {onNone && <button type="button" onClick={onNone} className={quietButton}>None</button>}
      </div>
      {able.length === 0 ? (
        <p className="text-slate">These rows are fixed, so they cannot turn.</p>
      ) : (
        <>
          <p className="text-slate">{hold === undefined ? 'The chosen rows stand at different angles.' : `Panels ${holdText(hold, way)}`}</p>
          <Choices
            label="Panel tilt"
            value={mode as string}
            options={[
              { value: 'sun', label: 'Follow sun' },
              { value: 'flat', label: 'Lie flat' },
              { value: 'angle', label: 'Hold angle' },
            ]}
            onChange={(m) => turn(m === 'sun' ? null : m === 'flat' ? 0 : angle)}
          />
          {mode === 'angle' && (
            <Slider
              label="Angle"
              text={`${Math.abs(hold!)}°${way === null ? '' : ` ${facing(way, hold!)}`}`}
              value={hold!}
              min={-most}
              max={most}
              step={5}
              onChange={(v) => {
                // Zero is lying flat, which has its own button.
                const next = v === 0 ? (hold! > 0 ? -5 : 5) : v;
                setAngle(next);
                turn(next);
              }}
            />
          )}
          {c.stopped && <p className="text-alert">The emergency stop keeps the panels flat.</p>}
        </>
      )}
    </div>
  );
}

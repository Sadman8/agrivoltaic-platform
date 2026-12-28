import { useEffect, useRef, useState } from 'react';
import { DEMO_ID } from '../data/siteApi';
import { usePlatformStore } from '../store/usePlatformStore';
import type { FieldSpec } from '../types/platform';
import { FieldDialog } from './FieldDialog';

const DEMO_NAME = 'Vega demo field';

/** The field's name doubles as the menu for switching, adding and editing fields. */
export function FieldMenu() {
  const { layout, fields, fieldsNotSaved, openField } = usePlatformStore();
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState<FieldSpec | 'new' | null>(null);
  const box = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!open) return;
    const onPointer = (e: PointerEvent) => {
      if (!box.current?.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      setOpen(false);
      button.current?.focus();
    };
    window.addEventListener('pointerdown', onPointer);
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('pointerdown', onPointer);
      window.removeEventListener('keydown', onKey);
    };
  }, [open]);

  const show = (id: string) => {
    setOpen(false);
    if (id !== layout.site.id) openField(id);
  };
  const entries = [{ id: DEMO_ID, name: DEMO_NAME, spec: null }, ...fields.map((f) => ({ id: f.id, name: f.name, spec: f }))];

  return (
    <div ref={box} className="relative min-w-0">
      <h1 className="font-condensed text-xl font-semibold">
        <button
          ref={button}
          type="button"
          aria-expanded={open}
          aria-controls="field-menu"
          onClick={() => setOpen(!open)}
          className="-mx-2 flex max-w-[55vw] items-center gap-2 rounded px-2 py-1 hover:bg-mist"
        >
          <span className="truncate">{layout.site.name}</span>
          <svg viewBox="0 0 12 12" className={`size-3 shrink-0 ${open ? 'rotate-180' : ''}`} fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
            <path d="M2 4l4 4 4-4" />
          </svg>
          <span className="sr-only">, change field</span>
        </button>
      </h1>

      {open && (
        <div
          id="field-menu"
          className="absolute top-full left-0 z-30 mt-1 w-80 max-w-[calc(100vw-2rem)] rounded-md bg-paper shadow-panel"
        >
          <ul className="max-h-[50vh] overflow-y-auto p-1.5">
            {entries.map(({ id, name, spec }) => (
              <li key={id} className="flex items-stretch gap-1">
                <button
                  type="button"
                  aria-current={id === layout.site.id}
                  onClick={() => show(id)}
                  className={`min-w-0 flex-1 truncate rounded px-2.5 py-2 text-left ${
                    id === layout.site.id ? 'bg-ink font-medium text-white' : 'hover:bg-mist'
                  }`}
                >
                  {name}
                </button>
                {spec && (
                  <button
                    type="button"
                    onClick={() => {
                      setOpen(false);
                      setEditing(spec);
                    }}
                    className="rounded px-2.5 text-sm text-slate hover:bg-mist hover:text-ink"
                  >
                    Edit<span className="sr-only"> {name}</span>
                  </button>
                )}
              </li>
            ))}
          </ul>
          {fieldsNotSaved && (
            <p className="px-4 pb-2 text-sm text-alert">
              This browser did not save your fields. They will be gone when you close the page.
            </p>
          )}
          <div className="border-t border-line p-1.5">
            <button
              type="button"
              onClick={() => {
                setOpen(false);
                setEditing('new');
              }}
              className="w-full rounded px-2.5 py-2 text-left font-medium text-leaf hover:bg-mist"
            >
              Add a field
            </button>
          </div>
        </div>
      )}

      {editing && (
        <FieldDialog spec={editing === 'new' ? null : editing} onClose={() => setEditing(null)} />
      )}
    </div>
  );
}

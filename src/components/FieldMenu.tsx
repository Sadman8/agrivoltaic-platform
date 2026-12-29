import { Archive, ChevronDown, Download, Keyboard, Link, MapPinPlus } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { SAMPLES } from '../data/siteApi';
import { usePlatformStore } from '../store/usePlatformStore';
import type { FieldSpec } from '../types/platform';
import { BackupDialog } from './BackupDialog';
import { FieldDialog } from './FieldDialog';
import { InstallDialog } from './InstallDialog';
import { ShareDialog } from './ShareDialogs';

/** The field's name doubles as the menu for switching, adding and editing fields. */
export function FieldMenu() {
  const { layout, fields, notSaved, openField, openTool } = usePlatformStore();
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState<FieldSpec | 'new' | null>(null);
  const [sharing, setSharing] = useState<FieldSpec | null>(null);
  const [backup, setBackup] = useState(false);
  const [install, setInstall] = useState(false);
  const here = fields.find((f) => f.id === layout.site.id);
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
  const entries = [
    ...SAMPLES.map(({ id, name, place }) => ({ id, name, place, spec: null })),
    ...fields.map((f) => ({ id: f.id, name: f.name, place: '', spec: f })),
  ];

  return (
    <div ref={box} className="relative min-w-0">
      <h1 className="text-[0.9375rem] font-medium">
        <button
          ref={button}
          type="button"
          aria-expanded={open}
          aria-controls="field-menu"
          onClick={() => setOpen(!open)}
          className="flex max-w-full items-center gap-2 rounded-md border border-edge bg-well px-2.5 py-1 hover:border-accent"
        >
          <span className="truncate" translate={here ? 'no' : undefined}>{layout.site.name}</span>
          <ChevronDown className={`size-4 shrink-0 text-slate ${open ? 'rotate-180' : ''}`} aria-hidden="true" />
          <span className="sr-only">, change field</span>
        </button>
      </h1>

      {open && (
        <div
          id="field-menu"
          className="absolute top-full left-0 z-30 mt-1 w-80 max-w-[calc(100vw-4rem)] rounded-md border border-edge bg-paper shadow-panel"
        >
          <ul className="max-h-[50vh] overflow-y-auto p-1.5">
            {entries.map(({ id, name, place, spec }) => (
              <li key={id} className="flex items-stretch gap-1">
                <button
                  type="button"
                  aria-current={id === layout.site.id}
                  onClick={() => show(id)}
                  className={`min-w-0 flex-1 truncate rounded px-2.5 py-2 text-left ${
                    id === layout.site.id ? 'bg-accent/15 font-medium text-accent' : 'hover:bg-mist'
                  }`}
                >
                  <span translate={spec ? 'no' : undefined}>{name}</span>
                  {place && <span className="font-normal text-slate">, {place}</span>}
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
          {notSaved && (
            <p className="px-4 pb-2 text-sm text-alert">
              This browser did not save your last change. It will be gone when you close the page.
            </p>
          )}
          <div className="border-t border-line p-1.5">
            <button
              type="button"
              onClick={() => {
                setOpen(false);
                openTool('earth');
              }}
              className="flex w-full items-center gap-2 rounded px-2.5 py-2 text-left font-medium text-accent hover:bg-mist"
            >
              <MapPinPlus className="size-4" aria-hidden="true" />
              Add a field on the Earth map
            </button>
            <button
              type="button"
              onClick={() => {
                setOpen(false);
                setEditing('new');
              }}
              className="flex w-full items-center gap-2 rounded px-2.5 py-2 text-left hover:bg-mist"
            >
              <Keyboard className="size-4 text-slate" aria-hidden="true" />
              Type in where the field is
            </button>
            {here && (
              <button
                type="button"
                onClick={() => {
                  setOpen(false);
                  setSharing(here);
                }}
                className="flex w-full items-center gap-2 rounded px-2.5 py-2 text-left hover:bg-mist"
              >
                <Link className="size-4 text-slate" aria-hidden="true" />
                Share this field by link
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                setOpen(false);
                setBackup(true);
              }}
              className="flex w-full items-center gap-2 rounded px-2.5 py-2 text-left hover:bg-mist"
            >
              <Archive className="size-4 text-slate" aria-hidden="true" />
              Save or open a backup
            </button>
            <button
              type="button"
              onClick={() => {
                setOpen(false);
                setInstall(true);
              }}
              className="flex w-full items-center gap-2 rounded px-2.5 py-2 text-left hover:bg-mist"
            >
              <Download className="size-4 text-slate" aria-hidden="true" />
              Install the app
            </button>
          </div>
        </div>
      )}

      {install && <InstallDialog onClose={() => setInstall(false)} />}
      {backup && <BackupDialog onClose={() => setBackup(false)} />}
      {sharing && <ShareDialog spec={sharing} onClose={() => setSharing(null)} />}
      {editing && (
        <FieldDialog spec={editing === 'new' ? null : editing} onClose={() => setEditing(null)} />
      )}
    </div>
  );
}

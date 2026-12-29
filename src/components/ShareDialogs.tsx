import { useEffect, useRef, useState, type ReactNode } from 'react';
import { buildField } from '../data/fieldBuilder';
import { formatBigha } from '../data/landSize';
import { CROPS } from '../data/crops';
import { hasSharedField, linkFor, sharedField } from '../data/share';
import { areaOf } from '../geo/shapes';
import { usePlatformStore } from '../store/usePlatformStore';
import type { FieldSpec } from '../types/platform';
import { FieldPlan } from './FieldPlan';
import { inputBox, mainButton, quietButton } from './Readings';

export function Window({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  const box = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = box.current!;
    dialog.showModal();
    return () => dialog.close();
  }, []);
  return (
    <dialog
      ref={box}
      aria-labelledby="share-title"
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
      className="m-auto w-[min(30rem,calc(100vw-1.5rem))] rounded-md border border-edge bg-paper p-5 text-ink shadow-panel backdrop:bg-black/60"
    >
      <h2 id="share-title" className="text-lg font-semibold">{title}</h2>
      <div className="mt-2 space-y-3">{children}</div>
    </dialog>
  );
}

/** Gives out a field as a link. */
export function ShareDialog({ spec, onClose }: { spec: FieldSpec; onClose: () => void }) {
  const [link, setLink] = useState('');
  const [state, setState] = useState<'idle' | 'copied' | 'failed'>('idle');
  const text = useRef<HTMLInputElement>(null);
  useEffect(() => {
    linkFor(spec).then(setLink, () => setState('failed'));
  }, [spec]);
  const here = ['localhost', '127.0.0.1'].includes(location.hostname);
  return (
    <Window title="Share this field" onClose={onClose}>
      <p>Anyone with this link can open a copy of <strong className="font-medium" translate="no">{spec.name}</strong> and see exactly where the land is.</p>
      <input ref={text} readOnly aria-label="Link to the field" value={link} onFocus={(e) => e.target.select()} translate="no" className={`w-full px-2.5 py-2 font-mono text-sm ${inputBox}`} />
      {here && <p className="text-sun">This link only opens on this computer, because the app runs here. Share from the website instead.</p>}
      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          disabled={!link}
          className={mainButton}
          onClick={async () => {
            try {
              await navigator.clipboard.writeText(link);
              setState('copied');
            } catch {
              text.current?.select();
              setState('failed');
            }
          }}
        >
          Copy link
        </button>
        {'share' in navigator && (
          <button type="button" disabled={!link} onClick={() => void navigator.share({ title: spec.name, url: link }).catch(() => {})} className={quietButton}>Send…</button>
        )}
        <button type="button" onClick={onClose} className={`ml-auto ${quietButton}`}>Close</button>
      </div>
      <p role="status" className={state === 'failed' ? 'text-alert' : 'text-leaf'}>
        {state === 'copied' ? 'The link is copied.' : state === 'failed' ? 'The browser did not copy it. Select the link and copy it by hand.' : ''}
      </p>
      <p className="text-sm text-slate">
        The design is inside the link itself and is not kept on a server. Your prices, offers and work list are not in it. If you change the field later, share a new link.
      </p>
    </Window>
  );
}

/** Asks before a field from a link is added. */
export function SharedFieldDialog() {
  const [spec, setSpec] = useState<FieldSpec | 'broken' | null>(null);
  const saveField = usePlatformStore((s) => s.saveField);
  useEffect(() => {
    const look = () => {
      const { hash } = location;
      if (!hasSharedField(hash)) return;
      // The place should not stay in the address bar.
      history.replaceState(null, '', location.pathname + location.search);
      void sharedField(hash).then((field) => setSpec(field ?? 'broken'));
    };
    look();
    window.addEventListener('hashchange', look);
    return () => window.removeEventListener('hashchange', look);
  }, []);

  if (!spec) return null;
  const close = () => setSpec(null);
  if (spec === 'broken') {
    return (
      <Window title="This link does not work" onClose={close}>
        <p>It may have been cut off on the way. Ask for the link again and copy all of it.</p>
        <button type="button" onClick={close} className={mainButton}>Close</button>
      </Window>
    );
  }
  const layout = buildField(spec);
  return (
    <Window title="Someone shared a field with you" onClose={close}>
      <FieldPlan layout={layout} className="h-44 w-full" />
      <p>
        <strong className="font-medium" translate="no">{spec.name}</strong>, {formatBigha(areaOf(layout.site.outline))} with {layout.rows.length} panel rows.{' '}
        {[...new Set(spec.crops)].map((c) => CROPS[c].crop).join(', ')}.
      </p>
      <p className="text-sm text-slate">You get your own copy. Nothing you change goes back to the person who shared it.</p>
      <div className="flex gap-2">
        <button
          type="button"
          className={mainButton}
          onClick={() => {
            saveField(spec);
            close();
          }}
        >
          Add to my fields
        </button>
        <button type="button" onClick={close} className={quietButton}>No, thanks</button>
      </div>
    </Window>
  );
}

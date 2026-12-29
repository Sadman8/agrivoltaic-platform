import { useState } from 'react';
import { makeBackup, readBackup, restoreBackup, type Backup } from '../data/backup';
import { mainButton, quietButton } from './Readings';
import { Window } from './ShareDialogs';

const dayOf = (iso: string) => new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' });

/** Saves everything in one file, or puts such a file back. */
export function BackupDialog({ onClose }: { onClose: () => void }) {
  const [state, setState] = useState<'idle' | 'busy' | 'saved' | 'broken' | 'failed'>('idle');
  const [found, setFound] = useState<Backup | null>(null);

  const save = async () => {
    setState('busy');
    try {
      const url = URL.createObjectURL(await makeBackup());
      const link = document.createElement('a');
      link.href = url;
      link.download = `agrivoltaic-backup-${new Date().toISOString().slice(0, 10)}.json`;
      link.click();
      setTimeout(() => URL.revokeObjectURL(url), 30_000);
      setState('saved');
    } catch {
      setState('failed');
    }
  };
  const restore = async () => {
    if (!found) return;
    setState('busy');
    try {
      await restoreBackup(found);
      location.reload();
    } catch {
      setState('failed');
      setFound(null);
    }
  };

  if (found) {
    const { fields, customers, photos } = found.counts;
    return (
      <Window title="Use this backup?" onClose={() => setFound(null)}>
        <p>
          {found.made && <span>{`Made on ${dayOf(found.made)}. `}</span>}
          <span>{`Own fields: ${fields}. Customers: ${customers}. Photos: ${photos}.`}</span>
        </p>
        <p className="rounded-md border border-alert/50 bg-alert/10 px-3 py-2">
          It takes the place of everything the app keeps in this browser now. Save a backup of that first if you still need it.
        </p>
        <div className="flex flex-wrap gap-2">
          <button type="button" disabled={state === 'busy'} onClick={() => void restore()} className={mainButton}>Replace everything</button>
          <button type="button" disabled={state === 'busy'} onClick={() => setFound(null)} className={quietButton}>No, keep what is here</button>
        </div>
      </Window>
    );
  }
  return (
    <Window title="Backup" onClose={onClose}>
      <p>Saves your fields, designs, prices, offers, customers, work list and pest photos in one file. Open it here on another computer or phone.</p>
      <div className="flex flex-wrap items-center gap-2">
        <button type="button" disabled={state === 'busy'} onClick={() => void save()} className={mainButton}>Save a backup file</button>
        <label className={`${quietButton} cursor-pointer has-focus-visible:outline-2 has-focus-visible:outline-accent`}>
          Open a backup file
          <input
            type="file"
            accept=".json,application/json"
            className="sr-only"
            onChange={async (e) => {
              const file = e.target.files?.[0];
              e.target.value = '';
              if (!file) return;
              const backup = await readBackup(file);
              setState(backup ? 'idle' : 'broken');
              setFound(backup);
            }}
          />
        </label>
        <button type="button" onClick={onClose} className={`ml-auto ${quietButton}`}>Close</button>
      </div>
      <p role="status" className={state === 'broken' || state === 'failed' ? 'text-alert' : 'text-leaf'}>
        {state === 'saved' && 'The file is in your downloads.'}
        {state === 'broken' && 'This is not a backup file of this app.'}
        {state === 'failed' && 'That did not work, and nothing was changed. There may not be enough room in this browser.'}
      </p>
      <p className="text-sm text-slate">
        The file holds names, phone numbers and the places of your fields, and it is not locked. Keep it safe. A key for a photo map is left out.
      </p>
    </Window>
  );
}

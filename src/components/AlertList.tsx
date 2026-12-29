import { CircleAlert, Info, TriangleAlert, type LucideIcon } from 'lucide-react';
import { useState } from 'react';
import { LEVEL_NAMES, type Alert, type Level } from '../data/alerts';
import { openControl } from '../store/useControlStore';
import { usePlatformStore } from '../store/usePlatformStore';
import { quietButton } from './Readings';

const LOOKS: Record<Level, { Icon: LucideIcon; color: string }> = {
  urgent: { Icon: TriangleAlert, color: 'text-alert' },
  soon: { Icon: CircleAlert, color: 'text-sun' },
  later: { Icon: Info, color: 'text-slate' },
};
const FIRST = 6;

/** Everything that needs attention, with a button to go and look at it. */
export function AlertList({ alerts }: { alerts: Alert[] }) {
  const [all, setAll] = useState(false);
  const { selectEntity, focusSelection, openTool } = usePlatformStore.getState();
  if (!alerts.length) return <p>Nothing needs attention right now.</p>;
  const shown = all ? alerts : alerts.slice(0, FIRST);
  return (
    <>
      <ul className="divide-y divide-line">
        {shown.map((a) => {
          const { Icon, color } = LOOKS[a.level];
          return (
            <li key={a.id} className="flex flex-wrap items-start gap-x-3 gap-y-2 py-2.5 first:pt-0 last:pb-0">
              <Icon className={`mt-0.5 size-4.5 shrink-0 ${color}`} aria-hidden="true" />
              <div className="min-w-0 flex-1 basis-56">
                <p className="font-medium">
                  {a.title}
                  <span className={`ml-2 text-sm font-normal ${color}`}>{LEVEL_NAMES[a.level]}</span>
                </p>
                <p className="text-sm text-slate">{a.help}</p>
              </div>
              {a.at && (
                <button
                  type="button"
                  onClick={() => {
                    selectEntity(a.at!.type, a.at!.id, a.at!.panel);
                    focusSelection();
                  }}
                  className={quietButton}
                >
                  Show in the field
                </button>
              )}
              {a.at?.type === 'trouble' && (
                <button type="button" onClick={() => openControl('troubles')} className={quietButton}>How to repair it</button>
              )}
              {a.page && usePlatformStore.getState().tool !== a.page && (
                <button type="button" onClick={() => openTool(a.page!)} className={quietButton}>
                  Open pest watch
                </button>
              )}
            </li>
          );
        })}
      </ul>
      {alerts.length > FIRST && (
        <button type="button" onClick={() => setAll(!all)} className={quietButton}>
          {all ? 'Show fewer' : `Show all ${alerts.length}`}
        </button>
      )}
    </>
  );
}

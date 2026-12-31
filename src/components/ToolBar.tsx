import { Banknote, BookOpen, Bug, Columns2, Droplets, Earth, FileText, HandCoins, LayoutGrid, ListChecks, Package, PencilRuler, PlugZap, Redo2, Route, SlidersHorizontal, Sprout, Undo2, Users, type LucideIcon } from 'lucide-react';
import { useEffect } from 'react';
import { startTour } from './Tour';
import { useAlerts } from '../store/useControlStore';
import { isPage, usePlatformStore, type Tool } from '../store/usePlatformStore';

const TOOLS: { tool: Tool; label: string; Icon: LucideIcon }[] = [
  { tool: 'earth', label: 'Earth map', Icon: Earth },
  { tool: 'control', label: 'Control', Icon: SlidersHorizontal },
  { tool: 'pests', label: 'Pests', Icon: Bug },
  { tool: 'water', label: 'Water', Icon: Droplets },
  { tool: 'power', label: 'Own power', Icon: PlugZap },
  { tool: 'work', label: 'Work list', Icon: ListChecks },
  { tool: 'design', label: 'Design', Icon: PencilRuler },
  { tool: 'layout', label: 'Best layout', Icon: LayoutGrid },
  { tool: 'crops', label: 'Best crops', Icon: Sprout },
  { tool: 'money', label: 'Money', Icon: Banknote },
  { tool: 'parts', label: 'Parts list', Icon: Package },
  { tool: 'offer', label: 'Offer', Icon: HandCoins },
  { tool: 'customers', label: 'Customers', Icon: Users },
  { tool: 'report', label: 'Reports', Icon: FileText },
  { tool: 'compare', label: 'Compare', Icon: Columns2 },
  { tool: 'research', label: 'Research', Icon: BookOpen },
];

function StepButton(props: { label: string; keys: string; disabled: boolean; onClick: () => void; Icon: LucideIcon }) {
  return (
    <button
      type="button"
      aria-label={props.label}
      title={`${props.label} (${props.keys})`}
      disabled={props.disabled}
      onClick={props.onClick}
      className="grid size-8 place-items-center rounded-md text-slate hover:bg-mist hover:text-ink disabled:opacity-35 disabled:hover:bg-transparent"
    >
      <props.Icon className="size-4" aria-hidden="true" />
    </button>
  );
}

/** Undo and redo, with their keys. */
export function StepButtons() {
  const canUndo = usePlatformStore((s) => s.past.length > 0);
  const canRedo = usePlatformStore((s) => s.future.length > 0);
  const { undo, redo } = usePlatformStore.getState();

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!(e.ctrlKey || e.metaKey) || e.altKey) return;
      // A page covers the field; it should not change behind a reader's back.
      if (isPage(usePlatformStore.getState().tool)) return;
      // Text boxes have their own undo.
      const at = e.target as HTMLElement;
      if (at.closest?.('textarea, input:not([type=range], [type=checkbox], [type=radio]), dialog')) return;
      const key = e.key.toLowerCase();
      if (key !== 'z' && key !== 'y') return;
      e.preventDefault();
      if (key === 'y' || e.shiftKey) usePlatformStore.getState().redo();
      else usePlatformStore.getState().undo();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  return (
    <div className="flex shrink-0">
      <StepButton label="Undo" keys="Ctrl+Z" disabled={!canUndo} onClick={undo} Icon={Undo2} />
      <StepButton label="Redo" keys="Ctrl+Y" disabled={!canRedo} onClick={redo} Icon={Redo2} />
    </div>
  );
}

/** How many things need attention now or soon. */
function Badge() {
  const count = useAlerts().filter((a) => a.level !== 'later').length;
  if (!count) return null;
  return (
    <span className="absolute top-1 left-1/2 ml-1.5 min-w-4.5 rounded-full bg-alert px-1 text-center text-xs leading-4.5 font-semibold text-on-accent">
      {count}
      <span className="sr-only"> to look at</span>
    </span>
  );
}

/** The tools: a rail beside the field, or a bar above it on a phone. */
export function ToolRail() {
  const open = usePlatformStore((s) => s.tool);
  const openTool = usePlatformStore((s) => s.openTool);
  return (
    <nav
      aria-label="Tools"
      className="flex shrink-0 gap-1 overflow-x-auto border-b border-line bg-paper p-1 md:absolute md:top-3 md:right-3 md:w-20 md:flex-col md:gap-0 md:rounded-md md:border md:border-edge md:max-h-[calc(100%-2.75rem)] md:overflow-x-hidden md:overflow-y-auto md:shadow-panel"
    >
      {TOOLS.map(({ tool, label, Icon }) => (
        <button
          key={tool}
          type="button"
          data-tour={tool}
          aria-pressed={open === tool}
          onClick={() => openTool(open === tool ? null : tool)}
          className={`relative flex min-w-[4.4rem] flex-1 shrink-0 flex-col items-center gap-1 rounded px-1 py-1.5 text-xs whitespace-nowrap md:gap-0.5 md:py-1 md:min-w-0 md:flex-none ${
            open === tool ? 'bg-accent/15 font-medium text-accent' : 'text-slate hover:bg-mist hover:text-ink'
          }`}
        >
          <Icon className="size-4.5" strokeWidth={1.75} aria-hidden="true" />
          {label}
          {tool === 'control' && <Badge />}
        </button>
      ))}
      <button
        type="button"
        onClick={startTour}
        className="flex min-w-[4.4rem] flex-1 shrink-0 flex-col items-center gap-1 rounded px-1 py-1.5 text-xs whitespace-nowrap md:gap-0.5 md:py-1 text-slate hover:bg-mist hover:text-ink md:min-w-0 md:flex-none"
      >
        <Route className="size-4.5" strokeWidth={1.75} aria-hidden="true" />
        Tour
      </button>
    </nav>
  );
}

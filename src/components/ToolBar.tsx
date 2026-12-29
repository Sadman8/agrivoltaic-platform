import { Banknote, BookOpen, Columns2, FileText, LayoutGrid, Redo2, Undo2, type LucideIcon } from 'lucide-react';
import { useEffect } from 'react';
import { isPage, usePlatformStore, type Tool } from '../store/usePlatformStore';

const TOOLS: { tool: Tool; label: string; Icon: LucideIcon }[] = [
  { tool: 'layout', label: 'Best layout', Icon: LayoutGrid },
  { tool: 'money', label: 'Money', Icon: Banknote },
  { tool: 'compare', label: 'Compare', Icon: Columns2 },
  { tool: 'report', label: 'Report', Icon: FileText },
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

/** The planning tools: a rail beside the field, or a bar above it on a phone. */
export function ToolRail() {
  const open = usePlatformStore((s) => s.tool);
  const openTool = usePlatformStore((s) => s.openTool);
  return (
    <nav
      aria-label="Planning tools"
      className="flex shrink-0 gap-1 border-b border-line bg-paper p-1 md:absolute md:top-3 md:right-3 md:w-20 md:flex-col md:rounded-md md:border md:border-edge md:shadow-panel"
    >
      {TOOLS.map(({ tool, label, Icon }) => (
        <button
          key={tool}
          type="button"
          aria-pressed={open === tool}
          onClick={() => openTool(open === tool ? null : tool)}
          className={`flex flex-1 flex-col items-center gap-1 rounded px-1 py-1.5 text-xs whitespace-nowrap md:py-2.5 ${
            open === tool ? 'bg-accent/15 font-medium text-accent' : 'text-slate hover:bg-mist hover:text-ink'
          }`}
        >
          <Icon className="size-4.5" strokeWidth={1.75} aria-hidden="true" />
          {label}
        </button>
      ))}
    </nav>
  );
}

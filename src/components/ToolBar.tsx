import { useEffect, type ReactNode } from 'react';
import { usePlatformStore, type Tool } from '../store/usePlatformStore';

const TOOLS: { tool: Tool; label: string }[] = [
  { tool: 'layout', label: 'Best layout' },
  { tool: 'money', label: 'Money' },
  { tool: 'compare', label: 'Compare' },
  { tool: 'report', label: 'Report' },
];

function StepButton(props: { label: string; keys: string; disabled: boolean; onClick: () => void; children: ReactNode }) {
  return (
    <button
      type="button"
      aria-label={props.label}
      title={`${props.label} (${props.keys})`}
      disabled={props.disabled}
      onClick={props.onClick}
      className="grid size-9 place-items-center rounded hover:bg-mist disabled:opacity-35 disabled:hover:bg-transparent"
    >
      <svg viewBox="0 0 16 16" className="size-4" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true">
        {props.children}
      </svg>
    </button>
  );
}

/** Undo, redo and the planning tools. */
export function ToolBar() {
  const canUndo = usePlatformStore((s) => s.past.length > 0);
  const canRedo = usePlatformStore((s) => s.future.length > 0);
  const open = usePlatformStore((s) => s.tool);
  const { undo, redo, openTool } = usePlatformStore.getState();

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!(e.ctrlKey || e.metaKey) || e.altKey) return;
      // The report shows one design; it should not change behind a reader's back.
      if (usePlatformStore.getState().tool === 'report') return;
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
    <div className="contents md:flex md:items-center md:gap-3">
      <div className="flex">
        <StepButton label="Undo" keys="Ctrl+Z" disabled={!canUndo} onClick={undo}>
          <path d="M5.5 2.5L2 6l3.5 3.5M2 6h7.5a4 4 0 010 8H6" />
        </StepButton>
        <StepButton label="Redo" keys="Ctrl+Y" disabled={!canRedo} onClick={redo}>
          <path d="M10.5 2.5L14 6l-3.5 3.5M14 6H6.500a4 4 0 000 8H10" />
        </StepButton>
      </div>
      <nav aria-label="Planning tools" className="flex">
        {TOOLS.map(({ tool, label }) => (
          <button
            key={tool}
            type="button"
            aria-pressed={open === tool}
            onClick={() => openTool(open === tool ? null : tool)}
            className={`rounded px-2.5 py-1.5 text-sm font-medium whitespace-nowrap ${
              open === tool ? 'bg-mist' : 'hover:bg-mist'
            }`}
          >
            {label}
          </button>
        ))}
      </nav>
    </div>
  );
}

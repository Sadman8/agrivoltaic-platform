import { drawStops, ghostAway, useDesignStore } from '../store/useDesignStore';
import { DesignTool } from './DesignTool';
import { X } from 'lucide-react';
import { lazy, Suspense, useCallback, useEffect } from 'react';
import { isPage, usePlatformStore } from '../store/usePlatformStore';
import { CompareTool } from './CompareTool';
import { CropsTool } from './CropsTool';
import { Customers } from './Customers';
import { Control } from './Control';
import { LayoutTool } from './LayoutTool';
import { MoneyTool } from './MoneyTool';
import { OfferPage } from './OfferPage';
import { OwnPower } from './OwnPower';
import { PartsTool } from './PartsTool';
import { Pests } from './Pests';
import { Reports } from './Reports';
import { Research } from './Research';
import { Water } from './Water';
import { Work } from './Work';

// The map library is only downloaded once someone opens the map.
const Earth = lazy(() => import('./Earth'));

const PANELS = {
  design: { title: 'Design', Tool: DesignTool },
  layout: { title: 'Best layout', Tool: LayoutTool },
  crops: { title: 'Best crops', Tool: CropsTool },
  money: { title: 'Money', Tool: MoneyTool },
  parts: { title: 'Parts list', Tool: PartsTool },
  compare: { title: 'Compare designs', Tool: CompareTool },
};

/** Shows the planning tool that is open, in the place of the details. */
export function ToolPanel() {
  const tool = usePlatformStore((s) => s.tool);
  const openTool = usePlatformStore((s) => s.openTool);
  const close = useCallback(() => openTool(null), [openTool]);

  useEffect(() => {
    if (!tool || isPage(tool)) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      // First what was begun in the field, then the panel.
      const { drawing, ghost } = useDesignStore.getState();
      if (tool === 'design' && ghost) ghostAway();
      else if (tool === 'design' && drawing) drawStops();
      else close();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [tool, close]);

  if (!tool) return null;
  if (tool === 'earth') {
    return (
      <Suspense fallback={<p role="status" className="fixed inset-0 z-50 grid place-items-center bg-paper">Loading the map</p>}>
        <Earth onClose={close} />
      </Suspense>
    );
  }
  if (tool === 'control') return <Control onClose={close} />;
  if (tool === 'pests') return <Pests onClose={close} />;
  if (tool === 'water') return <Water onClose={close} />;
  if (tool === 'power') return <OwnPower onClose={close} />;
  if (tool === 'customers') return <Customers onClose={close} />;
  if (tool === 'work') return <Work onClose={close} />;
  if (tool === 'offer') return <OfferPage onClose={close} />;
  if (tool === 'report') return <Reports onClose={close} />;
  if (tool === 'research') return <Research onClose={close} />;
  const { title, Tool } = PANELS[tool];
  return (
    <aside
      aria-label={title}
      className={`fixed inset-x-2 bottom-2 z-10 ${tool === 'design' ? 'max-h-[46dvh]' : 'max-h-[72dvh]'} overflow-y-auto rounded-md border border-edge bg-paper shadow-panel md:absolute md:inset-x-auto md:top-3 md:right-26 md:bottom-auto md:z-auto md:max-h-[calc(100%-1.5rem)] md:w-[25rem]`}
    >
      <header className="flex items-start justify-between gap-3 border-b border-line px-4 py-2.5">
        <h2 className="mt-1 text-base leading-snug font-semibold">{title}</h2>
        <button
          type="button"
          onClick={close}
          aria-label={`Close ${title.toLowerCase()}`}
          className="-mr-1.5 grid size-8 shrink-0 place-items-center rounded hover:bg-mist"
        >
          <X className="size-4" aria-hidden="true" />
        </button>
      </header>
      <div className="space-y-3 px-4 pt-3 pb-4">
        <Tool />
      </div>
    </aside>
  );
}

import { usePlatformStore } from '../store/usePlatformStore';
import type { ViewMode } from '../types/platform';

const MODES: { mode: ViewMode; label: string }[] = [
  { mode: '2d', label: '2D map' },
  { mode: '3d', label: '3D field' },
];

export function ModeToggleBar() {
  const viewMode = usePlatformStore((s) => s.viewMode);
  const setViewMode = usePlatformStore((s) => s.setViewMode);

  return (
    <div role="group" aria-label="View" className="flex rounded-md bg-mist p-1">
      {MODES.map(({ mode, label }) => (
        <button
          key={mode}
          type="button"
          aria-pressed={viewMode === mode}
          onClick={() => setViewMode(mode)}
          className={`rounded px-3 py-1.5 text-sm font-medium sm:px-4 ${
            viewMode === mode ? 'bg-ink text-white' : 'text-ink hover:bg-white'
          }`}
        >
          {label}
        </button>
      ))}
    </div>
  );
}

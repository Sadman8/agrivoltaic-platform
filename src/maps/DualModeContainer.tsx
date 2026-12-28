import { lazy, Suspense, useEffect, useState } from 'react';
import { usePlatformStore } from '../store/usePlatformStore';
import { Scene3DView } from '../three/Scene3DView';

// The map library is only downloaded once someone opens the 2D view.
const Map2DView = lazy(() => import('./Map2DView'));

/** Switches between the 2D map and the 3D field. The hidden one stays loaded. */
export function DualModeContainer() {
  const mode = usePlatformStore((s) => s.viewMode);
  const [mapOpened, setMapOpened] = useState(mode === '2d');

  useEffect(() => {
    if (mode === '2d') setMapOpened(true);
  }, [mode]);

  return (
    // `isolate` keeps labels drawn inside the views below the panels on top of them.
    <div className="absolute inset-0 isolate">
      <section className={mode === '2d' ? 'h-full' : 'hidden'}>
        {mapOpened && (
          <Suspense fallback={<p className="grid h-full place-items-center">Loading the map</p>}>
            <Map2DView />
          </Suspense>
        )}
      </section>
      <section className={mode === '3d' ? 'h-full' : 'hidden'}>
        <Scene3DView />
      </section>
    </div>
  );
}

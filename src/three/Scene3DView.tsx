import { designView, drawEnds, drawMoves, drawStarts, dropGroup, pickRow, pullTo, useDesignStore } from '../store/useDesignStore';
import { useEffect, useRef, useState } from 'react';
import { controlsNow, setupOf, useControlStore } from '../store/useControlStore';
import { isPage, usePlatformStore } from '../store/usePlatformStore';
import { dragRow } from '../data/rowEdits';
import { allTurns } from '../data/turns';
import { loadAssets } from './assets';
import { sceneLink } from './sceneLink';
import { SceneManager } from './SceneManager';

/** How long the field waits for the real map before it opens with a made-up countryside, in ms. */
const PATIENCE = 5000;

/** The only place where React and the 3D scene meet. Remounted for each field. */
export function Scene3DView() {
  const host = useRef<HTMLDivElement>(null);
  const [state, setState] = useState<'loading' | 'ready' | 'failed'>('loading');

  useEffect(() => {
    const store = usePlatformStore;
    let scene: SceneManager | null = null;
    let unsubscribe = () => {};
    let cancelled = false;

    const start = async () => {
      const [assets] = await Promise.all([
        loadAssets(allTurns(store.getState().layout.zones).map((z) => z.plant)),
        // If the map comes later than that, the land around the field changes when it is there.
        Promise.race([
          store.getState().loadSurroundings(),
          new Promise((resolve) => setTimeout(resolve, PATIENCE)),
        ]),
      ]);
      if (cancelled) return;
      scene = new SceneManager(
        host.current!,
        store.getState().layout,
        assets,
        (hit) => {
          if (store.getState().tool === 'design') {
            // The design tool stays open; there a press chooses rows.
            if (hit?.type === 'panel') pickRow(hit.id);
            return;
          }
          if (hit) {
            store.getState().selectEntity(hit.type, hit.id, hit.panel);
            // Small things are easier to understand from close by.
            if (hit.type === 'sensor' || hit.type === 'trouble') store.getState().focusSelection();
          }
          else store.getState().clearSelection();
        },
        { row: dragRow, group: pullTo, drop: dropGroup, line: { start: drawStarts, move: drawMoves, end: drawEnds } },
        () => store.getState().setWalking(false),
      );
      const view = scene;

      const s = store.getState();
      view.setLayers(s.layers);
      view.setRunning(s.running);
      view.setTime(s.activeDateTime);
      view.setCropTint(s.cropTint);
      view.setSelection(s.selectedEntity);
      if (s.telemetry) view.setTelemetry(s.telemetry);
      const control = () => view.setControls(controlsNow(), setupOf(store.getState().layout.site.id));
      control();
      view.setCovered(isPage(s.tool));
      const unsaid = useControlStore.subscribe((now, before) => {
        if (now.controls !== before.controls && store.getState().revision === s.revision) control();
      });

      const design = () => view.setDesign(designView(useDesignStore.getState(), store.getState().tool === 'design', store.getState().layout));
      design();
      const undrawn = useDesignStore.subscribe(design);
      const unseen = store.subscribe((now, before) => {
        // A different field gets a new scene; this one is about to go.
        if (now.revision !== s.revision) return;
        view.setSteadySky(now.playing && now.timeline === 'season');
        if (now.layout !== before.layout) view.setLayout(now.layout);
        if (now.layout !== before.layout || now.tool !== before.tool) design();
        if (now.running !== before.running) view.setRunning(now.running);
        if (now.activeDateTime !== before.activeDateTime) view.setTime(now.activeDateTime);
        if (now.layers !== before.layers) view.setLayers(now.layers);
        if (now.cropTint !== before.cropTint) view.setCropTint(now.cropTint);
        if (now.telemetry && now.telemetry !== before.telemetry) view.setTelemetry(now.telemetry);
        if (now.selectedEntity !== before.selectedEntity) view.setSelection(now.selectedEntity);
        if (now.walking !== before.walking) view.setWalking(now.walking);
        if (now.viewMode !== before.viewMode) {
          view.setActive(now.viewMode === '3d');
          if (now.viewMode === '3d') view.enterFromMap();
        }
        if (now.focusRequest !== before.focusRequest) view.focusOn(now.selectedEntity);
        if (now.tool !== before.tool) {
          view.setCovered(isPage(now.tool));
          // The battery and the pump may have been changed on their own pages.
          control();
        }
      });
      unsubscribe = () => {
        unseen();
        undrawn();
        unsaid();
      };

      await view.prepare();
      if (cancelled) return;
      view.setActive(store.getState().viewMode === '3d');
      sceneLink.current = view;
      setState('ready');
    };

    start().catch((error: unknown) => {
      if (cancelled) return;
      console.error('3D view could not start', error);
      setState('failed');
    });

    return () => {
      cancelled = true;
      unsubscribe();
      if (sceneLink.current === scene) sceneLink.current = null;
      scene?.dispose();
    };
  }, []);

  return (
    <div
      ref={host}
      className="scene-host relative h-full w-full overflow-hidden bg-[#cfe1ec]"
      aria-label="3D view of the field"
      aria-busy={state === 'loading'}
    >
      {state !== 'ready' && (
        <p
          role="status"
          className="absolute inset-0 z-10 grid place-items-center bg-[#cfe1ec] p-8 text-center text-ink"
        >
          {state === 'loading'
            ? 'Loading the field'
            : 'The 3D view could not start. Reload the page, turn on hardware acceleration in your browser settings, or use the 2D map.'}
        </p>
      )}
    </div>
  );
}

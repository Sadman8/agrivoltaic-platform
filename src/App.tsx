import { useEffect } from 'react';
import { DashboardHUD } from './components/DashboardHUD';
import { FieldMenu } from './components/FieldMenu';
import { InspectorDrawer } from './components/InspectorDrawer';
import { LayerControlPanel } from './components/LayerControlPanel';
import { ModeToggleBar } from './components/ModeToggleBar';
import { TimeSlider } from './components/TimeSlider';
import { ToolBar } from './components/ToolBar';
import { ToolPanel } from './components/ToolPanel';
import { WalkControls } from './components/WalkControls';
import { DEMO_ID } from './data/siteApi';
import { TelemetrySocket } from './data/telemetrySocket';
import { DualModeContainer } from './maps/DualModeContainer';
import { usePlatformStore } from './store/usePlatformStore';

/** Keeps the readings in step with the clock for as long as the app is open. */
function useTelemetry(): void {
  const layout = usePlatformStore((s) => s.layout);
  useEffect(() => {
    const { getState, subscribe } = usePlatformStore;
    const socket = new TelemetrySocket(layout, (frame) => {
      // While the app moves to another field, the old feed can still send one last frame. Its
      // rows and crops are not the ones on screen any more.
      if (getState().layout === layout) getState().setTelemetry(frame);
    });
    socket.open(getState().activeDateTime);
    const unsubscribe = subscribe((now, before) => {
      if (now.activeDateTime !== before.activeDateTime) socket.requestTime(now.activeDateTime);
    });
    return () => {
      unsubscribe();
      socket.close();
    };
  }, [layout]);
}

export function App() {
  useTelemetry();
  const siteId = usePlatformStore((s) => s.layout.site.id);
  const revision = usePlatformStore((s) => s.revision);

  return (
    <div className="flex h-dvh flex-col bg-paper text-ink">
      <header className="flex flex-wrap items-center justify-between gap-x-6 gap-y-2 px-4 py-2.5">
        <div className="flex min-w-0 items-baseline gap-4">
          <FieldMenu />
          <p className="hidden shrink-0 text-sm text-slate sm:block">
            {siteId === DEMO_ID ? 'Sample data, not a real farm' : 'Simulated readings'}
          </p>
        </div>
        <div className="contents md:flex md:flex-wrap md:items-center md:gap-x-4 md:gap-y-2">
          <ToolBar />
          <ModeToggleBar />
        </div>
      </header>

      <main className="relative min-h-0 flex-1">
        <DualModeContainer key={revision} />
        <LayerControlPanel />
        <WalkControls />
        <InspectorDrawer />
        <ToolPanel />
      </main>

      <footer className="grid gap-x-8 gap-y-3 px-4 py-3 lg:grid-cols-[minmax(17rem,2fr)_3fr] lg:items-center">
        <DashboardHUD />
        <TimeSlider />
      </footer>
    </div>
  );
}

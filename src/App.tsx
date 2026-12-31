import { useEffect } from 'react';
import { DashboardHUD } from './components/DashboardHUD';
import { FieldMenu } from './components/FieldMenu';
import { RenewNote } from './components/InstallDialog';
import { InspectorDrawer } from './components/InspectorDrawer';
import { LanguageButton } from './components/LanguageButton';
import { LayerControlPanel } from './components/LayerControlPanel';
import { Logo } from './components/Logo';
import { ModeToggleBar } from './components/ModeToggleBar';
import { SharedFieldDialog } from './components/ShareDialogs';
import { TimeSlider } from './components/TimeSlider';
import { PlaceCredit } from './components/PlaceSwitch';
import { StepButtons, ToolRail } from './components/ToolBar';
import { ToolPanel } from './components/ToolPanel';
import { Tour } from './components/Tour';
import { WalkControls } from './components/WalkControls';
import { baysOff, holdText, sameTurn, turns } from './data/control';
import { isSample } from './data/siteApi';
import { TelemetrySocket } from './data/telemetrySocket';
import { DualModeContainer } from './maps/DualModeContainer';
import { runControls, useControls } from './store/useControlStore';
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
    }, () => getState().running);
    socket.open(getState().activeDateTime);
    const unsubscribe = subscribe((now, before) => {
      if (now.activeDateTime !== before.activeDateTime || now.running !== before.running) socket.requestTime(now.activeDateTime);
    });
    return () => {
      unsubscribe();
      socket.close();
    };
  }, [layout]);
}

/** What the control panel does that is not usual, in a few words. */
function useRunningText(): string {
  const c = useControls();
  const rows = usePlatformStore((s) => s.layout.rows);
  if (c.stopped) return 'Emergency stop is on';
  if (!rows.length) return '';
  if (c.wash) return 'Panels are being washed';
  if (c.solarOff) return 'Solar is turned off';
  if (c.still) return 'No grid and no battery, so the solar waits';
  if (c.rowsOff.length) return `Solar is off in ${c.rowsOff.length} ${c.rowsOff.length === 1 ? 'row' : 'rows'}`;
  if (rows.some((r) => baysOff(c, r).length)) return 'Solar is off in part of the field';
  if (!rows.some(turns)) return '';
  if (c.hold !== null) return `Panels ${holdText(c.hold, sameTurn(rows.filter(turns)))}`;
  return Object.values(c.rowHold).some((v) => v !== null) ? 'Some rows do not follow the sun' : '';
}

/** Says why the panels do not do what they usually do, and leads to the control panel. */
function RunningNote() {
  const text = useRunningText();
  const walking = usePlatformStore((s) => s.walking);
  if (!text || walking) return null;
  return (
    <button
      type="button"
      onClick={() => usePlatformStore.getState().openTool('control')}
      className="absolute bottom-14 left-3 rounded-md border border-sun/60 bg-paper px-3 py-1.5 text-left text-sm shadow-panel hover:border-sun md:bottom-3 md:left-44"
    >
      <span>{text}. </span><span className="font-medium text-accent">Change</span>
    </button>
  );
}

export function App() {
  useTelemetry();
  useEffect(runControls, []);
  const siteId = usePlatformStore((s) => s.layout.site.id);
  const revision = usePlatformStore((s) => s.revision);

  return (
    <div className="flex h-dvh flex-col bg-paper text-ink">
      <header className="flex h-13 shrink-0 items-center gap-2 border-b border-line px-3 sm:gap-4">
        <div className="flex shrink-0 items-center gap-2.5">
          <Logo className="size-7" />
          <p className="hidden leading-tight lg:block">
            <span className="block text-sm font-semibold tracking-[0.16em] uppercase">Agrivoltaic</span>
            <span className="block text-xs text-slate">Solar and crop planner</span>
          </p>
        </div>
        <FieldMenu />
        <p className="hidden shrink-0 rounded-full border border-edge px-2.5 py-0.5 text-xs text-slate md:block">
          {isSample(siteId) ? 'Sample data, not a real farm' : 'Simulated readings'}
        </p>
        <div className="ml-auto flex items-center gap-1.5 sm:gap-3">
          <LanguageButton />
          <StepButtons />
          <ModeToggleBar />
        </div>
      </header>

      <div className="relative flex min-h-0 flex-1 flex-col">
        <ToolRail />
        <main data-tour="view" className="relative min-h-0 flex-1 md:order-first">
          <DualModeContainer key={revision} />
          <LayerControlPanel />
          <WalkControls />
          <PlaceCredit />
          <RunningNote />
          <InspectorDrawer />
          <ToolPanel />
        </main>
      </div>

      <footer className="grid gap-x-5 gap-y-3 border-t border-line px-3 py-3 lg:grid-cols-[minmax(17rem,2fr)_3fr] lg:items-center">
        <DashboardHUD />
        <div data-tour="time" className="min-w-0"><TimeSlider /></div>
      </footer>
      <SharedFieldDialog />
      <Tour />
      <RenewNote />
    </div>
  );
}

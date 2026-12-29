import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { create } from 'zustand';
import { usePlatformStore, type Tool } from '../store/usePlatformStore';
import { mainButton, quietButton } from './Readings';

/** Shows the best parts of the app one after another. */

interface Stop {
  title: string;
  text: string;
  /** What to light up; the tour goes on without it when it is not there. */
  at?: string;
  tool?: Tool | null;
  /** Shows the field in 3D. */
  field?: boolean;
}

const STOPS: Stop[] = [
  { title: 'Solar panels above crops', text: 'This is one field in 3D, in its real size. Drag to turn it and scroll or pinch to come closer.', field: true, at: '[data-tour="view"]' },
  { title: 'The sun moves', text: 'Drag the sun through the day. The panels turn with it, and so does the shade on the crops.', field: true, at: '[data-tour="time"]' },
  { title: 'Any place in Bangladesh', text: 'On the Earth map you put a field on your own land. The app then shows the real houses around it, floods, storms, the soil and the nearest power line.', at: '[data-tour="earth"]' },
  { title: 'The best place for the rows', text: 'The app tries many layouts and shows which gives the best mix of power and harvest. Here you also choose the kind of panel.', tool: 'layout', at: 'aside[aria-label]' },
  { title: 'The best crops', text: 'Every crop is tried below the panels of this field, with the day to plant it and the money it can bring.', tool: 'crops', at: 'aside[aria-label]' },
  { title: 'What it earns', text: 'Power, harvest, cost and the years until it is paid back. Put in your own prices.', tool: 'money', at: 'aside[aria-label]' },
  { title: 'Water and pump', text: 'How much water the crops need each month, and which pump and battery do the job.', tool: 'water' },
  { title: 'Your own power', text: 'How much goes to homes, the pump or a cold store, and how much is sold.', tool: 'power' },
  { title: 'An offer on paper', text: 'All of it on a sheet for the customer, with your name and logo. Print it or save it as a PDF.', tool: 'offer' },
  { title: 'That was the tour', text: 'Now try it with your own land: open the Earth map and choose a place.', field: true },
];

export const useTour = create<{ step: number | null }>(() => ({ step: null }));

export function startTour(): void {
  usePlatformStore.getState().setWalking(false);
  useTour.setState({ step: 0 });
}

type Box = { x: number; y: number; w: number; h: number } | null;

function boxOf(at: string | undefined): Box {
  const el = at ? document.querySelector(at) : null;
  const r = el?.getBoundingClientRect();
  return r && r.width > 0 ? { x: r.x, y: r.y, w: r.width, h: r.height } : null;
}

function TourCard({ step }: { step: number }) {
  const stop = STOPS[step];
  const last = step === STOPS.length - 1;
  const [box, setBox] = useState<Box>(null);
  const next = useRef<HTMLButtonElement>(null);
  const go = (to: number | null) => useTour.setState({ step: to });

  useLayoutEffect(() => {
    const { setViewMode, clearSelection, openTool } = usePlatformStore.getState();
    clearSelection();
    openTool(stop.tool ?? null);
    if (stop.field) setViewMode('3d');
    document.querySelector(stop.at ?? 'none')?.scrollIntoView({ block: 'nearest', inline: 'center' });
  }, [stop]);

  useEffect(() => {
    // Panels open and change size, so the light follows its target.
    let frame = 0;
    const follow = () => {
      const now = boxOf(stop.at);
      setBox((before) => (JSON.stringify(before) === JSON.stringify(now) ? before : now));
      frame = requestAnimationFrame(follow);
    };
    follow();
    const focus = setTimeout(() => next.current?.focus(), 80);
    return () => {
      cancelAnimationFrame(frame);
      clearTimeout(focus);
    };
  }, [stop]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      // Ends the tour only; the page below stays open.
      e.stopImmediatePropagation();
      go(null);
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, []);

  // The card stays away from what it talks about.
  const low = box && box.y + box.h > window.innerHeight * 0.75 && box.h < window.innerHeight * 0.5;
  const phonePanel = window.innerWidth < 768 && stop.at?.startsWith('aside');
  return createPortal(
    <>
      {box && (
        <div
          aria-hidden="true"
          className="pointer-events-none fixed z-[60] rounded-md outline-2 outline-accent"
          style={{ left: box.x + 2, top: box.y + 2, width: box.w - 4, height: box.h - 4 }}
        />
      )}
      <section
        role="dialog"
        aria-labelledby="tour-title"
        className={`fixed inset-x-3 z-[60] mx-auto max-w-[26rem] rounded-md border border-accent bg-paper p-4 text-ink shadow-panel md:mx-0 md:right-auto md:left-6 ${low || phonePanel ? 'top-16 md:top-20' : 'bottom-4 md:bottom-6'}`}
      >
        <h2 id="tour-title" className="text-base font-semibold">{stop.title}</h2>
        <p className="mt-1" aria-live="polite">{stop.text}</p>
        <div className="mt-3 flex items-center gap-2">
          <button ref={next} type="button" onClick={() => go(last ? null : step + 1)} className={mainButton}>{last ? 'Finish' : 'Next'}</button>
          {step > 0 && <button type="button" onClick={() => go(step - 1)} className={quietButton}>Back</button>}
          {!last && <button type="button" onClick={() => go(null)} className={quietButton}>End the tour</button>}
          <span className="ml-auto text-sm text-slate tabular-nums">{`${step + 1} of ${STOPS.length}`}</span>
        </div>
      </section>
    </>,
    document.body,
  );
}

export function Tour() {
  const step = useTour((s) => s.step);
  return step === null ? null : <TourCard step={step} />;
}

import { Camera, Footprints, Square } from 'lucide-react';
import { useCallback, useEffect, useRef, useState, type PointerEvent } from 'react';
import { usePlatformStore } from '../store/usePlatformStore';
import { stick } from '../three/Walker';
import { askSensors, LandCamera } from './LandCamera';

const REACH = 40;

/** A round pad for the thumb. Pushing it further walks faster. */
export function ThumbPad() {
  const [at, setAt] = useState({ x: 0, y: 0 });
  const start = useRef<{ id: number; x: number; y: number } | null>(null);

  const move = (e: PointerEvent) => {
    if (start.current?.id !== e.pointerId) return;
    const dx = e.clientX - start.current.x;
    const dy = e.clientY - start.current.y;
    const scale = Math.min(1, REACH / (Math.hypot(dx, dy) || 1));
    setAt({ x: dx * scale, y: dy * scale });
    stick.right = (dx * scale) / REACH;
    stick.forward = (-dy * scale) / REACH;
  };
  const end = () => {
    start.current = null;
    setAt({ x: 0, y: 0 });
    stick.right = 0;
    stick.forward = 0;
  };
  useEffect(() => end, []);

  return (
    <div
      onPointerDown={(e) => {
        start.current = { id: e.pointerId, x: e.clientX, y: e.clientY };
        e.currentTarget.setPointerCapture(e.pointerId);
      }}
      onPointerMove={move}
      onPointerUp={end}
      onPointerCancel={end}
      aria-hidden="true"
      className="absolute bottom-16 left-5 grid size-28 touch-none place-items-center rounded-full border border-edge bg-paper/60 shadow-panel"
    >
      <span className="size-12 rounded-full bg-ink/80" style={{ transform: `translate(${at.x}px, ${at.y}px)` }} />
    </div>
  );
}

/** Starts and ends a walk through the 3D field at eye level. */
export function WalkControls() {
  const viewMode = usePlatformStore((s) => s.viewMode);
  const walking = usePlatformStore((s) => s.walking);
  const { setWalking, openTool } = usePlatformStore.getState();
  const [touch] = useState(() => window.matchMedia('(pointer: coarse)').matches);
  const [onLand, setOnLand] = useState(false);
  const leaveLand = useCallback(() => setOnLand(false), []);
  if (viewMode !== '3d') return null;
  if (onLand) return <LandCamera onClose={leaveLand} />;

  return (
    <>
      {walking && touch && <ThumbPad />}
      <div className="absolute bottom-3 left-3 flex max-w-[calc(100%-1.5rem)] items-center gap-3">
        <button
          type="button"
          onClick={(e) => {
            // The keys now steer the walk, so they should not press this button again.
            e.currentTarget.blur();
            openTool(null);
            setWalking(!walking);
          }}
          className="flex shrink-0 items-center gap-2 rounded-md border border-edge bg-paper/95 px-3 py-2 text-sm font-medium shadow-panel hover:border-accent"
        >
          {walking ? (
            <Square className="size-4 text-accent" aria-hidden="true" />
          ) : (
            <Footprints className="size-4 text-accent" aria-hidden="true" />
          )}
          {walking ? 'Stop walking' : 'Walk in the field'}
        </button>
        {!walking && touch && (
          <button
            type="button"
            onClick={() => {
              void askSensors().then(() => {
                openTool(null);
                setOnLand(true);
              });
            }}
            className="flex shrink-0 items-center gap-2 rounded-md border border-edge bg-paper/95 px-3 py-2 text-sm font-medium shadow-panel hover:border-accent"
          >
            <Camera className="size-4 text-accent" aria-hidden="true" />
            On your land
          </button>
        )}
        {walking && (
          <p className="rounded-md border border-edge bg-paper/95 px-3 py-2 text-sm shadow-panel">
            {touch
              ? 'Push the round pad to walk. Drag the picture to look around.'
              : 'Walk with W A S D or the up and down arrows. Turn with left and right, or drag to look around. Hold Shift to run.'}
          </p>
        )}
      </div>
    </>
  );
}

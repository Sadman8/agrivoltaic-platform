import { Moon, VideoOff } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import type { Cam } from '../../data/cameras';
import type { Spot } from '../../data/equipment';
import { sceneLink, type Seen } from '../../three/sceneLink';

/** What a camera on the land would show, drawn from the 3D field. */
export function CamPicture(props: {
  cam: Cam;
  on: boolean;
  night: boolean;
  /** Seconds between two pictures. */
  every: number;
  /** Seconds before the first one, so that many pictures do not start at the same moment. */
  wait?: number;
  /** Looks at this place from close by, instead of where the camera points. */
  target?: Spot;
  /** Metres to see on both sides of it. */
  around?: number;
  width?: number;
  onSeen?: (seen: Seen[]) => void;
}) {
  const { cam, on, night, every, wait = 0, target, around, width = 640, onSeen } = props;
  const canvas = useRef<HTMLCanvasElement>(null);
  const [shot, setShot] = useState<{ seen: Seen[]; dark: boolean } | null>(null);
  const [failed, setFailed] = useState(false);
  const told = useRef(onSeen);
  told.current = onSeen;
  const spot = target && `${target.x},${target.y},${target.z}`;

  useEffect(() => {
    if (!on) return;
    let timer = 0;
    const take = () => {
      if (canvas.current && !document.hidden) {
        const next = sceneLink.current?.look(canvas.current, cam, night, target, around) ?? null;
        setFailed(next === null);
        if (next) {
          setShot(next);
          told.current?.(next.seen);
        }
      }
      timer = window.setTimeout(take, every * 1000);
    };
    timer = window.setTimeout(take, wait * 1000);
    return () => clearTimeout(timer);
    // The target is a new object each time; its place is what counts.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cam, on, night, every, wait, spot]);

  return (
    <div className="relative aspect-video w-full overflow-hidden rounded bg-well">
      <canvas
        ref={canvas}
        width={width}
        height={Math.round((width * 9) / 16)}
        role="img"
        aria-label={`Picture of ${cam.name.toLowerCase()}`}
        className={`size-full ${shot?.dark ? 'cam-night' : ''} ${on && shot && !failed ? '' : 'invisible'}`}
      />
      {on && !failed && shot?.seen.map((s) => (
        <span key={s.id} className="cam-box" style={{ left: `${s.x * 100}%`, top: `${s.y * 100}%`, width: `${s.w * 100}%`, height: `${s.h * 100}%` }}>
          <span className={s.y > 0.12 ? 'bottom-full' : s.y + s.h < 0.88 ? 'top-full' : 'top-0'}>{s.name}</span>
        </span>
      ))}
      {on && !failed && shot?.dark && <Moon className="absolute right-1.5 bottom-1.5 size-4 text-white/80" role="img" aria-label="Night view" />}
      {(!on || failed || !shot) && (
        <p className="absolute inset-0 grid place-content-center justify-items-center gap-1 p-2 text-center text-sm text-slate">
          {!on && <VideoOff className="size-5" aria-hidden="true" />}
          {!on ? 'Turned off' : failed ? 'Open the 3D view to see pictures' : 'Getting the picture'}
        </p>
      )}
    </div>
  );
}

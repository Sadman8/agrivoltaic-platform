import { slabBounds } from '../geo/rowShape';
import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { formatDistance } from '../data/powerGrid';
import { isSample } from '../data/siteApi';
import { lngLatToGround } from '../geo/projection';
import { usePlatformStore } from '../store/usePlatformStore';
import { sceneLink } from '../three/sceneLink';
import type { GroundPoint } from '../types/platform';
import { quietButton } from './Readings';
import { ThumbPad } from './WalkControls';

/** Further than this from the field, standing in it makes no sense. */
const FAR = 400;

/** Asks iPhones for the sensors; others give them without asking. Must follow a press of a button. */
export async function askSensors(): Promise<void> {
  const ask = (DeviceOrientationEvent as unknown as { requestPermission?: () => Promise<string> } | undefined)?.requestPermission;
  if (ask) await ask().catch(() => 'denied');
}

/** Ten steps south of the panels, looking at them. */
function startSpot(): GroundPoint {
  const { rows, site } = usePlatformStore.getState().layout;
  const ends = rows.map((r) => slabBounds(r, 4.6).maxZ);
  return { x: 0, z: (ends.length ? Math.max(...ends) : site.boundary.maxZ / 2) + 8 };
}

/** The field standing on the real land, over the picture of the phone's camera. */
export function LandCamera({ onClose }: { onClose: () => void }) {
  const site = usePlatformStore((s) => s.layout.site);
  const video = useRef<HTMLVideoElement>(null);
  const closer = useRef<HTMLButtonElement>(null);
  const [camera, setCamera] = useState<'asking' | 'on' | 'off'>('asking');
  const [place, setPlace] = useState('');
  const [touch] = useState(() => window.matchMedia('(pointer: coarse)').matches);

  useEffect(() => {
    let stream: MediaStream | null = null;
    let gone = false;
    const scene = sceneLink.current;
    const app = document.getElementById('root')!;
    app.classList.add('on-land');
    closer.current?.focus();
    scene?.setOnLand(startSpot());
    (async () => {
      try {
        const got = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: 'environment' } }, audio: false });
        if (gone) {
          got.getTracks().forEach((t) => t.stop());
          return;
        }
        stream = got;
        video.current!.srcObject = got;
        await video.current!.play();
        setCamera('on');
      } catch {
        if (!gone) setCamera('off');
      }
    })();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => {
      gone = true;
      stream?.getTracks().forEach((t) => t.stop());
      scene?.setOnLand(null);
      app.classList.remove('on-land');
      window.removeEventListener('keydown', onKey);
    };
  }, [onClose]);

  const standHere = () => {
    setPlace('Asking the phone where you are');
    navigator.geolocation.getCurrentPosition(
      ({ coords }) => {
        const at = lngLatToGround({ lng: coords.longitude, lat: coords.latitude }, site.origin);
        const far = Math.hypot(at.x, at.z);
        if (far > FAR) {
          setPlace(`You are ${formatDistance(far)} from this field, so it is shown in front of you instead.`);
          return;
        }
        sceneLink.current?.standAt(at);
        setPlace(`You stand where the phone says, within about ${Math.round(coords.accuracy)} m.`);
      },
      () => setPlace('The phone did not say where you are. Allow the location and try again.'),
      { enableHighAccuracy: true, timeout: 15_000, maximumAge: 5000 },
    );
  };

  return createPortal(
    <>
      <video ref={video} playsInline muted className="fixed inset-0 -z-10 size-full bg-black object-cover" />
      <div className="pointer-events-none fixed inset-0 z-50 flex flex-col justify-between p-3 text-ink">
        <div className="pointer-events-auto flex items-start justify-between gap-3">
          <div className="max-w-[26rem] rounded-md border border-edge bg-paper/90 px-3 py-2 text-sm shadow-panel" role="status">
            <p className="font-medium">On your land</p>
            <p>
              {camera === 'asking' && 'Allow the camera to see your land behind the panels.'}
              {camera === 'on' && 'Turn the phone to look around. Drag sideways if the direction is off.'}
              {camera === 'off' && 'There is no camera picture. Allow the camera for this page, or go on without it.'}
            </p>
            {place && <p className="mt-1 text-slate">{place}</p>}
          </div>
          <button ref={closer} type="button" onClick={onClose} className={`${quietButton} shrink-0 bg-paper`}>Close</button>
        </div>
        <div className="pointer-events-auto flex items-end justify-end gap-3">
          {touch && <ThumbPad />}
          <div className="flex max-w-[60%] flex-col items-end gap-2">
            {!isSample(site.id) && <button type="button" onClick={standHere} className={`${quietButton} bg-paper`}>Stand where I am</button>}
            <p className="rounded-md bg-paper/90 px-3 py-2 text-sm text-slate">
              A test. The place can be off by several metres and the direction by some degrees. Look around you before you walk.
              The camera picture and your place stay on this phone.
            </p>
          </div>
        </div>
      </div>
    </>,
    document.body,
  );
}

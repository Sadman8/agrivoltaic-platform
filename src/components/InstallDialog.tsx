import { useInstall } from '../store/useInstall';
import { mainButton, quietButton } from './Readings';
import { Window } from './ShareDialogs';

/** How to get the app on the home screen of this device. */
export function InstallDialog({ onClose }: { onClose: () => void }) {
  const { ask, installed, offline } = useInstall();
  const apple = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  return (
    <Window title="Install the app" onClose={onClose}>
      {installed ? (
        <p>The app is installed on this device.</p>
      ) : ask ? (
        <>
          <p>It gets its own icon and opens in its own window. No app store is needed.</p>
          <button type="button" onClick={() => void ask()} className={mainButton}>Install</button>
        </>
      ) : apple ? (
        <p>In Safari, press the Share button, then choose “Add to Home Screen”.</p>
      ) : (
        <p>Open the website in Chrome or Edge. In the browser menu, choose “Install app” or “Add to Home screen”.</p>
      )}
      <p className={offline ? 'text-leaf' : 'text-slate'}>
        {offline ? 'Ready to open without internet on this device.' : 'It can open without internet once it has been open for a short time on the website.'}
      </p>
      <p className="text-sm text-slate">
        Maps, weather and finding places still need internet. A field you never opened here needs it once. Your fields stay on this device and do not move to others by themselves; use a backup file for that.
      </p>
      <button type="button" onClick={onClose} className={quietButton}>Close</button>
    </Window>
  );
}

/** Says that a newer version is ready. */
export function RenewNote() {
  const renew = useInstall((s) => s.renew);
  if (!renew) return null;
  return (
    <p role="status" className="fixed inset-x-3 bottom-3 z-40 mx-auto flex w-fit max-w-full items-center gap-3 rounded-md border border-accent bg-paper px-3 py-2 text-sm shadow-panel">
      <span>A newer version of the app is ready.</span>
      <button type="button" onClick={renew} className="shrink-0 font-medium text-accent underline underline-offset-2">Use it now</button>
    </p>
  );
}

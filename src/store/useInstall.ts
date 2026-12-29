import { create } from 'zustand';

/** Puts the app on the home screen, and keeps its files so it opens without internet. */

interface InstallQuestion extends Event {
  prompt: () => Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

export const useInstall = create<{
  /** Asks the browser to install; null when it did not offer that. */
  ask: (() => Promise<void>) | null;
  installed: boolean;
  /** True once the app opens without internet. */
  offline: boolean;
  /** Starts the newer version that is ready; null when there is none. */
  renew: (() => void) | null;
}>(() => ({
  ask: null,
  installed: window.matchMedia('(display-mode: standalone)').matches || (navigator as { standalone?: boolean }).standalone === true,
  offline: false,
  renew: null,
}));

async function keepFiles(): Promise<void> {
  const known = await navigator.serviceWorker.register(`${import.meta.env.BASE_URL}sw.js`);
  let asked = false;
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    // Only after someone pressed the button; the first time there is nothing to renew.
    if (asked) location.reload();
  });
  const offer = (worker: ServiceWorker | null) => {
    if (!worker || !navigator.serviceWorker.controller) return;
    useInstall.setState({
      renew: () => {
        asked = true;
        worker.postMessage('use the new version');
      },
    });
  };
  offer(known.waiting);
  known.addEventListener('updatefound', () => {
    const next = known.installing;
    next?.addEventListener('statechange', () => {
      if (next.state === 'installed') offer(next);
    });
  });
  const { active } = await navigator.serviceWorker.ready;
  useInstall.setState({ offline: true });
  // What was fetched before the helper was there, such as the models of this field.
  active?.postMessage(performance.getEntriesByType('resource').map((e) => e.name));
}

export function startInstall(): void {
  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    const question = e as InstallQuestion;
    useInstall.setState({
      ask: async () => {
        const { outcome } = await question.prompt();
        useInstall.setState({ ask: null, ...(outcome === 'accepted' && { installed: true }) });
      },
    });
  });
  window.addEventListener('appinstalled', () => useInstall.setState({ installed: true, ask: null }));
  // Keeping the files takes about 8 MB, so not for someone who asked the phone to save data.
  const saving = (navigator as { connection?: { saveData?: boolean } }).connection?.saveData === true;
  if (import.meta.env.PROD && 'serviceWorker' in navigator && !saving) {
    // The field comes first.
    window.addEventListener('load', () => {
      setTimeout(() => void keepFiles().catch((error: unknown) => console.warn('The app cannot be kept for use without internet', error)), 4000);
    });
  }
}

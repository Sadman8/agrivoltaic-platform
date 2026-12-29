import { say } from '../i18n/language';
import { useEffect, useRef } from 'react';

/** For a page that covers the whole app. Give the ref to its close button. */
export function usePage(title: string, onClose: () => void) {
  const closer = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    const before = document.activeElement as HTMLElement | null;
    const app = document.getElementById('root')!;
    // Nothing behind the page can be reached while it is open.
    app.inert = true;
    closer.current?.focus();
    const usual = document.title;
    document.title = say(title);
    const onKey = (e: KeyboardEvent) => {
      // A window on top of the page closes first.
      if (e.key === 'Escape' && !document.querySelector('dialog[open]')) onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => {
      app.inert = false;
      document.title = usual;
      window.removeEventListener('keydown', onKey);
      before?.focus();
    };
  }, [onClose, title]);
  return closer;
}

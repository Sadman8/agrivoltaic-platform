import { setLanguage, useLanguage } from '../i18n/language';

/** Switches the whole app between English and Bangla. */
export function LanguageButton() {
  const { code, state } = useLanguage();
  const other = code === 'en' ? 'bn' : 'en';
  return (
    <button
      type="button"
      lang={other}
      translate="no"
      disabled={state === 'loading'}
      aria-label={code === 'en' ? 'বাংলায় দেখুন' : 'Show in English'}
      title={state === 'failed' ? 'The Bangla words did not arrive. Check the internet and try again.' : undefined}
      onClick={() => void setLanguage(other)}
      className={`shrink-0 rounded-md px-1 py-1 sm:px-2 text-sm font-medium hover:bg-mist hover:text-ink ${state === 'failed' ? 'text-alert' : 'text-slate'}`}
    >
      {code === 'en' ? 'বাংলা' : <><span className="sm:hidden">EN</span><span className="hidden sm:inline">English</span></>}
    </button>
  );
}

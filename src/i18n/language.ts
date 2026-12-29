import { create } from 'zustand';
import type { Language } from './translate';

/**
 * Shows the whole app in Bangla. The app itself is written in English; this reads what stands on
 * the page and puts the Bangla in its place, now and each time something changes. Parts marked
 * translate="no", such as names that people typed, stay as they are.
 */

export type Code = 'en' | 'bn';
const KEY = 'agrivoltaic.language';
const ATTRIBUTES = ['aria-label', 'aria-valuetext', 'placeholder', 'title', 'alt'];

export const useLanguage = create<{ code: Code; state: 'idle' | 'loading' | 'failed' }>(() => ({ code: 'en', state: 'idle' }));

let language: Language | null = null;
let watcher: MutationObserver | null = null;
/** What the app wrote, and what this put in its place. */
const texts = new WeakMap<Text, { from: string; to: string }>();
const attributes = new WeakMap<Element, Map<string, { from: string; to: string }>>();

/** Typed names, code, the credits that map makers ask for, and titles of studies that a link opens. */
const LEAVE = '[translate="no"], script, style, textarea, .maplibregl-ctrl-attrib, a[target="_blank"]';

/** A text in the language of the page, for files and other things outside it. */
export const say = (text: string): string => (language && useLanguage.getState().code === 'bn' ? language.say(text) : text);

const mayChange = (el: Element | null): boolean => !!el && !el.closest(LEAVE);

const written = (node: Text): string => {
  const known = texts.get(node);
  return known && known.to === node.data ? known.from : node.data;
};

/** React often writes one sentence as several pieces of text next to each other; they belong together. */
function doTexts(parent: Element): void {
  let run: Text[] = [];
  const flush = () => {
    if (run.length) {
      const from = run.map(written);
      const whole = from.join('');
      const said = language!.say(whole);
      run.forEach((node, i) => {
        const to = said === whole ? from[i] : i ? '' : said;
        texts.set(node, { from: from[i], to });
        if (node.data !== to) node.data = to;
      });
    }
    run = [];
  };
  for (const child of parent.childNodes) {
    if (child instanceof Text) run.push(child);
    else flush();
  }
  flush();
}

function doAttributes(el: Element): void {
  for (const name of ATTRIBUTES) {
    const now = el.getAttribute(name);
    if (!now) continue;
    const list = attributes.get(el) ?? new Map<string, { from: string; to: string }>();
    const known = list.get(name);
    const from = known && known.to === now ? known.from : now;
    const to = language!.say(from);
    list.set(name, { from, to });
    attributes.set(el, list);
    if (to !== now) el.setAttribute(name, to);
  }
}

function doAll(root: Element): void {
  if (!mayChange(root)) return;
  const each = (el: Element) => {
    if (el.matches(LEAVE)) return;
    doTexts(el);
    doAttributes(el);
    for (const child of el.children) each(child);
  };
  each(root);
}

function changed(records: MutationRecord[]): void {
  const parents = new Set<Element>();
  const added = new Set<Element>();
  const marked = new Set<Element>();
  for (const { type, target, addedNodes } of records) {
    if (type === 'characterData') {
      // Own changes never arrive here, so this is what the app wants to say now.
      texts.delete(target as Text);
      if (target.parentElement) parents.add(target.parentElement);
    } else if (type === 'attributes') {
      marked.add(target as Element);
    } else {
      parents.add(target as Element);
      for (const node of addedNodes) if (node instanceof Element) added.add(node);
    }
  }
  for (const el of added) if (el.isConnected) doAll(el);
  for (const el of parents) if (el.isConnected && mayChange(el)) doTexts(el);
  for (const el of marked) if (el.isConnected && mayChange(el)) doAttributes(el);
  watcher?.takeRecords();
}

function putBack(root: Element): void {
  const walk = document.createTreeWalker(root, NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT);
  for (let node: Node | null = root; node; node = walk.nextNode()) {
    if (node instanceof Text) {
      const known = texts.get(node);
      if (known && known.to === node.data) node.data = known.from;
    } else if (node instanceof Element) {
      for (const [name, { from, to }] of attributes.get(node) ?? []) {
        if (node.getAttribute(name) === to) node.setAttribute(name, from);
      }
    }
  }
}

export async function setLanguage(code: Code): Promise<void> {
  if (code === 'bn' && !language) {
    useLanguage.setState({ state: 'loading' });
    try {
      // The words are only downloaded by those who want them.
      const [{ BANGLA, WORDS }, { languageOf }] = await Promise.all([import('./bn'), import('./translate')]);
      language = languageOf(BANGLA, WORDS);
      if (import.meta.env.MODE !== 'production') Object.assign(window, { missingBangla: language.missing });
    } catch {
      useLanguage.setState({ state: 'failed' });
      return;
    }
  }
  useLanguage.setState({ code, state: 'idle' });
  document.documentElement.lang = code;
  try {
    localStorage.setItem(KEY, code);
  } catch {
    // The choice then only lasts until the page is closed.
  }
  watcher?.disconnect();
  watcher = null;
  if (code === 'en') {
    putBack(document.body);
    return;
  }
  doAll(document.body);
  watcher = new MutationObserver(changed);
  watcher.observe(document.body, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ATTRIBUTES });
}

/** The language someone chose before. */
export function startLanguage(): void {
  try {
    if (localStorage.getItem(KEY) === 'bn') void setLanguage('bn');
  } catch {
    // English then.
  }
}

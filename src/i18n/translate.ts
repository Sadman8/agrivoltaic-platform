/** Finds the words for a text in another language. Knows nothing about the page. */

interface Pattern {
  match: RegExp;
  to: string;
  /** Letters of the text that are fixed; the more, the surer the match. */
  fixed: number;
}

/** Units and signs that are the same in both languages. */
const SAME = /^(kW|kWh|MWh|kV|V|A|W|MW|bar|mol|µmol|m²|m³|dS|s|C|NDVI|D|PDF|x|N|S|k)$/;
const HAS_LETTERS = /[A-Za-zµ]/;

export interface Language {
  /** The text in this language, or as it was when there are no words for it. */
  say: (text: string) => string;
  /** Texts without words so far, to find gaps while testing. */
  missing: Set<string>;
}

export function languageOf(list: string, words: Record<string, string>): Language {
  const exact = new Map<string, string>();
  const patterns: Pattern[] = [];
  for (const line of list.split('\n')) {
    const cut = line.indexOf(' => ');
    if (cut < 0) continue;
    const [from, to] = [line.slice(0, cut), line.slice(cut + 4)];
    if (!from.includes('{}')) {
      // "Lie flat" on a button and "lie flat" in a sentence can differ; other words come either way.
      exact.set(from, to);
      const small = from.toLowerCase();
      if (!exact.has(small)) exact.set(small, to);
      continue;
    }
    const parts = from.split('{}').map((p) => p.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
    patterns.push({ match: new RegExp(`^${parts.join('(.+?)')}$`, 'is'), to, fixed: from.replaceAll('{}', '').replace(/\s/g, '').length });
  }
  patterns.sort((a, b) => b.fixed - a.fixed);

  /** Dates, amounts and units, word by word; null if one of the words is not one of those. */
  const byWord = (text: string): string | null => {
    let known = true;
    const said = text.replace(/km\/h|L\/min|[A-Za-zµ][A-Za-zµ²³]*/g, (word) => {
      const there = words[word.toLowerCase()];
      if (there) return there;
      if (!SAME.test(word)) known = false;
      return word;
    });
    return known ? said : null;
  };

  const find = (text: string, deep = 0): string | null => {
    if (!HAS_LETTERS.test(text)) return text;
    const whole = exact.get(text) ?? exact.get(text.toLowerCase());
    if (whole !== undefined) return whole;
    const open = text.endsWith('.') && exact.get(text.slice(0, -1));
    if (open) return `${open}।`;
    const said = byWord(text);
    if (said !== null) return said;
    if (deep > 4) return null;

    const sentences = text.split(/(?<=[.?!।])\s+/);
    for (const { match, to, fixed } of patterns) {
      const found = match.exec(text);
      if (!found) continue;
      const parts = found.slice(1);
      // A loose pattern such as "{} to {}" is only right for short things; a part never runs on
      // into the next sentence.
      if (parts.some((p) => /[.?!]\s+\S/.test(p) || (fixed < 8 && p.length > 40))) continue;
      const known = parts.map((p) => find(p, deep + 1));
      if (fixed < 3 && known.includes(null)) continue;
      known.forEach((k, i) => k === null && missing.add(parts[i]));
      return to.replace(/\{(\d)\}/g, (_, n: string) => known[Number(n) - 1] ?? parts[Number(n) - 1]);
    }
    if (sentences.length > 1) {
      const list = sentences.map((s) => find(s, deep + 1));
      if (list.some((s) => s !== null)) {
        list.forEach((s, i) => s === null && missing.add(sentences[i]));
        return list.map((s, i) => s ?? sentences[i]).join(' ');
      }
      return null;
    }
    // A list such as "Rice, onions and garlic".
    const items = text.split(/(, | and )/);
    if (items.length > 1) {
      const list = items.map((s, i) => (i % 2 ? (s === ' and ' ? ' ও ' : s) : find(s, deep + 1)));
      if (list.every((s) => s !== null)) return list.join('');
    }
    return null;
  };

  const missing = new Set<string>();
  const before = new Map<string, string>();
  const say = (text: string): string => {
    if (!HAS_LETTERS.test(text)) return text;
    const known = before.get(text);
    if (known !== undefined) return known;
    const [, lead, core, tail] = /^(\s*)([\s\S]*?)(\s*)$/.exec(text)!;
    const plain = core.replace(/\s+/g, ' ');
    const found = find(plain);
    if (found === null) missing.add(plain);
    const said = found === null ? text : lead + found + tail;
    // Numbers that change all the time would fill the memory.
    if (before.size > 4000) before.clear();
    before.set(text, said);
    return said;
  };
  return { say, missing };
}

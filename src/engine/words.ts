// Ported from PluginFinder's NameWords.swift and String.matchKey.

/** Lowercased, without diacritics. */
export const fold = (s: string): string => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();

/** "Pro-Q 3" -> "proq3". */
export const matchKey = (s: string): string => fold(s).replace(/[^\p{L}\p{N}]/gu, '');

export const isNumeric = (s: string): boolean => /^\p{N}+$/u.test(s);

const collator = new Intl.Collator('en', { numeric: true, sensitivity: 'base' });
/** Like the Finder: "Pro-Q 4" before "Pro-Q 10". */
export const compareNames = (a: string, b: string): number => collator.compare(a, b);

/**
 * Lowercased words; punctuation, camel case and letter/digit changes separate them, so "LA-2A"
 * and "LA2A" are both ["la", "2", "a"] and "AUGraphicEQ" is ["au", "graphic", "eq"].
 */
export function nameWords(text: string): string[] {
  return (
    text
      .normalize('NFD')
      .replace(/\p{M}/gu, '')
      .replace(/(\p{Ll})(\p{Lu})/gu, '$1 $2')
      // "EQPro" -> "EQ", "Pro": the last capital of a run starts the next word.
      .replace(/(\p{Lu})(?=\p{Lu}\p{Ll})/gu, '$1 ')
      .replace(/(\p{L})(?=\p{N})/gu, '$1 ')
      .replace(/(\p{N})(?=\p{L})/gu, '$1 ')
      .toLowerCase()
      .match(/[\p{L}\p{N}]+/gu) ?? []
  );
}

/** "UAD Pultec EQP-1A" -> "Pultec EQP-1A", "CLA-76 (m)" -> "CLA-76". */
export const coreName = (name: string): string =>
  name.replace(/^(uadx?|uad-2)\s+/i, '').replace(/(\s*\([^)]*\))+\s*$/, '');

/** Words to find in a name, such as "de ess*"; a trailing * matches any word starting that way. */
export class NamePhrase {
  private readonly words: string[] = [];
  private readonly prefixes = new Set<number>();

  constructor(text: string) {
    for (const part of text.split(' ').filter(Boolean)) {
      const isPrefix = part.endsWith('*');
      const split = nameWords(isPrefix ? part.slice(0, -1) : part);
      this.words.push(...split);
      if (isPrefix && split.length) this.prefixes.add(this.words.length - 1);
    }
  }

  /** The positions the phrase takes in `name`, skipping those in `used`. */
  find(name: string[], used: ReadonlySet<number> = new Set()): number[] | undefined {
    if (!this.words.length) return undefined;
    for (let start = 0; start + this.words.length <= name.length; start++) {
      const range = this.words.map((_, i) => start + i);
      if (range.some((i) => used.has(i))) continue;
      if (this.words.every((w, i) => (this.prefixes.has(i) ? name[start + i]!.startsWith(w) : name[start + i] === w))) return range;
    }
    return undefined;
  }
}

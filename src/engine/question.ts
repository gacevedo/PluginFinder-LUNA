// Ported from PluginFinder's AskFallback.swift: what a question asks for, from its words alone.
import { problems, type Problem } from './knowledge';
import { allCategories, allCharacters, categoryTerms, characterTerms, covers, intersects, isInstrument, isSpace, type Category, type Character, type Plugin } from './types';
import { fold } from './words';

export interface Reading {
  category?: Category;
  /** In the order the question mentions them. */
  character: Character[];
  /** Words that might name hardware or a product. */
  words: string[];
  /** Character the named problem calls for: ranks, never excludes. */
  prefer: Character[];
  /** Every word of the question. */
  tokens: string[];
  /** Words for the job the named problem calls for: "fizzy" -> "harsh". */
  implied: string[];
}

export const newReading = (fields: Partial<Reading> = {}): Reading => ({ character: [], words: [], prefer: [], tokens: [], implied: [], ...fields });

const STOP_WORDS = new Set([
  'the', 'and', 'for', 'with', 'that', 'this', 'some', 'more', 'less', 'like', 'make', 'want', 'need', 'add', 'get', 'give',
  'plugin', 'plugins', 'sound', 'sounds', 'something', 'from', 'into', 'on', 'my', 'a', 'an', 'to', 'of', 'mix', 'master', 'track', 'song',
]);
/** Sources that are also category words; in a question they are the material. */
const MATERIAL = new Set(['guitar', 'guitars']);

export const tokenize = (text: string): string[] =>
  fold(text)
    .replace(/\bs[ -]sounds?\b|\besses\b/g, 'sibilance')
    .replace(/(^|\s)ess\b/g, ' sibilance') // not "de-ess"
    .replace(/\b(?:mic(?:rophone)?[ -])?pre[ -]?amp(?:s|lifiers?)?\b|\bmic[ -]pres?\b/g, 'preamp')
    .replace(/\bhip hop\b/g, 'hip-hop')
    .split(/[^\p{L}\p{N}-]+/u)
    .map((t) => t.replace(/^-+|-+$/g, ''))
    .filter(Boolean);

/** Exactly, or as a stem of at least four letters either way: "compress" ~ "compressor". */
export const matches = (token: string, term: string): boolean =>
  token === term || (token.length >= 4 && term.length >= 4 && (term.startsWith(token) || token.startsWith(term)));

function begins(phrase: string, at: number, tokens: string[], isExact = false): boolean {
  const words = phrase.split(' ').filter(Boolean);
  return words.length > 0 && at + words.length <= tokens.length && words.every((w, i) => (isExact ? tokens[at + i] === w : matches(tokens[at + i]!, w)));
}
export const mentions = (phrase: string, tokens: string[]): boolean => tokens.some((_, i) => begins(phrase, i, tokens));

/** How many of the jobs a plugin is known for the question mentions. */
export const jobsOf = (plugin: Plugin, reading: Reading): number => plugin.goodFor.filter((j) => mentions(j, [...reading.tokens, ...reading.implied])).length;

/**
 * The category is the first effect named, else one implied by a problem ("muddy" -> EQ) or a
 * space ("room" -> reverb), else an instrument, since those are usually the material.
 */
export function interpret(question: string): Reading {
  const tokens = tokenize(question);
  const result = newReading({ tokens: [...tokens] });
  let effect: Category | undefined;
  let problem: Problem | undefined;
  let instrument: Category | undefined;
  tokens.forEach((token, index) => {
    if (!MATERIAL.has(token)) {
      const category = allCategories.find((c) => categoryTerms(c).some((t) => matches(token, t)));
      if (category) {
        if (isInstrument(category)) instrument ??= category;
        else effect ??= category;
      } else if (!allCharacters.some((c) => characterTerms(c).includes(token))) {
        // "punchy" asks for a character, although it shares a stem with the problem word "punch".
        problem ??= problems.find((p) => p.words.some((w) => begins(w, index, tokens, p.isExact)));
      }
    }
    for (const c of allCharacters) {
      if (!result.character.includes(c) && characterTerms(c).some((t) => matches(token, t))) result.character.push(c);
    }
    if (token.length >= 3 && !STOP_WORDS.has(token)) result.words.push(token);
  });
  if (!effect && !problem && (mentions('clean up', tokens) || tokens.includes('cleanup'))) {
    // Repair work, not a clean character.
    effect = 'restoration';
    result.character = result.character.filter((c) => c !== 'clean');
    result.tokens.push('noise');
  }
  const named = problem as Problem | undefined; // assigned in the callback above
  result.category = effect ?? named?.category ?? (result.character.some(isSpace) ? 'reverb' : undefined) ?? instrument;
  if (named && named.category === result.category) {
    result.prefer = named.prefer;
    if (named.job) result.implied = tokenize(named.job);
  }
  return result;
}

/** Keeps the items with every wanted trait; if none has them all, those with any; else all. */
export function requiringCharacter<T>(wanted: Character[], items: T[], character: (item: T) => Character[]): T[] {
  if (!wanted.length) return items;
  const all = items.filter((i) => covers(character(i), wanted));
  if (all.length) return all;
  const some = items.filter((i) => intersects(wanted, character(i)));
  return some.length ? some : items;
}

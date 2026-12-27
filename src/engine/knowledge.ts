// Ported from PluginFinder's KnowledgeBase.swift. src/data/KnowledgeBase.json is a copy of
// PluginFinder's: change it there, then run `npm run sync`.
import json from '../data/KnowledgeBase.json';
import type { Category, Character } from './types';
import { isNumeric, matchKey, NamePhrase, nameWords } from './words';

export interface Hardware { name: string; match: NamePhrase[]; categories: Category[]; character: Character[]; goodFor: string[]; isUnit: boolean }
export interface Entry {
  vendor?: string; names: string[][]; titles: string[]; categories: Category[]; character: Character[];
  emulates: string[]; goodFor: string[]; isPopular: boolean;
}
export interface Problem { words: string[]; category: Category; prefer: Character[] }
export interface RecipeStep {
  category: Category; purpose: string; prefer: Character[]; job?: string; takesCharacter: boolean; isOptional: boolean;
  onlyFor: Character[]; notFor: Character[]; avoid: Character[];
}
export interface Recipe { title: string; words: string[]; leads: string[]; isForRecording: boolean; steps: RecipeStep[] }

interface Raw {
  hardware: { name: string; match: string[]; categories?: Category[]; character?: Character[]; goodFor?: string[]; unit?: boolean }[];
  plugins: { vendor?: string; names?: string[]; categories?: Category[]; character?: Character[]; emulates?: string[]; goodFor?: string[]; popular?: boolean }[];
  problems: { words: string[]; category: Category; prefer?: Character[] }[];
  recipes: { title: string; words: string[]; leads?: string[]; recording?: boolean; steps: (Partial<RecipeStep> & { category: Category; purpose: string; optional?: boolean })[] }[];
  vendorAliases: Record<string, string[]>;
  unnamedVendor?: string;
  notSold: string[];
}
const raw = json as unknown as Raw;

export const hardware: Hardware[] = raw.hardware.map((h) => ({
  name: h.name, match: h.match.map((m) => new NamePhrase(m)), categories: h.categories ?? [], character: h.character ?? [],
  goodFor: h.goodFor ?? [], isUnit: h.unit ?? true,
}));
export const entries: Entry[] = raw.plugins.map((p) => ({
  vendor: p.vendor, titles: p.names ?? [], names: (p.names ?? []).map(nameWords), categories: p.categories ?? [],
  character: p.character ?? [], emulates: p.emulates ?? [], goodFor: p.goodFor ?? [], isPopular: p.popular ?? false,
}));
export const problems: Problem[] = raw.problems.map((p) => ({ prefer: [], ...p }));
export const recipes: Recipe[] = raw.recipes.map((r) => ({
  title: r.title, words: r.words, leads: r.leads ?? [], isForRecording: r.recording ?? false,
  steps: r.steps.map((s) => ({
    category: s.category, purpose: s.purpose, prefer: s.prefer ?? [], job: s.job, takesCharacter: s.takesCharacter ?? false,
    isOptional: s.optional ?? false, onlyFor: s.onlyFor ?? [], notFor: s.notFor ?? [], avoid: s.avoid ?? [],
  })),
}));
export const { unnamedVendor, notSold } = raw;

const VARIANTS = new Set(['v', 'mk', 'mkii', 'mkiii', 'ii', 'iii', 'se', 'legacy', 'mono', 'stereo', 'm', 's', 'mix', 'master', 'live']);

/** What is left after `known`, skipping version numbers between its words; undefined if `words` doesn't start with it. */
function remainder(words: string[], known: string[]): string[] | undefined {
  let at = 0;
  for (const [i, word] of known.entries()) {
    if (i > 0) while (at < words.length && words[at] !== word && isNumeric(words[at]!)) at++;
    if (words[at] !== word) return undefined;
    at++;
  }
  return words.slice(at);
}

/** True when a plugin's name words are one of the entry's names, give or take a version or variant. */
export const entryCovers = (entry: Entry, words: string[]): boolean =>
  entry.names.some((known) => remainder(words, known)?.every((w) => isNumeric(w) || VARIANTS.has(w)) ?? false);

function vendorNames(vendor: string | undefined): string[] {
  const key = matchKey(vendor ?? '');
  if (!key) return [];
  return [key, ...Object.entries(raw.vendorAliases).filter(([, v]) => v.some((a) => matchKey(a) === key)).map(([k]) => matchKey(k))];
}

function matchesVendor(entry: Entry, names: string[]): boolean {
  if (entry.vendor === undefined) return true;
  const wanted = matchKey(entry.vendor);
  return names.some((n) => n.includes(wanted) || wanted.includes(n));
}

export function findEntry(words: string[], vendor: string | undefined): Entry | undefined {
  const vendors = vendorNames(vendor);
  return entries.find((e) => entryCovers(e, words) && matchesVendor(e, vendors));
}

/** The entry for a vendor's whole range, if any. */
export function vendorEntry(vendor: string | undefined): Entry | undefined {
  if (vendor === undefined) return undefined;
  const vendors = vendorNames(vendor);
  return entries.find((e) => e.vendor !== undefined && !e.names.length && matchesVendor(e, vendors));
}

/** Hardware named in a plugin name, and the positions of the words that named it. */
export function hardwareIn(words: string[]): { units: Hardware[]; used: Set<number> } {
  const units: Hardware[] = [];
  const used = new Set<number>();
  for (const unit of hardware) {
    const found = unit.match.map((m) => m.find(words)).filter((r) => r !== undefined);
    if (found.length) units.push(unit);
    found.flat().forEach((i) => used.add(i));
  }
  return { units, used };
}

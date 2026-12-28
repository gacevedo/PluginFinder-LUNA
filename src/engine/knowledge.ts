// Reads src/data/KnowledgeBase.json: what PluginFinder knows about plugins, hardware, problems and
// chains. It began as the PluginFinder Mac app's, and is now this project's own.
import json from '../data/KnowledgeBase.json';
import type { Category, Character } from './types';
import { isNumeric, matchKey, NamePhrase, nameWords } from './words';

export interface Hardware { name: string; match: NamePhrase[]; categories: Category[]; character: Character[]; goodFor: string[]; isUnit: boolean }
export interface Entry {
  vendor?: string; names: string[][]; categories: Category[]; character: Character[];
  emulates: string[]; goodFor: string[];
}
export interface Problem {
  words: string[]; category: Category; prefer: Character[];
  /** Only these words, not their stems: "thin" isn't "thing", nor "slapback" a "slap bass". */
  isExact: boolean;
  /** The job to look for in a plugin's `goodFor`, when the question's own word isn't one. */
  job?: string;
}
export interface RecipeStep {
  category: Category; purpose: string; prefer: Character[]; job?: string; takesCharacter: boolean; isOptional: boolean;
  onlyFor: Character[]; notFor: Character[]; avoid: Character[];
}
export interface Recipe { title: string; words: string[]; leads: string[]; isForRecording: boolean; isMixOnly: boolean; outranks: boolean; isVoice: boolean; steps: RecipeStep[] }

/** For a track with one of these words in its name; the first that fits wins, so "bass drum" comes before "bass". */
export interface TrackHint { words: string[]; examples: string[] }

/** How presets for a chain's source are named and tagged. */
export interface PresetSource {
  chains: string[]; words: string[]; tags: string[];
  /** Words that make a preset fit better, or less well. */
  better: string[]; worse: string[];
}

interface Raw {
  presetSources: PresetSource[];
  trackHints: TrackHint[];
  hardware: { name: string; match: string[]; categories?: Category[]; character?: Character[]; goodFor?: string[]; unit?: boolean }[];
  plugins: { vendor?: string; names?: string[]; categories?: Category[]; character?: Character[]; emulates?: string[]; goodFor?: string[] }[];
  problems: { words: string[]; category: Category; prefer?: Character[]; exact?: boolean; job?: string }[];
  recipes: { title: string; words: string[]; leads?: string[]; recording?: boolean; mixOnly?: boolean; outranks?: boolean; voice?: boolean; steps: (Partial<RecipeStep> & { category: Category; purpose: string; optional?: boolean })[] }[];
  vendorAliases: Record<string, string[]>;
}
const raw = json as unknown as Raw;

export const hardware: Hardware[] = raw.hardware.map((h) => ({
  name: h.name, match: h.match.map((m) => new NamePhrase(m)), categories: h.categories ?? [], character: h.character ?? [],
  goodFor: h.goodFor ?? [], isUnit: h.unit ?? true,
}));
export const entries: Entry[] = raw.plugins.map((p) => ({
  vendor: p.vendor, names: (p.names ?? []).map(nameWords), categories: p.categories ?? [],
  character: p.character ?? [], emulates: p.emulates ?? [], goodFor: p.goodFor ?? [],
}));
export const { trackHints, presetSources } = raw;
export const problems: Problem[] = raw.problems.map((p) => ({
  words: p.words, category: p.category, prefer: p.prefer ?? [], isExact: p.exact ?? false, job: p.job,
}));
export const recipes: Recipe[] = raw.recipes.map((r) => ({
  title: r.title, words: r.words, leads: r.leads ?? [], isForRecording: r.recording ?? false,
  isMixOnly: r.mixOnly ?? false, outranks: r.outranks ?? false, isVoice: r.voice ?? false,
  steps: r.steps.map((s) => ({
    category: s.category, purpose: s.purpose, prefer: s.prefer ?? [], job: s.job, takesCharacter: s.takesCharacter ?? false,
    isOptional: s.optional ?? false, onlyFor: s.onlyFor ?? [], notFor: s.notFor ?? [], avoid: s.avoid ?? [],
  })),
}));
/** What a chain can be for: "vocal", "drums". */
export const sources: ReadonlySet<string> = new Set(recipes.flatMap((r) => r.words));
/** The ones that are a voice. */
export const voices: ReadonlySet<string> = new Set(recipes.filter((r) => r.isVoice).flatMap((r) => r.words));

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

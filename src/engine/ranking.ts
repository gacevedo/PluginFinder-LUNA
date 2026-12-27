// Ported from PluginFinder's PluginCatalog.swift, PluginSearch.swift and AskEngine.plan: which
// plugins fit a question, best first, picked without a model.
import { collapse, mergePlatforms, spreadSuites, variantCount, type Scored } from './family';
import { sources, voices } from './knowledge';
import { interpret, jobsOf, requiringCharacter, type Reading } from './question';
import { allCategories, allCharacters, categoryTerms, characterTerms, count, intersects, isInstrument, type Plugin } from './types';
import { compareNames, fold, matchKey, nameWords } from './words';

const byName = (a: Scored, b: Scored): number => compareNames(a.plugin.name, b.plugin.name);
const byFavorite = (a: Scored, b: Scored): number => Number(b.plugin.isFavorite) - Number(a.plugin.isFavorite);

/** A word found only inside a name, not at the start of one of its words. */
const INSIDE_NAME = 30;

/** How well one lowercase word matches a plugin; 0 when it doesn't. */
function wordScore(token: string, plugin: Plugin): number {
  const key = matchKey(token);
  const name = fold(plugin.name);
  if (name.startsWith(token)) return 100;
  if (name.split(/[^\p{L}\p{N}]+/u).some((w) => w && w.startsWith(token))) return 60;
  if (key && matchKey(plugin.name).includes(key)) return INSIDE_NAME;
  const vendor = fold(plugin.vendor ?? '');
  if (vendor && vendor.startsWith(token)) return 20;
  if (plugin.categories.some((c) => categoryTerms(c).some((t) => t.startsWith(token)))) return 15;
  if (plugin.character.some((c) => characterTerms(c).some((t) => t.startsWith(token)))) return 12;
  if (modelsNamed(plugin, token, key)) return 12;
  if (key && vendor && matchKey(vendor).includes(key)) return 10;
  return plugin.tags.some((t) => fold(t).startsWith(token)) ? 8 : 0;
}

const modelsNamed = (plugin: Plugin, word: string, key: string): boolean =>
  plugin.emulates.some((h) => nameWords(h).some((w) => w.startsWith(word)) || (key.length >= 3 && matchKey(h).includes(key)));

/** Three letters or fewer are inside too many names to mean one: "rap" is in "AUGraphicEQ". */
const isShort = (word: string): boolean => /^\p{L}{1,3}$/u.test(word);

function nameOrVendorHas(plugin: Plugin, word: string): boolean {
  const key = matchKey(word);
  if (nameWords(plugin.name).some((w) => w.startsWith(word))) return true;
  if (key.length >= 3 && !isShort(word) && matchKey(plugin.name).includes(key)) return true;
  return plugin.vendor !== undefined && fold(plugin.vendor).startsWith(word);
}

/** True when a question word names this plugin, its vendor or the hardware it models. */
export const names = (plugin: Plugin, word: string): boolean => nameOrVendorHas(plugin, word) || modelsNamed(plugin, word, matchKey(word));

/** The question's words that could name a product: not category or character words. */
export const nameableWords = (reading: Reading): string[] =>
  reading.words.filter((w) => !allCategories.some((c) => categoryTerms(c).includes(w)) && !allCharacters.some((c) => characterTerms(c).includes(w)));

/** How well a plugin fits a question that names a category; undefined outside that category. */
export function fitScore(plugin: Plugin, reading: Reading): number | undefined {
  if (!reading.category || !plugin.categories.includes(reading.category)) return undefined;
  let score = 4 * count(reading.character, plugin.character) + 2 * count(reading.prefer, plugin.character);
  const jobs = jobsOf(plugin, reading);
  if (jobs > 0) score += 4 + jobs;
  for (const word of reading.words) {
    const match = wordScore(word, plugin);
    if (isShort(word) && match === INSIDE_NAME && !names(plugin, word)) continue;
    score += match >= 12 ? 3 : match > 0 ? 1 : 0;
  }
  if (plugin.categories[0] === reading.category) score += 2;
  if (plugin.vendor !== 'Apple') score += 1;
  return score;
}

/** Plugins in the question's category, best first, one per family. */
export function candidates(plugins: Plugin[], reading: Reading): Plugin[] {
  const scored = plugins.flatMap((plugin) => {
    const score = fitScore(plugin, reading);
    return score === undefined ? [] : [{ plugin, score }];
  });
  const sorted = collapse(requiringCharacter(reading.character, scored, (s) => s.plugin.character)).sort(
    (a, b) => b.score - a.score || byFavorite(a, b) || a.plugin.categories.length - b.plugin.categories.length || byName(a, b),
  );
  return spreadSuites(sorted).map((s) => s.plugin);
}

/** Plugins of any category with the character asked for ("something warm"). */
function characterMatches(plugins: Plugin[], reading: Reading): Plugin[] {
  const having = plugins.filter((p) => intersects(reading.character, p.character));
  const scored = requiringCharacter(reading.character, having, (p) => p.character).map((plugin) => ({ plugin, score: count(reading.character, plugin.character) }));
  return collapse(scored).sort((a, b) => b.score - a.score || byFavorite(a, b) || byName(a, b)).map((s) => s.plugin);
}

/** Plugins a question names by hardware, name or vendor. */
function namedMatches(plugins: Plugin[], reading: Reading): Plugin[] {
  const words = nameableWords(reading);
  // "Abbey Road vocal" doesn't mean Vocal Rider: a source counts only next to another word that matches.
  const telling = words.filter((w) => !sources.has(w));
  const scored = plugins.flatMap((plugin) => {
    if (telling.length && !telling.some((w) => names(plugin, w))) return [];
    const matched = words.filter((w) => names(plugin, w)).length;
    // "1176": plugins called 1176 before a channel strip that contains one.
    return matched ? [{ plugin, score: 100 * matched + words.filter((w) => nameOrVendorHas(plugin, w)).length }] : [];
  });
  return mergePlatforms(scored)
    .sort((a, b) => b.score - a.score || byFavorite(a, b) || variantCount(a.plugin.name) - variantCount(b.plugin.name) || byName(a, b))
    .map((s) => s.plugin);
}

const VOICE_WORDS = new Set(['vocal', 'vocals', 'voice', 'voices', 'nectar']);
/** Moves plugins made for voices ("Vocal Rider") last, for a question about something else. */
export const voicesLast = (found: Plugin[]): Plugin[] => {
  const isForVoice = (p: Plugin): boolean => nameWords(p.name).some((w) => VOICE_WORDS.has(w));
  return [...found.filter((p) => !isForVoice(p)), ...found.filter(isForVoice)];
};
const isAboutOther = ({ tokens }: Reading): boolean => tokens.some((t) => sources.has(t)) && !tokens.some((t) => voices.has(t) || VOICE_WORDS.has(t));

/** True when the question is only this plugin's maker, or how its name starts: "fabfilter", "native". */
function isByMaker(plugin: Plugin, question: string): boolean {
  const key = matchKey(question);
  return key.length >= 3 && matchKey(plugin.vendor ?? '').startsWith(key);
}

/**
 * Up to `limit` plugins for a question that isn't about a chain. As in PluginFinder, a maker's
 * name alone lists everything by that maker: a cut there reads as a plugin that isn't installed.
 */
export function suggest(question: string, plugins: Plugin[], limit = 5): Plugin[] {
  const reading = interpret(question);
  let found: Plugin[] = [];
  if (!reading.category || isInstrument(reading.category)) {
    found = namedMatches(plugins, reading);
    if (!reading.category && !reading.character.length && found.some((p) => isByMaker(p, question))) {
      return found.filter((p, i) => i < limit || isByMaker(p, question));
    }
    if (!found.length && reading.category) found = candidates(plugins, reading);
    if (!found.length) found = characterMatches(plugins, reading);
    // "Lo-fi drums" with no lo-fi plugin: something to rough them up with.
    if (!found.length && reading.character.includes('lofi')) {
      found = candidates(plugins, { ...reading, category: 'saturation', character: [], prefer: ['tape', 'vintage', 'analog', 'aggressive'] });
    }
  } else {
    found = candidates(plugins, reading);
  }
  // Before the cut, so that they don't take the others' places.
  if (isAboutOther(reading)) found = voicesLast(found);
  found = found.slice(0, 12);
  // "Harsh resonances": a plugin known for both leads, before one known only for resonances.
  const jobs = new Map(found.map((p) => [p, jobsOf(p, reading)]));
  const most = Math.max(1, ...jobs.values());
  const sorted = [...found.filter((p) => jobs.get(p) === most), ...found.filter((p) => jobs.get(p) !== most)];
  return (isAboutOther(reading) ? voicesLast(sorted) : sorted).slice(0, limit);
}

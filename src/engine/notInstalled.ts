// Ported from PluginFinder's NotInstalled.swift: well-known plugins that fit and aren't here.
import { entries, entryCovers, hardware, notSold, unnamedVendor, type Entry } from './knowledge';
import { jobsOf, tokenize, type Reading } from './question';
import { fitScore, nameableWords } from './ranking';
import { covers, intersects, newPlugin, type Plugin } from './types';
import { compareNames, coreName, matchKey, nameWords } from './words';

function asPlugin(entry: Entry, title: string): Plugin {
  const vendor = entry.vendor ?? unnamedVendor;
  return newPlugin({
    id: `not-installed|${vendor ?? ''}|${title}`, name: title, vendor, isInstalled: false, categories: entry.categories, character: entry.character,
    emulates: entry.emulates, goodFor: [...entry.goodFor, ...hardware.filter((h) => entry.emulates.includes(h.name)).flatMap((h) => h.goodFor)],
  });
}

// Stricter than for installed plugins: with hundreds of products, prefixes would match almost any sentence.
function namesTitle(title: string, words: string[], isWholeQuestion: boolean): boolean {
  const key = matchKey(title);
  if (key.length <= 3 && !isWholeQuestion) return false;
  const long = nameWords(title).filter((w) => w.length >= 7);
  return words.some((w) => matchKey(w) === key || long.includes(w));
}

function namesHardware(unit: string, words: string[]): boolean {
  const parts = nameWords(unit);
  return words.some((w) => {
    const key = matchKey(w);
    return (w.length >= 4 && parts.includes(w)) || (key.length >= 3 && /\p{N}/u.test(key) && matchKey(unit).includes(key));
  });
}

/** "Output" is also an everyday word, so it needs "by" or "from". */
function mentionsVendor(vendor: string, tokens: string[]): boolean {
  const words = tokenize(vendor);
  return words.length > 0 && tokens.some((_, i) =>
    words.every((w, n) => tokens[i + n] === w) && (words.join() !== 'output' || ['by', 'from'].includes(tokens[i - 1] ?? '')));
}

/** Clear fits only: known for the job, having the character, or named in the question. */
export function notInstalled(reading: Reading, installed: Plugin[], limit = 2): Plugin[] {
  const nameable = nameableWords(reading);
  const modeled = new Set(installed.flatMap((p) => p.emulates));
  const fits: { entry: Entry; plugin: Plugin; score: number; vendorNamed: boolean }[] = [];
  for (const entry of entries) {
    if (!entry.names.length || notSold.includes(entry.vendor ?? '')) continue;
    const named = entry.titles.find((t) => namesTitle(t, nameable, reading.tokens.length === 1));
    const plugin = asPlugin(entry, named ?? entry.titles[0]!);
    const vendorNamed = mentionsVendor(plugin.vendor ?? '', reading.tokens);
    const hardwareNamed = plugin.emulates.some((h) => namesHardware(h, nameable));
    let score = 0;
    if (reading.category) {
      const fit = fitScore(plugin, reading);
      if (fit === undefined) continue;
      const hasCharacter = reading.character.length > 0 && covers(plugin.character, reading.character);
      const suitsProblem = !reading.character.length && intersects(reading.prefer, plugin.character);
      if (!(jobsOf(plugin, reading) > 0 || hasCharacter || suitsProblem || vendorNamed || hardwareNamed)) continue;
      score = fit;
    } else if (!named && !vendorNamed && !hardwareNamed) continue;
    score += (named ? 20 : 0) + (vendorNamed ? 20 : 0) + (hardwareNamed ? 10 : 0);
    if (!named && !vendorNamed && plugin.emulates.some((h) => modeled.has(h))) continue;
    fits.push({ entry, plugin, score, vendorNamed });
  }
  fits.sort((a, b) =>
    b.score - a.score || Number(b.entry.isPopular) - Number(a.entry.isPopular) ||
    a.plugin.categories.length - b.plugin.categories.length || compareNames(a.plugin.name, b.plugin.name));
  const owned = fits.length ? installed.map((p) => nameWords(coreName(p.name))) : [];
  const result: Plugin[] = [];
  for (const fit of fits) {
    if (result.length >= limit) break;
    if (!fit.vendorNamed && result.some((p) => p.vendor === fit.plugin.vendor)) continue;
    if (!owned.some((words) => entryCovers(fit.entry, words))) result.push(fit.plugin);
  }
  return result;
}

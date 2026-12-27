// Ported from PluginFinder's PluginFamily.swift: one plugin per family of versions.
import type { Plugin } from './types';
import { coreName, isNumeric, matchKey, nameWords } from './words';

export interface Scored { plugin: Plugin; score: number }

const VARIANTS = new Set(['legacy', 'se', 'mono', 'stereo', 'mix', 'master', 'mastering', 'ms', 'mst', 'live', 'classic']);
/** Words only one of a plugin's UAD and UADx names may carry. */
const PLATFORM_WORDS = new Set(['ua', 'compressor', 'reverb', 'tape', 'recorder', 'master', 'preamp', 'and', 'eq']);

export const variantCount = (name: string): number => nameWords(name).filter((w) => VARIANTS.has(w)).length;

function coreWords(name: string): string[] {
  const words = nameWords(name);
  return words.filter((w, i) => {
    const next = words[i + 1];
    if (VARIANTS.has(w) || (w === 'v' && next !== undefined && isNumeric(next))) return false;
    return !(w.length === 1 && isNumeric(w)); // "Pro-Q 3", the "2" of "V2"
  });
}

function familyKey(plugin: Plugin): string {
  const vendor = matchKey((plugin.vendor ?? '').replace(/\s*\(.*\)/g, ''));
  const unit = plugin.emulates.map(matchKey).sort()[0];
  return unit ? `${vendor}|hw:${unit}` : `${vendor}|${coreWords(coreName(plugin.name)).join(' ')}`;
}

function platformKey(plugin: Plugin): string | undefined {
  if (!plugin.platform) return undefined;
  return nameWords(coreName(plugin.name)).filter((w) => !PLATFORM_WORDS.has(w)).join(' ') || undefined;
}

/** Keeps one of a plugin's UAD and UADx versions: the higher scored, else the favorite, else UADx, which needs no UA hardware. */
export function mergePlatforms<T extends Scored>(items: T[]): T[] {
  const score = (i: T): number => 2 * i.score + (i.plugin.isFavorite ? 1 : 0);
  const best = new Map<string, { uad?: number; uadx?: number }>();
  for (const item of items) {
    const key = platformKey(item.plugin);
    if (!key) continue;
    const scores = best.get(key) ?? {};
    const platform = item.plugin.platform!;
    scores[platform] = Math.max(scores[platform] ?? -Infinity, score(item));
    best.set(key, scores);
  }
  return items.filter((item) => {
    const scores = best.get(platformKey(item.plugin) ?? '');
    if (scores?.uad === undefined || scores.uadx === undefined) return true;
    return (item.plugin.platform === 'uadx') === scores.uadx >= scores.uad;
  });
}

/**
 * One per family: the highest scored, then a favorite, then one that runs without UA hardware, then
 * the plainest name, then the shortest. PluginFinder has no rule for the hardware: in LUNA, UA's
 * native names ("LA-2A Tube Compressor") are too unlike the UAD-2 ones for mergePlatforms.
 */
export function collapse<T extends Scored>(items: T[]): T[] {
  const merged = mergePlatforms(items);
  const rank = ({ plugin, score }: T): number[] => [score, plugin.isFavorite ? 1 : 0, plugin.platform === 'uad' ? 0 : 1, -variantCount(plugin.name), -plugin.name.length];
  const best = new Map<string, T>();
  for (const item of merged) {
    const key = familyKey(item.plugin);
    const current = best.get(key);
    if (!current || compareRanks(rank(item), rank(current)) > 0) best.set(key, item);
  }
  const kept = new Set(best.values());
  return merged.filter((i) => kept.has(i));
}

function compareRanks(a: number[], b: number[]): number {
  const i = a.findIndex((x, n) => x !== b[n]);
  return i < 0 ? 0 : a[i]! - b[i]!;
}

/** Among equal scores, moves a suite's third and later modules ("Ozone 12 Imager") behind the others. */
export function spreadSuites<T extends Scored>(sorted: T[]): T[] {
  const counts = new Map<string, number>();
  const result: T[] = [];
  for (let start = 0; start < sorted.length; ) {
    let end = start;
    while (end < sorted.length && sorted[end]!.score === sorted[start]!.score) end++;
    const later: T[] = [];
    for (const item of sorted.slice(start, end)) {
      const parts = item.plugin.name.split(' ').filter(Boolean);
      if (parts.length >= 3 && /^\p{N}{1,2}$/u.test(parts[1]!)) {
        const suite = `${matchKey(item.plugin.vendor ?? '')}|${parts[0]!.toLowerCase()}`;
        counts.set(suite, (counts.get(suite) ?? 0) + 1);
        if (counts.get(suite)! > 2) { later.push(item); continue; }
      }
      result.push(item);
    }
    result.push(...later);
    start = end;
  }
  return result;
}

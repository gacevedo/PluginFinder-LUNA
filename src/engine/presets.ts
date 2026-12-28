// Which of a plugin's presets suit a step of a chain, going by their names and tags alone.
import { presetSources } from './knowledge';
import type { Category } from './types';

export interface Preset { uid: string; name: string; tags?: string[]; isFactory?: boolean; isFavorite?: boolean }
export interface Fit {
  preset: Preset;
  /** Good enough to start with unasked. */
  isSure: boolean;
}

const MAX_FITS = 12;
/** Effects rather than starting points. */
const WILD = [
  'absurd', 'aggresive', 'aggressive', 'agressive', 'angry', 'broken', 'chaos', 'crush', 'crushed', 'destroy', 'destroyed', 'destruction', 'destructo', 'dist', 'distort', 'distorted', 'distortion', 'extreme', 'freak', 'fx', 'industrial', 'insane',
  'lo fi', 'lofi', 'megaphone', 'nuke', 'nuked', 'parallel', 'phone', 'radio', 're mic', 'robot', 'slam', 'slammed', 'smash', 'smashed', 'special', 'telephone', 'trash',
  'trashed', 'weird', 'wet', 'wild',
];
/** Of several that fit alike, the one that does less is the better start. */
const GENTLE = ['average', 'basic', 'clean', 'easy', 'gentle', 'glue', 'leveler', 'light', 'medium', 'natural', 'smooth', 'subtle', 'tight', 'transparent', 'warm'];
/** An EQ or repair preset changes what its maker's recording needed: a "Vocal Presence" boost is no answer to rumble. */
const NEVER_SURE: ReadonlySet<Category> = new Set(['eq', 'filter', 'restoration']);

const plain = (text: string): string => ` ${text.toLowerCase().replace(/['’]/g, '').replace(/([a-z])(\d)/g, '$1 $2').replace(/[^a-z0-9]+/g, ' ').trim()} `;
const has = (name: string, words: string[]): boolean => words.some((w) => name.includes(` ${w} `));

/** The preset to start with, when one is a safe guess. */
export const suggestedPreset = (fits: Fit[]): Preset | undefined => (fits[0]?.isSure ? fits[0].preset : undefined);

/** The presets that fit, best first. `chain` is its title. */
export function fittingPresets(presets: Preset[], chain: string, category: Category): Fit[] {
  const source = presetSources.find((s) => s.chains.includes(chain));
  if (!source) return [];
  const others = presetSources.filter((s) => s !== source).flatMap((s) => s.words).filter((w) => !source.words.includes(w) && !source.better.includes(w));
  const fits = presets.flatMap((preset) => {
    const name = plain(preset.name);
    const isNamed = has(name, source.words);
    const isTagged = source.tags.some((t) => preset.tags?.includes(t));
    // The longest name wins: a "Kick Drum" is for the kick, and "Bass Drum" isn't for the bass.
    const isWorse = has(name, source.worse);
    const isOther = has(name, others.filter((o) => !source.words.some((w) => o.includes(w) || w.includes(o))));
    if ((!isNamed && !isTagged) || (!isNamed && (isOther || isWorse)) || / default /.test(name)) return [];
    const isWild = has(name, WILD) || (category !== 'gate' && has(name, ['gate', 'gated']));
    const score = (isNamed ? 10 : 4) + (isTagged ? 2 : 0) + (has(name, source.better) ? 4 : 0) + (has(name, GENTLE) ? 2 : 0) + (preset.tags?.includes('Best Of') ? 1 : 0)
      // The user's own come first.
      + (preset.isFavorite ? 5 : 0) + (preset.isFactory === false ? 5 : 0) - (isWorse ? 8 : 0) - (isOther ? 6 : 0) - (isWild ? 8 : 0);
    return [{ preset, score, isSure: isNamed && !isWorse && !isOther && !isWild && !NEVER_SURE.has(category) }];
  });
  return fits
    .sort((a, b) => Number(b.isSure) - Number(a.isSure) || b.score - a.score || a.preset.name.localeCompare(b.preset.name))
    .slice(0, MAX_FITS)
    .map(({ preset, isSure }) => ({ preset, isSure }));
}

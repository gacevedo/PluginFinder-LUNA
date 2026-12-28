import { describe, expect, it } from 'vitest';
import { presetSources, recipes } from '../src/engine/knowledge';
import { fittingPresets, suggestedPreset, type Preset } from '../src/engine/presets';
import type { Category } from '../src/engine/types';

const named = (...names: string[]): Preset[] => names.map((name) => ({ uid: name, name, isFactory: true }));
const best = (chain: string, presets: Preset[], category: Category = 'compressor') => suggestedPreset(fittingPresets(presets, chain, category))?.name;

describe('presets for a step', () => {
  it('knows every chain', () => {
    const known = presetSources.flatMap((s) => s.chains);
    expect(recipes.map((r) => r.title).filter((t) => !known.includes(t))).toEqual([]);
    expect(known.filter((t) => !recipes.some((r) => r.title === t))).toEqual([]);
  });

  it.each<[string, string[], string | undefined]>([
    ['Vocal chain', ['Bass Squeeze', 'Background Vocals', 'Lead Vocal', 'Snare Snap'], 'Lead Vocal'],
    ['Vocal chain', ['Belting Vocal', 'Smooth Vocal'], 'Smooth Vocal'],
    ['Vocal chain', ['Background Vocals', 'Tight BG Vocal Plate'], undefined],
    ['Backing vocal chain', ['Lead Vocal', 'BG Vox', 'Background Vocals'], 'Background Vocals'],
    ['Vocal chain', ['Vocal Megaphone', 'Vocal Destructo', 'Default'], undefined],
    ['Kick chain', ['Drum Bus', 'Kick Drum', 'Snare'], 'Kick Drum'],
    ['Bass chain', ['Bass Drum Extra Punch', 'P-Bass'], 'P-Bass'],
    ['Bass chain', ['Bass Drum Extra Punch'], undefined],
    ['Drum bus chain', ['Kick Drum', 'Parallel Drum Bus', 'Gate Drums', 'Drum Bus - Glue'], 'Drum Bus - Glue'],
    ['Guitar chain', ['Acoustic Guitar', 'Bass Guitar', 'Electric Guitar'], 'Electric Guitar'],
    ['Acoustic guitar chain', ['Electric Guitar', 'Acoustic Gtr Space'], 'Acoustic Gtr Space'],
    ['Master chain', ['Vocal Buss', 'Gentle Mix Bus'], 'Gentle Mix Bus'],
    ['Dialogue chain', ['Lead Vocal'], undefined],
  ])('%s from %j: %s', (chain, names, expected) => expect(best(chain, named(...names))).toBe(expected));

  it('offers an EQ preset without choosing it', () => {
    const fits = fittingPresets(named('Vocal Presence'), 'Vocal chain', 'eq');
    expect(fits.map((f) => f.preset.name)).toEqual(['Vocal Presence']);
    expect(suggestedPreset(fits)).toBeUndefined();
  });

  it('offers what is only tagged for the source, after what is named for it', () => {
    const fits = fittingPresets([{ uid: 'a', name: 'Hi-Fi Shine', tags: ['Vocal'] }, { uid: 'b', name: 'Snare Shine', tags: ['Vocal'] }, { uid: 'c', name: 'Vocal Presence' }], 'Vocal chain', 'saturation');
    expect(fits.map((f) => [f.preset.uid, f.isSure])).toEqual([['c', true], ['a', false]]);
  });

  it("puts the user's own first", () => {
    expect(best('Vocal chain', [...named('Smooth Vocal'), { uid: 'mine', name: 'My vocal', isFactory: false }])).toBe('My vocal');
  });
});

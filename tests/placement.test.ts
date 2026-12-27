import { describe, expect, it } from 'vitest';
import { classify } from '../src/engine/classifier';
import { trackHints } from '../src/engine/knowledge';
import { arrange, type Slot } from '../src/engine/placement';
import { EXAMPLES, examplesFor } from '../src/engine/tracks';
import { newPlugin, type Category } from '../src/engine/types';
import { answer } from '../src/luna';
import { inventories } from './evals';

const channel = (...categories: Slot['category'][]): Slot[] => Array.from({ length: 8 }, (_, i) => ({ category: i in categories ? categories[i] : null }));

/** Carries it out as LUNA would, checking that nothing lands on another plugin. */
function result(slots: Slot[], adding: Category[]): string[] | undefined {
  const plan = arrange(slots, adding);
  if (!plan) return undefined;
  const now: string[] = slots.map((s) => (s.category === null ? '' : (s.category ?? '?')));
  for (const [from, to] of plan.moves) {
    expect(now[to]).toBe('');
    now[to] = now[from]!;
    now[from] = '';
  }
  plan.added.forEach((slot, i) => {
    expect(now[slot]).toBe('');
    now[slot] = `+${adding[i]}`;
  });
  return now.slice(0, now.findLastIndex(Boolean) + 1);
}

describe('placing plugins', () => {
  it.each<[string, Slot[], Category[], string[]]>([
    ['an empty channel', channel(), ['eq', 'compressor'], ['+eq', '+compressor']],
    ['an EQ goes before the compressor and the reverb', channel('compressor', 'reverb'), ['eq'], ['+eq', 'compressor', 'reverb']],
    ['a compressor goes between', channel('eq', 'reverb'), ['compressor'], ['eq', '+compressor', 'reverb']],
    ['a limiter goes last', channel('eq', 'compressor'), ['limiter'], ['eq', 'compressor', '+limiter']],
    ['the same kind goes after', channel('eq', 'compressor'), ['eq'], ['eq', '+eq', 'compressor']],
    ['plugins it does not know stay before', channel(undefined, undefined), ['eq'], ['?', '?', '+eq']],
    ['an unusual order is kept', channel('reverb', 'compressor'), ['limiter'], ['reverb', 'compressor', '+limiter']],
    ['a chain is woven in', channel('compressor', 'reverb'), ['eq', 'deEsser', 'saturation'], ['+eq', 'compressor', '+deEsser', '+saturation', 'reverb']],
    ['a chain keeps its own order', channel(), ['compressor', 'eq'], ['+compressor', '+eq']],
    ['a gap is used before anything moves', channel(null, 'compressor'), ['eq'], ['+eq', 'compressor']],
    ['room is made upward when there is none below', channel(null, 'eq', 'eq', 'eq', 'eq', 'eq', 'eq', 'reverb'), ['compressor'], ['eq', 'eq', 'eq', 'eq', 'eq', 'eq', '+compressor', 'reverb']],
  ])('%s', (_, slots, adding, expected) => {
    expect(result(slots, adding)).toEqual(expected);
  });

  it('moves as few as it can', () => {
    expect(arrange(channel('compressor', null, 'reverb'), ['eq'])!.moves).toEqual([[0, 1]]);
  });

  it('says when there is no room', () => {
    expect(arrange(channel('eq', 'eq', 'eq', 'eq', 'eq', 'eq', 'eq'), ['eq', 'reverb'])).toBeUndefined();
  });

  it('leaves frozen plugins where they are', () => {
    const slots = channel('compressor', 'reverb').map((s) => ({ ...s, isFixed: s.category !== null }));
    expect(arrange(slots, ['eq'])).toBeUndefined();
    expect(result(slots, ['limiter'])).toEqual(['compressor', 'reverb', '+limiter']);
  });
});

describe('suggestions for a track', () => {
  it.each([
    ['Lead Vox', 'Vocal chain'], ['LeadVox_01', 'Vocal chain'], ['BGV L', 'Backing vocal chain'], ['Kick In', 'Kick chain'], ['Bass Drum', 'Kick chain'],
    ['SN top', 'Snare chain'], ['Drums', 'Drum bus chain'], ['Bass DI', 'Bass chain'], ['Ac Gtr', 'Acoustic guitar chain'], ['EGTR 2', 'Guitar chain'],
    ['Synths', 'Synth chain'], ['Piano', 'Piano chain'], ['Strings', 'Strings chain'], ['Podcast host', 'Dialogue chain'],
  ])('%s: %s', (name, first) => expect(examplesFor(name)[0]).toBe(first));

  it('goes by the instrument LUNA hears when the name says nothing', () => {
    expect(examplesFor('Audio 3', 'Electric Guitar')[0]).toBe('Guitar chain');
    expect(examplesFor('Bass', 'Electric Guitar')[0]).toBe('Bass chain');
    expect(examplesFor('Audio 3', null)).toBe(EXAMPLES);
    expect(examplesFor('MAIN', undefined, true)[0]).toBe('Mastering chain');
  });

  const studio = inventories.studio.flatMap(([vendor, names]) => names.map((name) => classify(newPlugin({ id: vendor + name, name, vendor }))));
  it.each([...new Set([...EXAMPLES, ...trackHints.flatMap((h) => h.examples)])])('has an answer to its own suggestion: %s', (example) => {
    const { problem, title } = answer(example, studio);
    expect(problem).toBeUndefined();
    expect(title !== undefined, title).toBe(/chain$|limiter$/i.test(example));
  });
});

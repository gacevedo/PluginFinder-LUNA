// Grades the engine on the questions in evals.ts, against made-up plugins.
import { describe, expect, it } from 'vitest';
import { buildChain, chainFor } from '../src/engine/chain';
import { classify } from '../src/engine/classifier';
import { recipes } from '../src/engine/knowledge';
import { suggest } from '../src/engine/ranking';
import { newPlugin, type Plugin } from '../src/engine/types';
import { pluginKey } from '../src/memory';
import { cases, chains, inventories, notChains } from './evals';

const plugins = (inventory: 'studio' | 'starter' = 'studio'): Plugin[] =>
  inventories[inventory].flatMap(([vendor, names]) =>
    names.map((name) => {
      const platform = /^UADx /.test(name) ? 'uadx' : /^UAD /.test(name) ? 'uad' : undefined;
      return classify(newPlugin({ id: `${vendor} ${name}`, name, vendor, platform }));
    }),
  );
const catalogs = { studio: plugins('studio'), starter: plugins('starter') };

describe('PluginFinder evals', () => {
  it.each(cases)('$question ($inventory)', ({ question, inventory = 'studio', first, includes = [], excludes = [] }) => {
    const answer = suggest(question, catalogs[inventory]).map((p) => p.name);
    expect(first).toContain(answer[0]);
    expect(answer).toEqual(expect.arrayContaining(includes));
    expect(answer.filter((n) => excludes.includes(n))).toEqual([]);
  });

  it.each(chains)('chain: $question ($inventory)', ({ question, inventory = 'studio', steps }) => {
    const names = buildChain(question, catalogs[inventory])?.steps.map((s) => s.plugin.name) ?? [];
    expect(names, names.join(', ')).toHaveLength(steps.length);
    steps.forEach((step, i) => expect(step).toContain(names[i]));
  });

  it.each(notChains)('not a chain: %s', (question) => {
    expect(buildChain(question, catalogs.studio)).toBeUndefined();
  });

  it('lists everything by a maker, but keeps other answers short', () => {
    const all = catalogs.studio.filter((p) => p.vendor === 'FabFilter').map((p) => p.name).sort();
    expect(all).toContain('Timeless 3');
    expect(suggest('Fabfilter', catalogs.studio).map((p) => p.name).sort()).toEqual(all);
    expect(suggest('warm', catalogs.studio).length).toBeLessThanOrEqual(5);
  });

  it('gives every plugin a category', () => {
    expect([...catalogs.studio, ...catalogs.starter].filter((p) => !p.categories.length).map((p) => p.name)).toEqual([]);
  });

  it.each(['abbey road vocal', 'radio ready vocal', 'hip hop drums'])('finds nothing by a stray word: %s', (question) => {
    expect(suggest(question, catalogs.studio)).toEqual([]);
    expect(chainFor(question)).toBeDefined();
  });

  it('puts plugins made for voices last on anything else', () => {
    const nectar = classify(newPlugin({ id: 'n', name: 'Nectar 5 Compressor', vendor: 'iZotope', isFavorite: true }));
    const some = [nectar, ...catalogs.studio.filter((p) => ['Pro-C 2', 'Vocal Rider'].includes(p.name))];
    expect(suggest('compress the bass', some).map((p) => p.name)[0]).toBe('Pro-C 2');
    expect(suggest('compress the bass', [nectar])).toEqual([nectar]);
    expect(suggest('even out a vocal', some)).not.toEqual([]);
    expect(buildChain('piano chain', some)!.steps[0]!.plugin.name).toBe('Pro-C 2');
    expect(buildChain('vocal chain', some)!.steps[0]!.plugin.name).not.toBe('Pro-C 2');
  });

  it.each(recipes.map((r) => r.title))('%s is found by its own title', (title) => {
    expect(chainFor(title)).toBe(title);
  });

  it('gives every step of a chain its own key', () => {
    for (const { title } of recipes) {
      const { steps } = buildChain(`bright vintage ${title}`, catalogs.studio)!;
      expect(new Set(steps.map((s) => s.key)).size, title).toBe(steps.length);
      expect(new Set(steps.map((s) => s.purpose)).size, title).toBe(steps.length); // the panel tells steps apart by it
    }
  });
});

describe('swapping a step', () => {
  const step = (question: string, purpose: string, picks = {}) => buildChain(question, catalogs.studio, picks)!.steps.find((s) => s.purpose === purpose)!;
  const compressor = 'Even out the level';

  it('offers other plugins for the step, its own pick first', () => {
    const { plugin, options } = step('vocal chain', compressor);
    expect(options[0]).toBe(plugin);
    expect(options.length).toBeGreaterThan(3);
    expect(options.every((p) => p.categories.includes('compressor'))).toBe(true);
    expect(options.map((p) => p.name)).not.toContain('OTT'); // multiband
  });

  it('offers more than the character asked for, after it', () => {
    const names = step('vintage vocal chain', compressor).options.map((p) => p.name);
    expect(names[0]).not.toBe('Pro-C 2');
    expect(names).toContain('Pro-C 2');
  });

  it('starts with the remembered pick, for that chain only', () => {
    const { key, options } = step('vocal chain', compressor);
    const pick = options[2]!;
    const picks = { [key!]: pluginKey(pick) };
    const again = step('vocal chain', compressor, picks);
    expect(again.plugin).toBe(pick);
    expect(again.options).toEqual(options);
    expect(step('vintage vocal chain', compressor, picks).plugin).toBe(step('vintage vocal chain', compressor).plugin);
    expect(step('dialogue chain', compressor, picks).plugin).toBe(step('dialogue chain', compressor).plugin);
  });

  it('puts what the question says before the remembered pick', () => {
    const pick = catalogs.studio.find((p) => p.name === 'Pro-C 2')!;
    const picks = { [step('vocal chain', compressor).key!]: pluginKey(pick) };
    expect(step('vocal chain', compressor, picks).plugin).toBe(pick);
    const named = step('vocal chain with an 1176', compressor, picks);
    expect(named.plugin.name).toBe('CLA-76');
    expect(named.key).toBeUndefined();
    expect(step('vocal chain without Pro-C', compressor, picks).plugin).not.toBe(pick);
  });

  it('ignores a pick that is no longer there', () => {
    const { key, plugin } = step('vocal chain', compressor);
    expect(step('vocal chain', compressor, { [key!]: 'gone||gone' }).plugin).toBe(plugin);
  });
});

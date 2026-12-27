// Grades the engine on PluginFinder's own eval questions, against the same made-up plugins.
import { describe, expect, it } from 'vitest';
import { buildChain } from '../src/engine/chain';
import { classify } from '../src/engine/classifier';
import { suggest } from '../src/engine/ranking';
import { newPlugin, type Plugin } from '../src/engine/types';
import { cases, chains, inventories, notChains } from './evals.generated';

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
});

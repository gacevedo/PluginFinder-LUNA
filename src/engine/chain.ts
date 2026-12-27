// Ported from PluginFinder's AskChain.swift: "vintage vocal chain" to one plugin per step.
import { hardware, recipes, type Recipe } from './knowledge';
import { notInstalled } from './notInstalled';
import { interpret, matches, mentions, newReading, tokenize, type Reading } from './question';
import { candidates, nameableWords, names } from './ranking';
import { allCategories, categoryTerms, intersects, type Category, type Character, type Plugin } from './types';
import { matchKey } from './words';

export interface ChainStep { purpose: string; plugin: Plugin }
export interface Chain { title: string; steps: ChainStep[] }

export const UNCLEAR_CHAIN = 'Say what the chain is for: a vocal, drums, bass, guitar, dialogue or the master.';

const RECORDING = new Set(['record', 'recording', 'recordings', 'tracking']);
const CHAIN_WORDS = new Set(['chain', 'chains', 'recipe', 'recipes']);
/** Words around a source that say nothing about a plugin, though some names contain them. */
const FILLERS = new Set([
  'best', 'good', 'great', 'nice', 'what', 'which', 'should', 'use', 'using', 'help', 'setup', 'lead', 'studio', 'home', 'live', 'session', 'bus', 'buss',
]);
const sources = new Set(recipes.flatMap((r) => r.words));

/** True for "vocal chain" and "a recipe for drums", not for "side chain". */
export const isChainAsked = ({ tokens }: Reading): boolean =>
  tokens.some((t, i) => CHAIN_WORDS.has(t) && !(t.startsWith('chain') && tokens[i - 1] === 'side'));

/** True when the question has exactly these words in a row. */
const holds = (phrase: string, tokens: string[]): boolean => ` ${tokens.join(' ')} `.includes(` ${phrase} `);
const leads = (recipe: Recipe, tokens: string[]): boolean => recipe.leads.some((l) => holds(l, tokens));
const isRecording = (reading: Reading): boolean => reading.tokens.some((t) => RECORDING.has(t));

function recipeFor(reading: Reading): Recipe | undefined {
  const usable = recipes.filter((r) => !r.isForRecording || isRecording(reading));
  // A master stays a master whatever is in it; then the word itself before its stem.
  return usable.find((r) => leads(r, reading.tokens))
    ?? usable.find((r) => r.words.some((w) => holds(w, reading.tokens)))
    ?? usable.find((r) => r.words.some((w) => mentions(w, reading.tokens)));
}

/** True for "vocal recording" or "warm vocal": a source, and no effect, problem or product. */
function isChainImplied(reading: Reading, plugins: Plugin[]): boolean {
  if (reading.category && !(reading.category === 'drums' && isRecording(reading))) return false;
  if (reading.tokens.some((t) => /^side-?chain/.test(t)) || mentions('side chain', reading.tokens)) return false;
  if (!reading.words.some((w) => sources.has(w)) && !(!reading.character.length && recipes.some((r) => leads(r, reading.tokens)))) return false;
  const question = matchKey(reading.tokens.join(''));
  if (plugins.some((p) => matchKey(p.name) === question)) return false;
  // "Record a vocal with an 1176": the named gear is a step of the chain, not the whole answer.
  if (reading.tokens.includes('with') && isRecording(reading)) return true;
  const rest = { ...reading, words: nameableWords(reading).filter((w) => !sources.has(w) && !RECORDING.has(w) && !FILLERS.has(w)) };
  return !rest.words.some((w) => plugins.some((p) => names(p, w))) && !notInstalled(rest, plugins).length;
}

/** What the question rules out: "without a limiter", "no de-esser", "dry". */
function readUnwanted(reading: Reading): { categories: Set<Category>; includes: (p: Plugin) => boolean; rest: Reading } {
  const kept: string[] = [];
  const dropped: string[] = [];
  let isDropping = false;
  for (const token of reading.tokens) {
    if (['without', 'no', 'minus', 'except'].includes(token)) isDropping = true;
    else if (isDropping && (['with', 'but', 'for', 'on'].includes(token) || (CHAIN_WORDS.has(token) && token !== 'recipes'))) isDropping = false;
    (isDropping ? dropped : kept).push(token);
  }
  const categories = new Set<Category>(allCategories.filter((c) => dropped.some((t) => categoryTerms(c).some((term) => matches(t, term)))));
  if (kept.includes('dry')) categories.add('reverb').add('delay');
  const ruledOut = interpret(dropped.join(' '));
  const words = nameableWords(ruledOut).filter((w) => !['without', 'minus', 'except'].includes(w));
  return {
    categories,
    includes: (p) => intersects(ruledOut.character, p.character) || words.some((w) => names(p, w)),
    rest: dropped.length ? interpret(kept.join(' ')) : reading,
  };
}

/** Undefined when the question isn't about a chain, no recipe matches it, or no step has a plugin. */
export function buildChain(question: string, plugins: Plugin[], suggestsNotInstalled = true): Chain | undefined {
  const asked = interpret(question);
  if (!isChainAsked(asked) && !isChainImplied(asked, plugins)) return undefined;
  const recipe = recipeFor(asked);
  if (!recipe) return undefined;
  const unwanted = readUnwanted(asked);
  const reading = unwanted.rest;
  // Words naming hardware, a product or a vendor steer the picks; those naming the recipe don't.
  const named = nameableWords(reading).filter((w) =>
    !CHAIN_WORDS.has(w) && !RECORDING.has(w) && !FILLERS.has(w) && !sources.has(w) && !recipe.words.some((r) => mentions(r, [w])));

  const used = new Set<string>();
  const steps: ChainStep[] = [];
  for (const step of recipe.steps) {
    if (step.onlyFor.length && !intersects(step.onlyFor, reading.character)) continue;
    if (intersects(step.notFor, reading.character) || unwanted.categories.has(step.category)) continue;
    const wanted = newReading({
      category: step.category,
      prefer: step.prefer,
      // "Vintage" colors a chain; its corrective steps stay clean.
      character: step.takesCharacter ? reading.character : [],
      tokens: step.job ? tokenize(step.job) : [],
      words: named,
    });
    const free = plugins.filter((p) => !used.has(p.id) && !unwanted.includes(p));
    const avoided: Character[] = step.avoid.filter((c) => !reading.character.includes(c));
    const isAvoided = (p: Plugin): boolean => intersects(avoided, p.character);
    const plugin =
      candidates(free, wanted).find((p) => {
        // "With an 1176" isn't a wish for the preamp of a channel strip that also has an 1176.
        const emulates = p.emulates.filter((n) => !hardware.some((h) => h.name === n && h.categories.length > 0 && !h.categories.includes(step.category)));
        return named.some((w) => names({ ...p, emulates }, w));
      })
      ?? candidates(free.filter((p) => !isAvoided(p)), wanted)[0]
      ?? (suggestsNotInstalled && !step.isOptional
        ? notInstalled(wanted, plugins).find((p) => !used.has(p.id) && !unwanted.includes(p) && !isAvoided(p))
        : undefined);
    if (!plugin) continue;
    used.add(plugin.id);
    steps.push({ purpose: step.purpose, plugin });
  }
  return steps.length ? { title: recipe.title, steps } : undefined;
}

// First ported from PluginFinder's AskChain.swift: "vintage vocal chain" to one plugin per step.
import { pluginKey, type Picks } from '../memory';
import { hardware, recipes, sources, type Recipe } from './knowledge';
import { interpret, matches, mentions, newReading, tokenize, type Reading } from './question';
import { candidates, nameableWords, names, voicesLast } from './ranking';
import { allCategories, allCharacters, categoryTerms, characterTerms, intersects, unique, type Category, type Character, type Plugin } from './types';

export interface ChainStep {
  /** What a remembered pick is saved under; missing when the question named the plugin. */
  key?: string;
  purpose: string;
  category: Category;
  plugin: Plugin;
  /** What else could do the step, best first: PluginFinder's own pick leads, whatever `plugin` is. */
  options: Plugin[];
}
export interface Chain {
  title: string;
  steps: ChainStep[];
  /** The purposes of steps that no plugin here can do. */
  missing: string[];
}

const MAX_OPTIONS = 8;

export const UNCLEAR_CHAIN = 'Say what the chain is for: a vocal, drums, bass, guitar, piano, synth, strings, dialogue or the master.';

const RECORDING = new Set(['record', 'recording', 'recordings', 'tracking']);
const CHAIN_WORDS = new Set(['chain', 'chains', 'recipe', 'recipes']);
/** Words around a source that say nothing about a plugin, though some names contain them. */
const FILLERS = new Set([
  'best', 'good', 'great', 'nice', 'what', 'which', 'should', 'use', 'using', 'help', 'setup', 'lead', 'studio', 'home', 'live', 'session', 'bus', 'buss',
  'how', 'can', 'could', 'would', 'does', 'put', 'have', 'you', 'our', 'any', 'recommend', 'recommended', 'ideas', 'please', 'processing', 'effects', 'tracks',
  'songs', 'main', 'male', 'female', 'electric',
  'pop', 'rock', 'jazz', 'metal', 'indie', 'folk', 'country', 'soul', 'rnb', 'edm', 'house', 'techno', 'trap', 'rap', 'hip-hop', 'ballad',
]);
const leadWords = new Set(recipes.flatMap((r) => r.leads.flatMap((l) => l.split(' '))));
/** Words that name a chain or its source, or say nothing about a plugin. */
const isNeutral = (w: string): boolean => CHAIN_WORDS.has(w) || RECORDING.has(w) || FILLERS.has(w) || sources.has(w) || leadWords.has(w);

/** True for "vocal chain" and "a recipe for drums", not for "side chain". */
export const isChainAsked = ({ tokens }: Reading): boolean =>
  tokens.some((t, i) => CHAIN_WORDS.has(t) && !(t.startsWith('chain') && tokens[i - 1] === 'side'));

/** True when the question has exactly these words in a row. */
const holds = (phrase: string, tokens: string[]): boolean => ` ${tokens.join(' ')} `.includes(` ${phrase} `);
const leads = (recipe: Recipe, tokens: string[]): boolean => recipe.leads.some((l) => holds(l, tokens));
const isRecording = (reading: Reading): boolean => reading.tokens.some((t) => RECORDING.has(t));

function recipeFor(reading: Reading): Recipe | undefined {
  const usable = recipes.filter((r) => (isRecording(reading) ? !r.isMixOnly : !r.isForRecording));
  // A master stays a master whatever is in it; then the word itself before its stem.
  return usable.find((r) => r.outranks && leads(r, reading.tokens))
    ?? usable.find((r) => leads(r, reading.tokens))
    ?? usable.find((r) => r.words.some((w) => holds(w, reading.tokens)))
    ?? usable.find((r) => r.words.some((w) => mentions(w, reading.tokens)));
}

/**
 * True for "vocal recording" or "warm vocal": a source, and no effect, problem or product. A word
 * it doesn't know may well be a problem ("the vocal sounds woolly"), which a whole chain won't fix.
 */
function isChainImplied(reading: Reading): boolean {
  if (reading.category && !(reading.category === 'drums' && isRecording(reading))) return false;
  if (reading.tokens.some((t) => /^side-?chain/.test(t)) || mentions('side chain', reading.tokens)) return false;
  if (!reading.words.some((w) => sources.has(w)) && !(!reading.character.length && recipes.some((r) => leads(r, reading.tokens)))) return false;
  // "Record a vocal with an 1176": the named gear is a step of the chain, not the whole answer.
  if (reading.tokens.includes('with') && isRecording(reading)) return true;
  const isCharacter = (w: string): boolean => allCharacters.some((c) => characterTerms(c).some((t) => matches(w, t)));
  return nameableWords(reading).every((w) => isNeutral(w) || isCharacter(w));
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

/**
 * Undefined when the question isn't about a chain or no recipe matches it. `picks` are the user's
 * earlier choices, by step; a pick is left aside when the question rules it out or names another.
 */
export function buildChain(question: string, plugins: Plugin[], picks: Picks = {}): Chain | undefined {
  const asked = interpret(question);
  if (!isChainAsked(asked) && !isChainImplied(asked)) return undefined;
  const recipe = recipeFor(asked);
  if (!recipe) return undefined;
  const unwanted = readUnwanted(asked);
  const reading = unwanted.rest;
  // Words naming hardware, a product or a vendor steer the picks; those naming the recipe don't.
  const named = nameableWords(reading).filter((w) => !isNeutral(w) && !recipe.words.some((r) => mentions(r, [w])));

  const used = new Set<string>();
  const steps: ChainStep[] = [];
  const missing: string[] = [];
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
    const allowed = free.filter((p) => !intersects(avoided, p.character));
    const asNamed = candidates(free, wanted).find((p) => {
      // "With an 1176" isn't a wish for the preamp of a channel strip that also has an 1176.
      const emulates = p.emulates.filter((n) => !hardware.some((h) => h.name === n && h.categories.length > 0 && !h.categories.includes(step.category)));
      return named.some((w) => names({ ...p, emulates }, w));
    });
    const fits = [
      ...candidates(allowed, wanted),
      // "Vintage" narrows what comes first, not what can be swapped in.
      ...(wanted.character.length ? candidates(allowed, { ...wanted, character: [] }) : []),
    ];
    const ranked = unique([...(asNamed ? [asNamed] : []), ...(recipe.isVoice ? fits : voicesLast(fits))]);
    if (!ranked.length) {
      if (!step.isOptional) missing.push(step.purpose);
      continue;
    }
    // A pick made for a vintage chain says nothing about a modern one, and one that a name decided about neither.
    const key = asNamed ? undefined : [recipe.title, step.category, ...(step.onlyFor.length ? step.onlyFor : []), ...[...wanted.character].sort()].join('|');
    const saved = key === undefined ? undefined : picks[key];
    const picked = saved === undefined ? undefined : free.find((p) => p.categories.includes(step.category) && pluginKey(p) === saved);
    const options = ranked.slice(0, MAX_OPTIONS);
    if (picked && !options.includes(picked)) options.push(picked);
    const plugin = picked ?? options[0]!;
    used.add(plugin.id);
    steps.push({ key, purpose: step.purpose, category: step.category, plugin, options });
  }
  return { title: recipe.title, steps, missing };
}

/** The chain for the source a question mentions, to offer when nothing else came of it. */
export const chainFor = (question: string): string | undefined => recipeFor(interpret(question))?.title;

// What to suggest for a track before anything is asked, from its name and from the instrument LUNA hears on it.
import { trackHints } from './knowledge';
import { nameWords } from './words';

export const EXAMPLES = ['Vocal chain', 'Vintage vocal chain', 'Drum bus chain', 'Mastering chain', 'Fix a muddy vocal', 'Warm tape saturation'];

const hintFor = (text: string): string[] | undefined => {
  const words = ` ${nameWords(text).join(' ')} `;
  return trackHints.find((h) => h.words.some((w) => words.includes(` ${w} `)))?.examples;
};

/** The name comes first: the user chose it. */
export const examplesFor = (name: string | undefined, detected?: string | null, isMaster = false): string[] =>
  (isMaster ? hintFor('master') : (hintFor(name ?? '') ?? hintFor(detected ?? ''))) ?? EXAMPLES;

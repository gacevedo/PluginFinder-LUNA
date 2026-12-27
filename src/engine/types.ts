// Ported from PluginFinder's PluginCategory.swift and Plugin.swift. The order of both tables
// matters: the first category whose search terms match a word wins.

interface CategoryInfo { name: string; terms: string[]; instrument?: true }

export const CATEGORIES = {
  eq: { name: 'EQ', terms: ['eq', 'equalizer', 'equaliser'] },
  filter: { name: 'Filter', terms: ['filter'] },
  compressor: { name: 'Compressor', terms: ['compressor', 'compression', 'dynamics'] },
  limiter: { name: 'Limiter', terms: ['limiter', 'clipper', 'maximizer', 'dynamics'] },
  gate: { name: 'Gate', terms: ['gate', 'expander', 'dynamics'] },
  deEsser: { name: 'De-esser', terms: ['deesser', 'de-esser', 'sibilance'] },
  transient: { name: 'Transient', terms: ['transient', 'shaper'] },
  saturation: { name: 'Saturation', terms: ['saturation', 'distortion', 'color', 'colour', 'drive'] },
  preamp: { name: 'Preamp', terms: ['preamp', 'pre-amp'] },
  enhancer: { name: 'Exciter', terms: ['exciter', 'enhancer'] },
  channelStrip: { name: 'Channel Strip', terms: ['channel', 'strip', 'suite'] },
  amp: { name: 'Amp', terms: ['amp', 'amplifier', 'cabinet', 'guitar'] },
  reverb: { name: 'Reverb', terms: ['reverb', 'verb'] },
  delay: { name: 'Delay', terms: ['delay', 'echo'] },
  modulation: { name: 'Modulation', terms: ['modulation', 'chorus', 'flanger', 'phaser'] },
  pitch: { name: 'Pitch', terms: ['pitch', 'tuning', 'tune'] },
  stereo: { name: 'Stereo', terms: ['stereo', 'spatial', 'imager', 'width'] },
  restoration: { name: 'Restoration', terms: ['restoration', 'denoise', 'repair'] },
  analyzer: { name: 'Analyzer', terms: ['analyzer', 'analyser', 'meter'] },
  utility: { name: 'Utility', terms: ['utility', 'tool'] },
  synth: { name: 'Synth', terms: ['synth', 'synthesizer'], instrument: true },
  sampler: { name: 'Sampler', terms: ['sampler'], instrument: true },
  drums: { name: 'Drums', terms: ['drums', 'percussion'], instrument: true },
  instrument: { name: 'Instrument', terms: ['instrument'], instrument: true },
} as const satisfies Record<string, CategoryInfo>;

export type Category = keyof typeof CATEGORIES;
export const allCategories = Object.keys(CATEGORIES) as Category[];
export const categoryTerms = (c: Category): readonly string[] => CATEGORIES[c].terms;
export const isInstrument = (c: Category): boolean => 'instrument' in CATEGORIES[c];

const CHARACTERS = {
  vintage: ['vintage'], modern: ['modern'], clean: ['clean', 'transparent'], colored: ['colored', 'coloured', 'color', 'colour'],
  warm: ['warm'], bright: ['bright'], smooth: ['smooth'], punchy: ['punchy'], aggressive: ['aggressive'], lofi: ['lofi', 'lo-fi'],
  creative: ['creative'],
  analog: ['analog'], digital: ['digital'], tape: ['tape'], tube: ['tube', 'valve'], fet: ['fet'], opto: ['opto', 'optical'],
  vca: ['vca'], variMu: ['varimu', 'vari-mu'], diodeBridge: ['diode'], transformer: ['transformer'], passive: ['passive'],
  console: ['console'],
  plate: ['plate'], spring: ['spring'], hall: ['hall'], room: ['room'], chamber: ['chamber'], shimmer: ['shimmer'],
  linearPhase: ['linear'], dynamic: ['dynamic'], multiband: ['multiband'],
} as const;

export type Character = keyof typeof CHARACTERS;
export const allCharacters = Object.keys(CHARACTERS) as Character[];
export const characterTerms = (c: Character): readonly string[] => CHARACTERS[c];
const SPACES: ReadonlySet<Character> = new Set(['plate', 'spring', 'hall', 'room', 'chamber', 'shimmer']);
export const isSpace = (c: Character): boolean => SPACES.has(c);

const CHARACTER_NAMES: Partial<Record<Character, string>> = {
  lofi: 'lo-fi', fet: 'FET', vca: 'VCA', variMu: 'vari-mu', diodeBridge: 'diode bridge', linearPhase: 'linear phase',
};
export const characterName = (c: Character): string => CHARACTER_NAMES[c] ?? c;

export type PluginKind = 'effect' | 'instrument' | 'midiEffect' | 'other';

export interface Plugin {
  id: string;
  name: string;
  vendor?: string;
  kind?: PluginKind;
  tags: string[];
  /** Universal Audio sells many plugins twice: for its DSP hardware (uad) and native (uadx). */
  platform?: 'uad' | 'uadx';
  isInstalled: boolean;
  isFavorite: boolean;
  categories: Category[];
  character: Character[];
  /** Hardware it models, such as "Teletronix LA-2A". */
  emulates: string[];
  /** Jobs it is known for, in a question's words. */
  goodFor: string[];
}

export const newPlugin = (fields: Pick<Plugin, 'id' | 'name'> & Partial<Plugin>): Plugin => ({
  tags: [], isInstalled: true, isFavorite: false, categories: [], character: [], emulates: [], goodFor: [], ...fields,
});

export const intersects = <T>(a: Iterable<T>, b: readonly T[]): boolean => count(a, b) > 0;
export const count = <T>(a: Iterable<T>, b: readonly T[]): number => [...new Set(a)].filter((x) => b.includes(x)).length;
export const covers = <T>(all: readonly T[], wanted: readonly T[]): boolean => wanted.every((x) => all.includes(x));
export const unique = <T>(items: Iterable<T>): T[] => [...new Set(items)];

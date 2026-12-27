// Ported from PluginFinder's PluginClassifier.swift, without preset names and the user's edits.
import { findEntry, hardware, hardwareIn, vendorEntry } from './knowledge';
import { isInstrument, unique, type Category, type Character, type Plugin, type PluginKind } from './types';
import { coreName, NamePhrase, nameWords } from './words';

interface Rule {
  phrases: string[];
  categories?: Category[];
  character?: Character[];
  /** Count only when nothing else is known: "Tape" alone means a saturator, "Tape Echo" a delay. */
  weak?: Category[];
}

// Earlier rules claim their words first, so "De-reverb" is restoration rather than reverb.
const RULES: Rule[] = [
  // Restoration first: its phrases contain other categories' words.
  { phrases: ['de noise*', 'denoise*', 'de click*', 'declick*', 'de hum', 'dehum*', 'de clip*', 'declip*', 'de crackle*', 'de plosive*', 'de reverb*', 'dereverb*', 'de bleed*', 'debleed*', 'noise reduc*', 'breath control', 'isolat*', 'restor*', 'repair*', 'spectral edit*'], categories: ['restoration'] },
  { phrases: ['de ess*', 'deess*', 'esser', 'sibilan*'], categories: ['deEsser'] },
  { phrases: ['transient*', 'envelope shap*'], categories: ['transient'] },
  { phrases: ['dynamic eq*', 'dynamic equal*'], categories: ['eq'], character: ['dynamic'] },
  { phrases: ['linear phase'], character: ['linearPhase'] },
  { phrases: ['multiband', 'multi band'], character: ['multiband'], weak: ['compressor'] },
  { phrases: ['noise gate*', 'gate*', 'expander*'], categories: ['gate'] },
  { phrases: ['limiter*', 'limiting', 'maximi*', 'ultramaximi*', 'clipper*', 'brickwall*'], categories: ['limiter'] },
  { phrases: ['comp', 'compress*', 'dynamics', 'leveler*', 'leveling*', 'squash*'], categories: ['compressor'] },
  { phrases: ['eq', 'eqs', 'equali*', 'equalis*', 'shelf', 'shelving', 'tilt'], categories: ['eq'] },
  { phrases: ['filter*', 'lowpass', 'hipass', 'highpass', 'bandpass', 'hpf', 'lpf'], categories: ['filter'] },
  { phrases: ['exciter*', 'enhanc*', 'vitaliz*', 'inflator', 'air'], categories: ['enhancer'], character: ['bright'] },
  { phrases: ['channel strip*', 'channel*', 'strip'], categories: ['channelStrip'] },
  { phrases: ['console*', 'desk'], character: ['console'], weak: ['channelStrip'] },
  { phrases: ['amp room*'], categories: ['amp'] }, // a guitar amp, not a room reverb
  { phrases: ['amp', 'amps', 'amplifier*', 'cab', 'cabs', 'cabinet*', 'guitar rig*'], categories: ['amp'] },
  { phrases: ['saturat*', 'distort*', 'overdrive*', 'fuzz*', 'crush*', 'bitcrush*', 'decimat*', 'harmonic*'], categories: ['saturation'] },
  { phrases: ['preamp*', 'pre amp*'], categories: ['preamp', 'saturation'] },
  { phrases: ['lo fi', 'lofi*'], categories: ['saturation'], character: ['lofi'] },
  { phrases: ['reverb*', 'verb', 'verbs'], categories: ['reverb'] },
  { phrases: ['plate', 'plates'], categories: ['reverb'], character: ['plate'] },
  { phrases: ['spring', 'springs'], categories: ['reverb'], character: ['spring'] },
  { phrases: ['chamber*'], categories: ['reverb'], character: ['chamber'] },
  { phrases: ['shimmer*'], categories: ['reverb'], character: ['shimmer'] },
  { phrases: ['hall', 'halls'], character: ['hall'], weak: ['reverb'] },
  { phrases: ['room', 'rooms'], character: ['room'], weak: ['reverb'] },
  { phrases: ['delay*', 'echo*', 'dly'], categories: ['delay'] },
  { phrases: ['chorus*', 'flang*', 'phaser*', 'tremolo*', 'vibrato*', 'rotary', 'leslie', 'ensemble', 'doubler*', 'dimension', 'modulat*'], categories: ['modulation'] },
  { phrases: ['auto tune*', 'autotune*', 'pitch*', 'tune', 'harmoniz*', 'harmonis*', 'formant*', 'transpos*', 'octav*'], categories: ['pitch'] },
  { phrases: ['stereo*', 'imager*', 'imaging', 'widen*', 'width', 'panner*', 'pan', 'spatial*', 'binaural*', 'surround*', 'mid side'], categories: ['stereo'] },
  { phrases: ['analy*', 'meter*', 'metering', 'scope*', 'spectrum*', 'tuner', 'loudness', 'lufs', 'correlat*'], categories: ['analyzer'] },
  { phrases: ['gain', 'trim', 'utility', 'utilities', 'tool', 'tools', 'phase', 'polarity'], categories: ['utility'] },
  { phrases: ['synth*'], categories: ['synth'] },
  { phrases: ['sampler*'], categories: ['sampler'] },
  { phrases: ['drum*', 'percussion*', 'kit'], categories: ['drums'] },
  { phrases: ['piano*', 'orchestra*', 'strings', 'keys', 'organ*', 'choir*'], categories: ['instrument'] },
  // Character words.
  { phrases: ['vintage', 'classic', 'retro'], character: ['vintage'] },
  { phrases: ['modern'], character: ['modern'] },
  { phrases: ['analog*', 'analogue*'], character: ['analog'] },
  { phrases: ['digital'], character: ['digital'] },
  { phrases: ['clean', 'transparent'], character: ['clean'] },
  { phrases: ['warm*'], character: ['warm'] },
  { phrases: ['tape*'], character: ['tape'], weak: ['saturation'] },
  { phrases: ['tube*', 'valve*'], character: ['tube'], weak: ['saturation'] },
  { phrases: ['fet'], character: ['fet'], weak: ['compressor'] },
  { phrases: ['opto*', 'optical'], character: ['opto'], weak: ['compressor'] },
  { phrases: ['vca'], character: ['vca'], weak: ['compressor'] },
  { phrases: ['vari mu', 'varimu', 'variable mu'], character: ['variMu'], weak: ['compressor'] },
  { phrases: ['passive'], character: ['passive'] },
];
const rules = RULES.map((r) => ({ ...r, phrases: r.phrases.map((p) => new NamePhrase(p)) }));

function matchKeywords(words: string[], excluded: ReadonlySet<number>): Required<Omit<Rule, 'phrases'>> {
  const used = new Set(excluded);
  const categories: Category[] = [];
  const character: Character[] = [];
  const weak: Category[] = [];
  for (const rule of rules) {
    let matched = false;
    for (const phrase of rule.phrases) {
      // Claim every occurrence, so a later rule can't reuse the same word.
      for (let range = phrase.find(words, used); range; range = phrase.find(words, used)) {
        range.forEach((i) => used.add(i));
        matched = true;
      }
    }
    if (!matched) continue;
    categories.push(...(rule.categories ?? []));
    character.push(...(rule.character ?? []));
    weak.push(...(rule.weak ?? []));
  }
  return { categories: unique(categories), character: unique(character), weak: unique(weak) };
}

/** AU tags, VST3 subcategories and the categories in LUNA's catalog, in lowercase. */
const TAGS: Record<string, Category> = {
  eq: 'eq', equalizer: 'eq', 'dynamics eq': 'eq', filter: 'filter', reverb: 'reverb', delay: 'delay', distortion: 'saturation',
  pitch: 'pitch', 'pitch shift': 'pitch', modulation: 'modulation', imaging: 'stereo', spatial: 'stereo', surround: 'stereo',
  panner: 'stereo', 'up-downmix': 'stereo', analyzer: 'analyzer', restoration: 'restoration', tools: 'utility', synth: 'synth',
  synthesizer: 'synth', sampler: 'sampler', drum: 'drums', drums: 'drums', piano: 'instrument',
};

function mapTags(tags: string[]): { categories: Category[]; character: Character[]; isDynamics: boolean } {
  const keys = tags.flatMap((t) => t.split('|')).map((t) => t.trim().toLowerCase());
  return {
    categories: unique(keys.map((k) => TAGS[k]).filter((c) => c !== undefined)),
    character: keys.includes('dynamics eq') ? ['dynamic'] : [],
    isDynamics: keys.includes('dynamics') || keys.includes('dynamics processor'),
  };
}

function fitKind(categories: Category[], kind: PluginKind | undefined): Category[] {
  if (kind === 'instrument') {
    const own = categories.filter(isInstrument);
    return own.length ? own : ['instrument'];
  }
  return kind === 'effect' || kind === 'midiEffect' ? categories.filter((c) => !isInstrument(c)) : categories;
}

/** Fills in categories, character, emulated hardware and known jobs. */
export function classify(plugin: Plugin): Plugin {
  const words = nameWords(coreName(plugin.name));
  const entry = findEntry(words, plugin.vendor);
  const { units, used } = hardwareIn(words);
  // Words naming hardware aren't keywords: "Tube Screamer" is a pedal, not a tube.
  const keywords = matchKeywords(words, used);
  const tags = mapTags(plugin.tags);

  let categories = unique(entry?.categories ?? []);
  if (!categories.length) {
    categories = [...units.flatMap((u) => u.categories), ...keywords.categories];
    if (!categories.length) categories = tags.categories;
    if (!categories.length) categories = keywords.weak;
    if (!categories.length) categories = vendorEntry(plugin.vendor)?.categories ?? [];
    if (!categories.length && tags.isDynamics) categories = ['compressor'];
    categories = fitKind(unique(categories), plugin.kind);
  }
  const emulates = unique([...(entry?.emulates ?? []), ...units.filter((u) => u.isUnit).map((u) => u.name)]);
  return {
    ...plugin,
    categories,
    character: unique([
      ...(entry?.character ?? []),
      ...units.flatMap((u) => u.character),
      // An entry's character is complete; the name only misleads.
      ...(entry?.character.length ? [] : keywords.character),
      ...tags.character,
    ]),
    emulates,
    goodFor: unique([...(entry?.goodFor ?? []), ...hardware.filter((h) => emulates.includes(h.name)).flatMap((h) => h.goodFor)]),
  };
}

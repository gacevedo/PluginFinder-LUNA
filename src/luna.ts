// What touches LUNA: reads the plugins that fit the focused channel, and inserts the picks.
// No DOM here, so tests run it against Luna.MockEngine. `Luna` is a global (vendor/luna.global.js).
import { buildChain, chainFor, isChainAsked, UNCLEAR_CHAIN } from './engine/chain';
import { classify } from './engine/classifier';
import { arrange } from './engine/placement';
import type { Preset } from './engine/presets';
import { interpret } from './engine/question';
import { suggest } from './engine/ranking';
import { newPlugin, type Category, type Plugin, type PluginKind } from './engine/types';
import { matchKey } from './engine/words';
import { busWith, categoryOf, isSpace, loadMix, sendsOf, sendsTo, slotsOf } from './channel';
import type { Picks } from './memory';
import { platformOf, stripVendor, vendorName } from './names';

export type Channel = Luna.Track | Luna.Bus;

export interface Catalog {
  plugins: Plugin[];
  /** Plugins left out because LUNA says they aren't authorized. */
  unauthorized: string[];
  /** Whether LUNA lists UAD-2 plugins, offered or not. */
  hasUad2: boolean;
}

export interface Item {
  plugin: Plugin;
  /** What else could go there, best first; holds `plugin` too. */
  options: Plugin[];
  /** What it is there for, which decides its place on the channel. */
  category?: Category;
  purpose?: string;
  /** What a remembered pick is saved under. */
  key?: string;
}

export interface Answer {
  /** "Vocal chain"; missing for a plain list. */
  title?: string;
  items: Item[];
  /** A chain's steps that no plugin here can do: "Tame sibilance". */
  missing?: string[];
  /** Shown instead of results. */
  problem?: string;
  /** A chain to offer along with the problem: "Bass chain". */
  offer?: string;
}

/** Best first, when one plugin is there in several formats. */
const FORMATS = ['uadx', 'au', 'vst3', 'vst', 'uad2'];
const formatRank = (id: string): number => {
  const at = FORMATS.indexOf(Luna.pluginFormat(id));
  return at < 0 ? FORMATS.length : at;
};

function kindOf(effectType: string | undefined): PluginKind {
  if (effectType?.includes('instrument')) return 'instrument';
  return effectType === 'midi' ? 'midiEffect' : 'effect';
}

/**
 * The plugins LUNA offers for an effect slot, on `channel` when there is one: LUNA itself leaves
 * out instruments and plugins that don't run in the channel's format. Load `luna.plugins` first.
 * LUNA lists UAD-2 plugins even while it refuses to load them, so `includesUad2` decides on those.
 */
export async function readCatalog(luna: Luna.Client, session?: Luna.Session, channel?: Channel, includesUad2 = true): Promise<Catalog> {
  const rows = await luna.plugins.query({
    insertType: 'effect_0',
    ...(session && channel ? { sessionUid: session.uid, channelUid: channel.id } : {}),
  });
  const best = new Map<string, Plugin>();
  const unauthorized: string[] = [];
  let hasUad2 = false;
  for (const row of rows) {
    const node = luna.plugins.byId(row.pluginId);
    if (node?.authorized.value === false) {
      unauthorized.push(row.name);
      continue;
    }
    const vendor = vendorName(row.manufacturer);
    const platform = platformOf(row.name, vendor);
    if (platform === 'uad') {
      hasUad2 = true;
      if (!includesUad2) continue;
    }
    const plugin = newPlugin({
      id: row.pluginId,
      name: stripVendor(row.name, vendor),
      vendor: vendor || undefined,
      kind: kindOf(node?.manifest.value?.effect_type),
      tags: row.categories,
      isFavorite: row.favorite,
      platform,
    });
    const key = `${matchKey(vendor)}|${plugin.platform ?? ''}|${matchKey(plugin.name)}`;
    const other = best.get(key);
    if (!other || formatRank(plugin.id) < formatRank(other.id)) best.set(key, { ...plugin, isFavorite: plugin.isFavorite || !!other?.isFavorite });
    else other.isFavorite ||= plugin.isFavorite;
  }
  return { plugins: [...best.values()].map(classify), unauthorized, hasUad2 };
}

export function answer(question: string, plugins: Plugin[], picks: Picks = {}): Answer {
  const chain = buildChain(question, plugins, picks);
  if (chain) {
    const { title, steps: items, missing } = chain;
    return items.length ? { title, items, missing } : { items, problem: `None of the plugins available here fit a ${chain.title.toLowerCase()}.` };
  }
  if (isChainAsked(interpret(question))) return { items: [], problem: UNCLEAR_CHAIN };
  const options = suggest(question, plugins);
  const { category } = interpret(question);
  const items = options.map((plugin) => ({ plugin, options, category: category && plugin.categories.includes(category) ? category : undefined }));
  return items.length ? { items } : { items, offer: chainFor(question), problem: 'Nothing here fits that. Try a sound or a job, such as “warm tape saturation” or “muddy vocal”.' };
}

/** A plugin's presets, from LUNA's library. None when it can't be read: a plugin works without. */
export async function readPresets(luna: Luna.Client, pluginId: string): Promise<Preset[]> {
  try {
    const rows = await luna.presets.query({ pluginId, withTags: true });
    return rows.map((r) => ({ uid: r.uid, name: r.name, tags: r.tags, isFactory: r.factory, isFavorite: r.favorite }));
  } catch (error) {
    console.error(error);
    return [];
  }
}

/** A problem worth showing as it is. */
export class InsertProblem extends Error {}
/** LUNA has no UA hardware to run UAD-2 plugins on. */
export class Uad2Off extends InsertProblem {}

/** Whether an Apollo is connected. A UAD-2 Satellite isn't an audio interface, so LUNA may not list it here. */
export const hasApollo = (luna: Luna.Client): boolean =>
  (luna.drivers.connected.value ?? []).some((d) => d.type?.startsWith('apollo') || /apollo/i.test(d.name ?? ''));

/** What to tell the user about plugins that didn't load, given each one's error code. */
export function loadProblem(failed: { name: string; code: string }[]): InsertProblem {
  const names = failed.map((f) => f.name).join(', ');
  if (failed.some((f) => f.code === 'mixer.plugin_disabled.uad2')) {
    return new Uad2Off(`${names} didn’t load: UAD-2 plugins need UA hardware connected. Undo, then insert again: they are left out now.`);
  }
  return new InsertProblem(`LUNA couldn’t load ${names} (${[...new Set(failed.map((f) => f.code))].join(', ')}). Undo removes everything just inserted.`);
}

/** A plugin without a license is inserted all the same, and LUNA offers its demo. Seen: mixer.plugin_demo_not_started.uad2. */
export const isLicensing = (code: string): boolean => /demo|licen[cs]e|authoriz/.test(code);

/** The level a new send starts at, in dB. LUNA's own start at no level at all, so nothing would be heard. */
export const SEND_LEVEL = -12;

export interface Addition extends Pick<Item, 'plugin' | 'category'> {
  /** On a bus the channel sends to, instead of on the channel. */
  isOnSend?: boolean;
  /** What it starts with, instead of its default settings. */
  preset?: Preset;
}
export interface Inserted {
  channel: Channel;
  slot: Luna.Effect;
  /** On a bus that was there before, which other channels may use too. */
  isShared?: boolean;
  isOnSend?: boolean;
  /** The channel didn't send to that bus before. */
  isNewSend?: boolean;
}
export interface Insertion {
  /** Where each plugin is, in the order given. */
  placed: Inserted[];
  /** Plugins that made room: from slot to slot. */
  moved: Map<Luna.Effect, Luna.Effect>;
  /** Plugins on a send whose dry sound couldn't be turned off. */
  notWet: Plugin[];
  /** How many steps undo it. */
  undoSteps: number;
}

/**
 * Inserts plugins where they belong among those on the channel, moving some to make room, and puts
 * those for a send on a bus: the one that has that plugin already, or a new one. One undo step, and
 * a second one if presets were loaded or a reverb or delay had to be set to its wet sound only, or not to be.
 */
export async function insert(luna: Luna.Client, session: Luna.Session, channel: Channel, additions: Addition[], name: string): Promise<Insertion> {
  await loadMix(session, channel);
  const channelName = channel.name.value ?? 'this channel';
  const slots = channel.effectSlots;
  const inline = additions.filter((a) => !a.isOnSend);
  const plan = arrange(slotsOf(luna, channel), inline.map((a) => categoryOf(a) ?? 'utility'));
  if (!plan) {
    const free = slots.filter((s) => s.isEmpty).length;
    if (free >= inline.length) throw new InsertProblem(`${channelName} has plugins that can’t be moved to make room. Is it frozen?`);
    throw new InsertProblem(`${free === 1 ? '1 effect slot is' : `${free || 'no'} effect slots are`} free on ${channelName}; this needs ${inline.length}.`);
  }
  const freeSends = sendsOf(channel).filter((s) => !s.assigned);
  const onSend = additions.filter((a) => a.isOnSend).map((addition) => {
    const shared = busWith(session, channel, addition.plugin);
    const send = shared && sendsTo(channel, shared) ? undefined : freeSends.shift();
    if (!send && !(shared && sendsTo(channel, shared))) throw new InsertProblem(`${channelName} has no free send.`);
    return { addition, shared, send };
  });

  const busUids = new Map<Addition, string>();
  const base = `/sessions/${session.uid}`;
  const loads: Load[] = inline.map((a, i) => ({ plugin: a.plugin, slot: slots[plan.added[i]!]! }));
  // Everything here is sent without waiting for LUNA to show it: it does so after the last one.
  const prepare = async (): Promise<void> => {
    for (const [from, to] of plan.moves) {
      await luna.raw.post('/move_insert', { session_uid: session.uid, source_uid: slots[from]!.uid.value, destination_uid: slots[to]!.uid.value, copy: false });
    }
    const taken = new Set(session.buses.items.map((b) => b.name.value));
    for (const { addition, shared, send } of onSend) {
      let bus = shared?.id;
      if (!bus) {
        const busName = freeName(categoryOf(addition) === 'delay' ? 'Delay' : 'Reverb', taken);
        taken.add(busName);
        const made = (await luna.raw.post(`${base}/new_track`, { uid: session.uid, name: busName, track_type: 'bus', stem_format: 'stereo' })) as { uid: string };
        bus = made.uid;
        await luna.raw.post(`${base}/set_inserts`, {
          session_uid: session.uid, channel_uid: bus,
          inserts: [{ insert_type: 'effect_0', plugin_id: addition.plugin.id, plugin_name: luna.plugins.byId(addition.plugin.id)?.name.value ?? addition.plugin.name }],
        });
      }
      busUids.set(addition, bus);
      if (!send) continue;
      const source = channel instanceof Luna.Track ? { track_uid: channel.id } : { bus_src_uid: channel.id };
      await luna.raw.post(`${base}/new_output_assignment`, { session_uid: session.uid, ...source, output_type: send.id, bus_uid: bus });
      await send.gain.real.set(SEND_LEVEL);
    }
  };
  const findSlots = async (): Promise<Load[]> =>
    Promise.all(onSend.filter((o) => !o.shared).map(async ({ addition }) => {
      const uid = busUids.get(addition)!;
      await Luna.settle(() => session.buses.byId(uid) !== undefined, 'new bus');
      const bus = session.buses.byId(uid)!;
      await bus.effects.load();
      await bus.effects.membersReady();
      return { plugin: addition.plugin, slot: bus.effects.byId('effect_0')! };
    }));
  const broken = await load(session, loads, name, prepare, findSlots);
  if (broken.length) throw loadProblem(broken);

  const placed = additions.map((addition): Inserted => {
    if (!addition.isOnSend) return { channel, slot: slots[plan.added[inline.indexOf(addition)]!]! };
    const { shared, send } = onSend.find((o) => o.addition === addition)!;
    const bus = session.buses.byId(busUids.get(addition)!)!;
    const slot = bus.effectSlots.find((s) => s.pluginId.value === addition.plugin.id) ?? bus.effectSlots[0]!;
    return { channel: bus, slot, isOnSend: true, isShared: shared !== undefined, isNewSend: send !== undefined };
  });
  // Whether a plugin is bypassed is known only once its controls are read.
  await Promise.all(placed.map((p) => p.slot.controls.load()));
  const own = placed.flatMap((p, i) => (p.isShared ? [] : [{ ...additions[i]!, slot: p.slot }]));
  return { placed, moved: new Map(plan.moves.map(([a, b]) => [slots[a]!, slots[b]!])), ...(await finish(session, own)) };
}

const freeName = (name: string, taken: ReadonlySet<string | undefined>): string => {
  for (let n = 1; ; n++) {
    const tried = n === 1 ? name : `${name} ${n}`;
    if (!taken.has(tried)) return tried;
  }
};

interface Param { name: string | undefined }
const plainNames = (params: Param[]): string[] => params.map((p) => (p.name ?? '').replace(/^.*:\s*/, '').trim());
/** The switch that leaves only the wet sound. "DELAY: Wet Only" is Nectar's. */
export const wetSwitch = (params: Param[]): number => plainNames(params).findIndex((n) => /^(\w+ )?wet (solo|only)$/i.test(n));
/** The control that leaves only the wet sound: the switch for it, else the mix. */
export function wetControl(params: Param[]): number {
  const at = wetSwitch(params);
  return at >= 0 ? at : plainNames(params).findIndex((n) => /^((dry|wet)\s*\/?\s*(wet|dry)( mix)?|wet mix|(reverb |delay )?mix)$/i.test(n));
}

const pause = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));
/** How long a preset's settings can take to arrive, in ms. */
const PRESET_TIME = 800;

interface Finish { slot: Luna.Effect; plugin: Plugin; category?: Category; preset?: Preset; isOnSend?: boolean }
/**
 * What can be done only once the plugins are in, as one undo step of its own, or two when a reverb or delay has a preset.
 *
 * Presets: LUNA 3.1.4 can load one along with its plugin, but then loses the plugin's settings
 * when the plugin is moved, or replaced and brought back by undo.
 *
 * Wet and dry: on a send, a reverb or delay plays along with the dry channel, so its own dry sound
 * has to go. On the channel itself it has to stay: UA's reverbs start with Wet Solo on, which would
 * mute the track's own sound.
 */
async function finish(session: Luna.Session, plugins: Finish[]): Promise<{ notWet: Plugin[]; undoSteps: number }> {
  /** The control to set for a plugin, and to what. Undefined when it is right already or there is none. */
  const changeFor = ({ slot, isOnSend = false }: Finish): { control: Luna.Control; value: number } | undefined => {
    const { params } = slot;
    const control = params[(isOnSend ? wetControl : wetSwitch)(params.map((p) => ({ name: p.name.value })))];
    const value = isOnSend ? 1 : 0;
    return control && control.normalized.value !== value ? { control, value } : undefined;
  };
  const hasNoWet = ({ slot, isOnSend }: Finish): boolean => isOnSend === true && !slot.params[wetControl(slot.params.map((p) => ({ name: p.name.value })))];
  const set = async (some: Finish[]): Promise<void> => {
    for (const change of some.map(changeFor)) if (change) await change.control.normalized.set(change.value);
  };
  const spaces = plugins.filter(({ plugin, category }) => isSpace(categoryOf({ plugin, category })));
  const withPreset = plugins.filter((p) => p.preset);
  const plain = spaces.filter((p) => !p.preset);
  const later = spaces.filter((p) => p.preset);
  const notWet = spaces.filter(hasNoWet).map((p) => p.plugin);
  let undoSteps = 1;
  if (withPreset.length || plain.some(changeFor)) {
    await session.transaction(withPreset.length ? 'Load presets' : 'Set wet and dry', async () => {
      for (const { slot, preset } of withPreset) {
        // The plugin works without; the panel shows which preset it has.
        await slot.loadPreset(preset!.uid).catch((e: unknown) => console.error(e));
      }
      await set(plain);
    });
    undoSteps++;
  }
  if (!later.length) return { notWet, undoSteps };
  // LUNA puts a preset's settings in when its transaction ends, over anything set in there.
  await pause(PRESET_TIME);
  await Promise.all(later.map(({ slot }) => slot.controls.reload()));
  if (later.some(changeFor)) {
    await session.transaction('Set wet and dry', () => set(later));
    undoSteps++;
  }
  return { notWet, undoSteps };
}

interface Load { plugin: Plugin; slot: Luna.Effect }

/**
 * Loads each plugin into its slot, in place of what is there, as one undo step along with what
 * `prepare` does. `more` finds slots that exist only afterwards. Returns the plugins that failed.
 */
async function load(session: Luna.Session, loads: Load[], name: string, prepare?: () => Promise<void>, more?: () => Promise<Load[]>): Promise<{ name: string; code: string }[]> {
  await session.transaction(name, async () => {
    await prepare?.();
    // Without waiting: when a plugin doesn't load, setPlugin would empty the slot in a step of its own.
    for (const { slot, plugin } of loads) await slot.setPlugin(plugin.id, { wait: false });
  });
  const all = [...loads, ...((await more?.()) ?? [])];
  await Promise.all(all.map(({ slot, plugin }) => slot.waitForPlugin(30_000, plugin.id)));
  return all.flatMap(({ slot, plugin }) => {
    const code = slot.pluginError.value;
    return code && !isLicensing(code) ? [{ name: plugin.name, code }] : [];
  });
}

/** A plugin PluginFinder inserted, still in its slot or not. */
export interface Placed extends Inserted {
  options: Plugin[];
  category?: Category;
  purpose?: string;
  key?: string;
  /** The title of its chain, when what replaces it should start with a preset as well. */
  presetsFor?: string;
}

/**
 * Which of its options the slot holds now. Undefined once the user undid the insert or put
 * something else there; it follows undo and redo, since LUNA's slot is the only record.
 */
export const pluginIn = ({ slot, options }: Placed): Plugin | undefined => (slot.disposed ? undefined : options.find((p) => p.id === slot.pluginId.value));

/**
 * Calls `listener` when a slot's plugin, preset or bypass changes. SDK 3.1.4's `slot.bypassed.onChange`
 * misses changes of the plugin's own bypass control, so this follows that control too.
 */
export function followSlot(slot: Luna.Effect, listener: () => void): Luna.Unsubscribe {
  let control: Luna.Unsubscribe | undefined;
  const followControl = (): void => {
    control?.();
    const name = slot.bypassControl.value;
    control = name ? slot.controls.get(name).value.onChange(listener) : undefined;
  };
  const follow = (): void => {
    followControl();
    listener();
  };
  const releases = [slot.pluginId.onChange(follow), slot.bypassControl.onChange(follow), slot.bypassed.onChange(listener), slot.presetName.onChange(listener)];
  followControl();
  return () => [...releases, control].forEach((u) => u?.());
}

/** What the arrows step through on a loaded slot. UAD-2 plugins stay out: loading them over and over crashed LUNA 3.1.4. */
export const swapOptions = (placed: Placed): Plugin[] => {
  const current = pluginIn(placed);
  return placed.options.filter((p) => p.platform !== 'uad' || p === current);
};

/** The option `by` places from `current`, going around. */
export const step = (options: Plugin[], current: Plugin, by: 1 | -1): Plugin => options[(options.indexOf(current) + by + options.length) % options.length]!;

const lastSwaps = new WeakMap<Luna.Effect, number>();
/**
 * How long to hold a swap back. Swapping Audio Units in one slot back to back has crashed LUNA;
 * with 1.5 to 3 seconds in between it is rarer (the SDK's docs/EVIDENCE.md, fact 265).
 */
export function swapDelay(slot: Luna.Effect, ids: string[], now = Date.now()): number {
  const last = lastSwaps.get(slot);
  if (last === undefined || !ids.some((id) => Luna.pluginFormat(id) === 'au')) return 0;
  return Math.max(0, last + 2500 - now);
}

/** Replaces a placed plugin, as one or two undo steps, as for {@link insert}. */
export async function swap(session: Luna.Session, placed: Placed, to: Plugin, preset?: Preset): Promise<{ isWet: boolean; undoSteps: number }> {
  const before = pluginIn(placed);
  const delay = before ? swapDelay(placed.slot, [before.id, to.id]) : 0;
  if (delay) await pause(delay);
  const from = pluginIn(placed); // the user may have changed it meanwhile
  if (!from) throw new InsertProblem('That slot has changed in LUNA, so nothing was replaced.');
  let broken;
  try {
    [broken] = await load(session, [{ plugin: to, slot: placed.slot }], `Swap ${from.name} for ${to.name}`);
  } finally {
    lastSwaps.set(placed.slot, Date.now());
  }
  if (broken) throw new InsertProblem(`LUNA couldn’t load ${to.name} (${broken.code}). Undo brings back ${from.name}, or try another.`);
  await placed.slot.controls.load();
  const { notWet, undoSteps } = await finish(session, [{ slot: placed.slot, plugin: to, category: placed.category, preset, isOnSend: placed.isOnSend }]);
  return { isWet: !notWet.length, undoSteps };
}

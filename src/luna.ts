// What touches LUNA: reads the plugins that fit the focused channel, and inserts the picks.
// No DOM here, so tests run it against Luna.MockEngine. `Luna` is a global (vendor/luna.global.js).
import { buildChain, chainFor, isChainAsked, UNCLEAR_CHAIN } from './engine/chain';
import { classify } from './engine/classifier';
import { interpret } from './engine/question';
import { suggest } from './engine/ranking';
import { newPlugin, type Plugin, type PluginKind } from './engine/types';
import { matchKey } from './engine/words';
import type { Picks } from './memory';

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

/** LUNA names UA's UAD-2 plugins' maker "universal_audio_inc". */
const vendorName = (name: string): string => (/^universal[ _]audio/i.test(name) ? 'Universal Audio' : name);

/** "FabFilter Pro-Q 4" by FabFilter -> "Pro-Q 4"; "Wavesfactory" isn't cut by "Waves". */
export function stripVendor(name: string, vendor: string): string {
  let rest = matchKey(vendor);
  if (!rest || !matchKey(name).startsWith(rest) || matchKey(name) === rest) return name;
  let at = 0;
  for (; rest && at < name.length; at++) rest = rest.slice(matchKey(name[at]!).length);
  if (/^[\p{L}\p{N}]/u.test(name.slice(at))) return name;
  return name.slice(at).replace(/^[\s\-–:_]+/, '') || name;
}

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
    const isUA = vendor === 'Universal Audio';
    const platform = !isUA ? undefined : /^UAD /.test(row.name) ? 'uad' : 'uadx';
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
  const items = options.map((plugin) => ({ plugin, options }));
  return items.length ? { items } : { items, offer: chainFor(question), problem: 'Nothing here fits that. Try a sound or a job, such as “warm tape saturation” or “muddy vocal”.' };
}

/** The empty slots after the last plugin, so a chain keeps its order and follows what is there. */
export function slotsAfterInserts(channel: Channel): Luna.Effect[] {
  const slots = channel.effectSlots;
  return slots.slice(slots.findLastIndex((s) => !s.isEmpty) + 1);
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

/** Inserts the plugins in order at the end of the channel's inserts, as one undo step. Returns their slots. */
export async function insert(session: Luna.Session, channel: Channel, plugins: Plugin[], name: string): Promise<Luna.Effect[]> {
  await channel.effects.load();
  await channel.effects.membersReady();
  const free = slotsAfterInserts(channel);
  if (free.length < plugins.length) {
    const count = free.length === 1 ? '1 effect slot is' : `${free.length || 'no'} effect slots are`;
    throw new InsertProblem(`${count} free after the last plugin on ${channel.name.value ?? 'this channel'}; this needs ${plugins.length}.`);
  }
  const slots = free.slice(0, plugins.length);
  const broken = await load(session, channel, plugins, slots, name);
  if (broken.length) throw loadProblem(broken);
  // Whether a plugin is bypassed is known only once its controls are read.
  await Promise.all(slots.map((s) => s.controls.load()));
  return slots;
}

/** Loads each plugin into its slot, in place of what is there, as one undo step. Returns those that failed. */
async function load(session: Luna.Session, channel: Channel, plugins: Plugin[], slots: Luna.Effect[], name: string): Promise<{ name: string; code: string }[]> {
  try {
    // Not slot.setPlugin: when a plugin doesn't load, that empties the slot in a step of its own.
    await session.insertPlugins(plugins.map((p, i) => ({ channel, pluginId: p.id, slot: slots[i]!.id })), { name, timeoutMs: 30_000 });
    return [];
  } catch (error) {
    const failed = plugins.flatMap((p, i) => {
      const code = slots[i]!.pluginError.value;
      return code ? [{ name: p.name, code }] : [];
    });
    if (!failed.length) throw error;
    return failed.filter((f) => !isLicensing(f.code));
  }
}

/** A plugin PluginFinder inserted, still in its slot or not. */
export interface Placed {
  channel: Channel;
  slot: Luna.Effect;
  options: Plugin[];
  purpose?: string;
  key?: string;
}

/**
 * Which of its options the slot holds now. Undefined once the user undid the insert or put
 * something else there; it follows undo and redo, since LUNA's slot is the only record.
 */
export const pluginIn = ({ slot, options }: Placed): Plugin | undefined => (slot.disposed ? undefined : options.find((p) => p.id === slot.pluginId.value));

/**
 * Calls `listener` when a slot's plugin or bypass changes. SDK 3.1.4's `slot.bypassed.onChange`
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
  const releases = [slot.pluginId.onChange(follow), slot.bypassControl.onChange(follow), slot.bypassed.onChange(listener)];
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

/** Replaces a placed plugin, as one undo step. */
export async function swap(session: Luna.Session, placed: Placed, to: Plugin): Promise<void> {
  const before = pluginIn(placed);
  const delay = before ? swapDelay(placed.slot, [before.id, to.id]) : 0;
  if (delay) await new Promise((r) => setTimeout(r, delay));
  const from = pluginIn(placed); // the user may have changed it meanwhile
  if (!from) throw new InsertProblem('That slot has changed in LUNA, so nothing was replaced.');
  let broken;
  try {
    [broken] = await load(session, placed.channel, [to], [placed.slot], `Swap ${from.name} for ${to.name}`);
  } finally {
    lastSwaps.set(placed.slot, Date.now());
  }
  if (broken) throw new InsertProblem(`LUNA couldn’t load ${to.name} (${broken.code}). Undo brings back ${from.name}, or try another.`);
}

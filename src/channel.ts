// What is already on a channel, and on the buses it sends to. Reads only; no DOM.
import { classify } from './engine/classifier';
import type { Slot } from './engine/placement';
import { newPlugin, type Category, type Plugin } from './engine/types';
import type { Channel, Item } from './luna';
import { platformOf, stripVendor, vendorName } from './names';

/** Reverbs and delays: what can go on a send. */
export const isSpace = (category: Category | undefined): boolean => category === 'reverb' || category === 'delay';
export const categoryOf = ({ plugin, category }: Pick<Item, 'plugin' | 'category'>): Category | undefined => category ?? plugin.categories[0];

const recognized = new Map<string, Plugin>();
/** The plugin in a slot, whether or not it could be offered for this channel. */
export function pluginAt(luna: Luna.Client, slot: Luna.Effect): Plugin | undefined {
  const id = slot.pluginId.value;
  if (!id) return undefined;
  const known = recognized.get(id);
  if (known) return known;
  const node = luna.plugins.byId(id);
  const name = node?.name.value ?? slot.pluginName.value;
  if (!name) return undefined;
  const vendor = vendorName(node?.manufacturer ?? '');
  const plugin = classify(newPlugin({ id, name: stripVendor(name, vendor), vendor: vendor || undefined, platform: platformOf(name, vendor) }));
  if (node) recognized.set(id, plugin);
  return plugin;
}

export const slotsOf = (luna: Luna.Client, channel: Channel): Slot[] =>
  channel.effectSlots.map((slot) => ({ category: slot.isEmpty ? null : pluginAt(luna, slot)?.categories[0], isFixed: slot.frozen.value === true }));

export const sendsOf = (channel: Channel): Luna.Output[] => channel.outputs.items.filter((o) => o.isSend);
const destinations = (output: Luna.Output): (string | null)[] => (output.assignments.value ?? []).map((a) => a.value);
export const sendsTo = (channel: Channel, bus: Luna.Bus): boolean => sendsOf(channel).some((s) => destinations(s).includes(bus.id));

/** Buses that nothing plays through on its way to the main output: a drum bus with a reverb on it isn't one to send to. */
function returnBuses(session: Luna.Session, channel: Channel): Luna.Bus[] {
  const through = new Set([...session.tracks.items, ...session.buses.items].flatMap((c) => destinations(c.main)));
  return session.buses.items.filter((b) => b.busType.value === 'aux' && !b.isFolder && b !== channel && !through.has(b.id));
}

/** The bus to share when this plugin is already on one. */
export const busWith = (session: Luna.Session, channel: Channel, plugin: Plugin): Luna.Bus | undefined =>
  returnBuses(session, channel).find((b) => b.effectSlots.some((s) => s.pluginId.value === plugin.id));

/** Reads what the functions here use. */
export async function loadMix(session: Luna.Session, channel: Channel): Promise<void> {
  const aux = session.buses.items.filter((b) => b.busType.value === 'aux');
  await Promise.all([
    ...[channel, ...aux].map(async (c) => {
      await c.effects.load();
      await c.effects.membersReady();
    }),
    ...[...session.tracks.items, ...session.buses.items].map(async (c) => {
      await c.outputs.load();
      await c.outputs.membersReady();
    }),
  ]);
}

/** Calls `listener` when plugins or sends on the channel change, or buses come and go. */
export function followMix(session: Luna.Session, channel: Channel, listener: () => void): Luna.Unsubscribe {
  let isOver = false;
  let releases: Luna.Unsubscribe[] = [];
  const follow = async (): Promise<void> => {
    await loadMix(session, channel);
    if (isOver) return;
    releases.forEach((u) => u());
    const aux = session.buses.items.filter((b) => b.busType.value === 'aux');
    releases = [
      ...[channel, ...aux].flatMap((c) => c.effectSlots.map((s) => s.pluginId.onChange(listener))),
      ...sendsOf(channel).map((s) => s.assignments.onChange(listener)),
    ];
    listener();
  };
  const start = (): void => void follow().catch((e: unknown) => console.error(e)); // the answers still work without it
  const buses = session.buses.onChange(start);
  start();
  return () => {
    isOver = true;
    [...releases, buses].forEach((u) => u());
  };
}

/**
 * The chain's steps that something on the channel does already, or on a bus it sends to, each with
 * that plugin. A plugin does one step: an EQ there doesn't stand for both of a chain's.
 */
export function stepsDone(luna: Luna.Client, session: Luna.Session, channel: Channel, items: Item[]): Map<Item, Plugin> {
  const sentTo = returnBuses(session, channel).filter((b) => sendsTo(channel, b));
  const on = (c: Channel): Plugin[] => c.effectSlots.flatMap((s) => pluginAt(luna, s) ?? []);
  const own = on(channel);
  const free = new Set([...own, ...sentTo.flatMap(on).filter((p) => isSpace(p.categories[0]))]);
  const done = new Map<Item, Plugin>();
  // What a plugin mainly is comes first: a preamp with an EQ is the preamp step's before the EQ step's.
  for (const does of [(p: Plugin, c: Category) => p.categories[0] === c, (p: Plugin, c: Category) => p.categories.includes(c)]) {
    for (const item of items) {
      const plugin = done.has(item) || !item.category ? undefined : [...free].find((p) => does(p, item.category!));
      if (!plugin) continue;
      done.set(item, plugin);
      free.delete(plugin);
    }
  }
  return done;
}

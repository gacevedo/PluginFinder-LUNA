// Remembers the plugin the user swapped in for a chain's step, to start with it next time.
import { matchKey } from './engine/words';
import type { Plugin } from './engine/types';

/** What it needs of `luna.storage.context(...)`. */
export type Store = Pick<Luna.GlobalStorageContext, 'get' | 'set'>;
/** By step ("Vocal chain|deEsser"), the plugin picked for it (`pluginKey`). */
export type Picks = Readonly<Record<string, string>>;

const KEY = 'picks';
const ON_SENDS = 'onSends';
const PRESETS = 'presets';

/** The same for a plugin's AU and VST3, and on mono and stereo channels. */
export const pluginKey = (p: Plugin): string => `${matchKey(p.vendor ?? '')}|${p.platform ?? ''}|${matchKey(p.name)}`;

export async function readPicks(store: Store): Promise<Picks> {
  const saved = await store.get(KEY);
  if (typeof saved !== 'object' || saved === null || Array.isArray(saved)) return {};
  return Object.fromEntries(Object.entries(saved).filter(([, v]) => typeof v === 'string'));
}

/**
 * Saves choices and returns all picks. Choosing PluginFinder's own first pick forgets the step.
 * Reads first, since the panel and the window can both be open.
 */
export async function savePicks(store: Store, choices: { key: string; plugin: Plugin; isDefault: boolean }[]): Promise<Picks> {
  const picks: Record<string, string> = { ...(await readPicks(store)) };
  for (const { key, plugin, isDefault } of choices) {
    if (isDefault) delete picks[key];
    else picks[key] = pluginKey(plugin);
  }
  await store.set(KEY, picks);
  return picks;
}

/** Whether reverbs and delays go on a send. */
export const readOnSends = async (store: Store): Promise<boolean> => (await store.get(ON_SENDS)) === true;
export const saveOnSends = (store: Store, isOn: boolean): Promise<void> => store.set(ON_SENDS, isOn);

/** Whether plugins start with a preset that fits. */
export const readUsesPresets = async (store: Store): Promise<boolean> => (await store.get(PRESETS)) !== false;
export const saveUsesPresets = (store: Store, isOn: boolean): Promise<void> => store.set(PRESETS, isOn);

export async function forgetPicks(store: Store): Promise<Picks> {
  await store.set(KEY, {});
  return {};
}

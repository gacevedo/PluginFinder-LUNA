// Where new plugins go among those already on a channel: a cleaning EQ before the compressor, a
// limiter at the end. Knows slots only by number.
import type { Category } from './types';

/**
 * The usual order of a channel, early to late. A category that isn't here (a meter, a utility) can
 * be anywhere, and so can a plugin PluginFinder doesn't recognize.
 */
const ORDER: Partial<Record<Category, number>> = {
  restoration: 1, pitch: 2, gate: 3, preamp: 4, channelStrip: 4, amp: 4, filter: 5, eq: 5, transient: 6, compressor: 7, deEsser: 8,
  saturation: 9, enhancer: 9, modulation: 10, delay: 11, reverb: 12, stereo: 13, limiter: 14,
};

export interface Slot {
  /** What is in it: `null` when it is empty, `undefined` when its plugin isn't recognized. */
  category: Category | null | undefined;
  /** Its plugin can't be moved, such as on a frozen channel. */
  isFixed?: boolean;
}

export interface Arrangement {
  /** The slot for each added plugin, in the order given. */
  added: number[];
  /** Plugins to move first, [from, to]: in this order, each one goes to an empty slot. */
  moves: [number, number][];
}

/**
 * Fits plugins into a channel in the order given, moving as few of the others as possible and
 * never changing their order. Undefined when there isn't room.
 */
export function arrange(slots: Slot[], adding: Category[]): Arrangement | undefined {
  const there = slots.flatMap((s, i) => (s.category === null ? [] : [i]));
  const order = (c: Category | null | undefined): number | undefined => (c ? ORDER[c] : undefined);

  // For each new plugin, how many of those there stay before it: the fewest out of order, then the latest.
  const gaps: number[] = [];
  for (const category of adding) {
    const own = order(category);
    let best = there.length;
    let fewest = Infinity;
    for (let gap = there.length; gap >= (gaps.at(-1) ?? 0); gap--) {
      const wrong = own === undefined ? 0 : there.filter((slot, i) => {
        const other = order(slots[slot]!.category);
        return other !== undefined && (i < gap ? other > own : other < own);
      }).length;
      if (wrong < fewest) [best, fewest] = [gap, wrong];
    }
    gaps.push(best);
  }

  // Everything in its final order; a number is the slot it is in now.
  const line: (number | undefined)[] = [];
  for (let i = 0; i <= there.length; i++) {
    for (const gap of gaps) if (gap === i) line.push(undefined);
    if (i < there.length) line.push(there[i]!);
  }
  if (line.length > slots.length) return undefined;

  // Every way to spread the line over the slots: 70 at most for 8 slots. Fewest moves, then closest to the top.
  let chosen: number[] | undefined;
  let lowest = Infinity;
  const spread = (at: number, from: number, places: number[], cost: number): void => {
    if (cost >= lowest) return;
    if (at === line.length) {
      chosen = places;
      lowest = cost;
      return;
    }
    for (let place = from; place <= slots.length - (line.length - at); place++) {
      const now = line[at];
      if (now !== undefined && now !== place && slots[now]!.isFixed) continue;
      spread(at + 1, place + 1, [...places, place], cost + (now === undefined ? place : now === place ? 0 : 1000));
    }
  };
  spread(0, 0, [], 0);
  if (!chosen) return undefined;

  const moved = line.flatMap((now, i): [number, number][] => (now === undefined || now === chosen![i] ? [] : [[now, chosen![i]!]]));
  return {
    added: line.flatMap((now, i) => (now === undefined ? [chosen![i]!] : [])),
    // Down from the bottom and up from the top, so that each one's new slot has been emptied.
    moves: [...moved.filter(([a, b]) => b > a).reverse(), ...moved.filter(([a, b]) => b < a)],
  };
}

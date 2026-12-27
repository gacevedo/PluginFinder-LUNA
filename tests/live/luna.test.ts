// Against a running LUNA with a session open: npm run test:live. Works only on tracks and a bus it
// makes and deletes again; their steps stay in the session's undo history, so use a throwaway session.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { answer, hasApollo, insert, pluginIn, readCatalog, step, swap, swapOptions, type Channel } from '../../src/luna';

declare const process: { env: Record<string, string | undefined> };

describe.skipIf(process.env.UA_LIVE !== '1')('PluginFinder in a running LUNA', { timeout: 120_000 }, () => {
  let luna: Luna.Client;
  let session: Luna.Session;
  const made: { tracks: string[]; bus?: Luna.Bus } = { tracks: [] };
  const notes: string[] = [];
  const loaded = (c: Channel) => c.effectSlots.map((s) => s.pluginId.value || null).filter(Boolean);
  const entries = async (): Promise<string[]> => {
    await new Promise((r) => setTimeout(r, 600)); // LUNA records a step shortly after the edit
    return session.undoHistory.items.map((e) => e.name.value ?? '');
  };

  beforeAll(async () => {
    luna = await Luna.connect();
    session = await luna.session();
    await session.ready();
    await Promise.all([luna.plugins.watch().ready, luna.drivers.watch().ready, session.undoHistory.load()]);
    console.log('LUNA', JSON.stringify(luna.status.value), 'session', session.name.value, 'Apollo', hasApollo(luna));
  });
  afterAll(async () => {
    if (notes.length) console.log(notes.join('\n'));
    if (made.tracks.length) await session.deleteTracks(made.tracks);
    await made.bus?.delete();
    await luna.close();
  });

  async function chainAndUndo(channel: Channel, question: string): Promise<void> {
    await channel.effects.load();
    await channel.effects.membersReady();
    const { plugins, unauthorized } = await readCatalog(luna, session, channel, hasApollo(luna));
    const { title, items, missing } = answer(question, plugins);
    const picks = items.map((i) => i.plugin);
    console.log(channel.name.value, '|', plugins.length, 'plugins,', unauthorized.length, 'unlicensed |', picks.map((p) => `${p.name} <${p.id}>`).join(', '), '| missing', missing);
    expect(picks.length).toBeGreaterThan(1);
    const before = await entries();
    await insert(session, channel, picks, `Insert ${title!.toLowerCase()}`);
    expect(loaded(channel)).toEqual(picks.map((p) => p.id));
    expect((await entries()).slice(before.length)).toEqual([`Insert ${title!.toLowerCase()}`]);
    await session.undo();
    await Luna.settle(() => loaded(channel).length === 0, 'one undo empties the inserts');
  }

  it.each(['mono', 'stereo'] as const)('inserts a vocal chain on a %s track, undone in one step', async (stemFormat) => {
    const [track] = await session.newTrack({ name: `PF test ${stemFormat}`, stemFormat });
    made.tracks.push(track!.id);
    await chainAndUndo(track!, 'vocal chain');
  });

  it('inserts a chain on a bus, undone in one step', async () => {
    made.bus = await session.newBus({ name: 'PF test bus' });
    await chainAndUndo(made.bus, 'drum bus chain');
  });

  // One insert and one undo only: doing that over and over with UAD-2 plugins crashed LUNA 3.1.4.
  it('inserts a UAD-2 plugin on an Apollo, licensed or not', async (context) => {
    if (process.env.UA_LIVE_UAD2 !== '1' || !hasApollo(luna)) return context.skip('needs an Apollo, and UA_LIVE_UAD2=1');
    const [track] = await session.newTrack({ name: 'PF test UAD-2', stemFormat: 'stereo' });
    made.tracks.push(track!.id);
    const uad2 = (await readCatalog(luna, session, track, true)).plugins.filter((p) => p.platform === 'uad');
    const pick = answer(process.env.UAD2_ASK ?? 'plate reverb', uad2).items[0]!.plugin;
    await insert(session, track!, [pick], `Insert ${pick.name}`);
    notes.push(`${pick.name}: ${track!.effectSlots[0]!.pluginError.value ?? 'loaded'}`);
    expect(loaded(track!)).toEqual([pick.id]); // still there, to start its demo from
    await new Promise((r) => setTimeout(r, 3000));
    await session.undo();
    await Luna.settle(() => loaded(track!).length === 0, 'the UAD-2 plugin is undone');
  });

  it('swaps an inserted plugin, and one undo brings it back', async () => {
    const [track] = await session.newTrack({ name: 'PF test swap', stemFormat: 'stereo' });
    made.tracks.push(track!.id);
    await track!.effects.load();
    await track!.effects.membersReady();
    const { plugins } = await readCatalog(luna, session, track, false);
    const { items } = answer('vocal chain', plugins);
    const slots = await insert(session, track!, items.map((i) => i.plugin), 'Insert vocal chain');
    const at = items.findIndex((i) => i.options.length > 1);
    const placed = { ...items[at]!, channel: track!, slot: slots[at]! };
    const from = pluginIn(placed)!;
    const to = step(swapOptions(placed), from, 1);
    const before = await entries();
    await swap(session, placed, to);
    expect(loaded(track!)).toEqual(items.map((i, n) => (n === at ? to.id : i.plugin.id)));
    expect((await entries()).slice(before.length)).toEqual([`Swap ${from.name} for ${to.name}`]);
    await session.undo();
    await Luna.settle(() => pluginIn(placed) === from, 'one undo brings the first plugin back');
  });

  it('inserts one plugin after the last one, and refuses a chain without room', async () => {
    const [track] = await session.newTrack({ name: 'PF test full', stemFormat: 'stereo' });
    made.tracks.push(track!.id);
    await track!.effects.load();
    await track!.effects.membersReady();
    const { plugins } = await readCatalog(luna, session, track, false);
    const pick = answer('plate reverb', plugins).items[0]!.plugin;
    await track!.insert(pick.id, { slot: track!.effectSlots[5]!.id });
    await insert(session, track!, [pick], `Insert ${pick.name}`);
    expect(track!.effectSlots[6]!.pluginId.value).toBe(pick.id);
    const before = loaded(track!);
    const chain = answer('vocal chain', plugins).items.map((i) => i.plugin);
    await expect(insert(session, track!, chain, 'x')).rejects.toThrow(/1 effect slot is free/);
    expect(loaded(track!)).toEqual(before);
  });
});

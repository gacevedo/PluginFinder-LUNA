// Against a running LUNA with a session open: npm run test:live. Works only on tracks and a bus it
// makes and deletes again; their steps stay in the session's undo history, so use a throwaway session.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { fittingPresets, suggestedPreset } from '../../src/engine/presets';
import { busWith, loadMix, sendsTo } from '../../src/channel';
import { SEND_LEVEL, answer, hasApollo, insert, pluginIn, readCatalog, readPresets, step, swap, swapOptions, wetControl, wetSwitch, type Channel } from '../../src/luna';

declare const process: { env: Record<string, string | undefined> };

describe.skipIf(process.env.UA_LIVE !== '1')('PluginFinder in a running LUNA', { timeout: 120_000 }, () => {
  let luna: Luna.Client;
  let session: Luna.Session;
  const made: { tracks: string[]; buses: Channel[] } = { tracks: [], buses: [] };
  const notes: string[] = [];
  const loaded = (c: Channel) => c.effectSlots.map((s) => s.pluginId.value || null).filter(Boolean);
  /** Undoes as often as the panel would say, which has to end right where it began. */
  const undoAll = async (steps: number, from: string): Promise<void> => {
    await new Promise((r) => setTimeout(r, 600));
    for (let i = 0; i < steps; i++) await session.undo();
    await new Promise((r) => setTimeout(r, 600));
    expect(await lastStep()).toBe(from);
  };
  const lastStep = async (): Promise<string> => ((await luna.raw.get(`/sessions/${session.uid}/undo_uid`)) as { value: string }).value;
  /** Starts counting undo steps. By id: LUNA keeps the last 64, so their number stops growing. */
  const stepsFrom = (): (() => Promise<string[]>) => {
    const before = new Set(session.undoHistory.items.map((e) => e.id));
    return async () => {
      await new Promise((r) => setTimeout(r, 600)); // LUNA records a step shortly after the edit
      return session.undoHistory.items.filter((e) => !before.has(e.id)).map((e) => e.name.value ?? '');
    };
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
    for (const id of made.tracks) if (session.tracks.byId(id)) await session.deleteTracks([id]);
    for (const bus of made.buses) if (session.buses.byId(bus.id)) await (bus as Luna.Bus).delete();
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
    await new Promise((r) => setTimeout(r, 600));
    const steps = stepsFrom();
    const { undoSteps } = await insert(luna, session, channel, items, `Insert ${title!.toLowerCase()}`);
    expect(loaded(channel)).toEqual(picks.map((p) => p.id));
    expect(await steps()).toEqual([`Insert ${title!.toLowerCase()}`, 'Set wet and dry'].slice(0, undoSteps));
    for (let i = 0; i < undoSteps; i++) await session.undo();
    await Luna.settle(() => loaded(channel).length === 0, 'undo empties the inserts');
  }

  it.each(['mono', 'stereo'] as const)('inserts a vocal chain on a %s track, undone in one step', async (stemFormat) => {
    const [track] = await session.newTrack({ name: `PF test ${stemFormat}`, stemFormat });
    made.tracks.push(track!.id);
    await chainAndUndo(track!, 'vocal chain');
  });

  it('inserts a chain on a bus, and undoes it', async () => {
    made.buses.push(await session.newBus({ name: 'PF test bus' }));
    await chainAndUndo(made.buses[0]!, 'drum bus chain');
  });

  // One insert and one undo only: doing that over and over with UAD-2 plugins crashed LUNA 3.1.4.
  it('inserts a UAD-2 plugin on an Apollo, licensed or not', async (context) => {
    if (process.env.UA_LIVE_UAD2 !== '1' || !hasApollo(luna)) return context.skip('needs an Apollo, and UA_LIVE_UAD2=1');
    const [track] = await session.newTrack({ name: 'PF test UAD-2', stemFormat: 'stereo' });
    made.tracks.push(track!.id);
    const uad2 = (await readCatalog(luna, session, track, true)).plugins.filter((p) => p.platform === 'uad');
    const pick = answer(process.env.UAD2_ASK ?? 'plate reverb', uad2).items[0]!.plugin;
    await insert(luna, session, track!, [{ plugin: pick }], `Insert ${pick.name}`);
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
    const { placed: slots } = await insert(luna, session, track!, items, 'Insert vocal chain');
    const at = items.findIndex((i) => i.options.length > 1);
    const placed = { ...items[at]!, ...slots[at]! };
    const from = pluginIn(placed)!;
    const to = step(swapOptions(placed), from, 1);
    await new Promise((r) => setTimeout(r, 600));
    const steps = stepsFrom();
    const { undoSteps } = await swap(session, placed, to);
    expect(undoSteps).toBe(1);
    expect(loaded(track!)).toEqual(items.map((i, n) => (n === at ? to.id : i.plugin.id)));
    expect(await steps()).toEqual([`Swap ${from.name} for ${to.name}`]);
    await session.undo();
    await Luna.settle(() => pluginIn(placed) === from, 'one undo brings the first plugin back');
  });

  it('puts plugins where they belong, making room, and says when there is none', async () => {
    const [track] = await session.newTrack({ name: 'PF test full', stemFormat: 'stereo' });
    made.tracks.push(track!.id);
    await track!.effects.load();
    await track!.effects.membersReady();
    const { plugins } = await readCatalog(luna, session, track, false);
    const pick = answer('plate reverb', plugins).items[0]!.plugin;
    await track!.insert(pick.id, { slot: track!.effectSlots[5]!.id });
    await insert(luna, session, track!, [{ plugin: pick }], `Insert ${pick.name}`);
    expect(track!.effectSlots[6]!.pluginId.value).toBe(pick.id);
    const eq = answer('surgical eq', plugins).items[0]!.plugin;
    for (let n = 0; n < 5; n++) await track!.insert(eq.id, { slot: `effect_${n}` });
    await new Promise((r) => setTimeout(r, 600));
    const steps = stepsFrom();
    const { moved } = await insert(luna, session, track!, [{ plugin: eq }], 'Insert before the reverbs');
    expect(moved.size).toBe(2); // no gap is left, so both reverbs go down one
    expect(loaded(track!)).toEqual([...Array(6).fill(eq.id), pick.id, pick.id]);
    expect(await steps()).toEqual(['Insert before the reverbs']);
    await expect(insert(luna, session, track!, [{ plugin: eq }], 'x')).rejects.toThrow('no effect slots are free');
  });

  it('starts plugins with a preset, which survives a swap that is undone and a move', async () => {
    const [track] = await session.newTrack({ name: 'PF test preset', stemFormat: 'stereo' });
    made.tracks.push(track!.id);
    const { plugins } = await readCatalog(luna, session, track, false);
    const options = ['LA-2A Tube Compressor', '1176AE Compressor'].map((name) => plugins.find((p) => p.name === name)!);
    const presets = await Promise.all(options.map(async (p) => suggestedPreset(fittingPresets(await readPresets(luna, p.id), 'Vocal chain', 'compressor'))!));
    console.log('presets', presets.map((p) => p.name).join(', '));
    const { placed, undoSteps } = await insert(luna, session, track!, [{ plugin: options[0]!, category: 'compressor', preset: presets[0] }], 'Insert');
    const item = { ...placed[0]!, options, category: 'compressor' as const };
    const { slot } = item;
    await Luna.settle(() => slot.presetName.value === presets[0]!.name, 'the preset is in');
    expect(undoSteps).toBe(2);
    await new Promise((r) => setTimeout(r, 1000));
    const settings = async (of: Luna.Effect) => {
      await of.controls.load();
      return of.params.map((p) => `${p.name.value} ${p.normalized.value?.toFixed(3)}`);
    };
    const before = await settings(slot);
    // LUNA lost these with presets that were loaded along with the plugin.
    const start = await lastStep();
    const swapped = await swap(session, item, options[1]!, presets[1]);
    await Luna.settle(() => slot.presetName.value === presets[1]!.name, 'the preset is in');
    await undoAll(swapped.undoSteps, start);
    await Luna.settle(() => slot.presetName.value === presets[0]!.name, 'undo brings the preset back too');
    await new Promise((r) => setTimeout(r, 2000));
    expect(await settings(slot)).toEqual(before);
    const eq = plugins.find((p) => p.name === 'Pro-Q 4') ?? plugins.find((p) => p.categories[0] === 'eq')!;
    const { moved } = await insert(luna, session, track!, [{ plugin: eq, category: 'eq' }], 'Insert');
    await new Promise((r) => setTimeout(r, 2000));
    expect(await settings(moved.get(slot)!)).toEqual(before);
  });

  it('leaves the dry sound in when a reverb goes on the track itself', async () => {
    const [track] = await session.newTrack({ name: 'PF test dry', stemFormat: 'stereo' });
    made.tracks.push(track!.id);
    const { plugins } = await readCatalog(luna, session, track, false);
    const plate = plugins.find((p) => p.name === 'Pure Plate Reverb')!; // starts with Wet Solo on, and so do its presets
    const preset = suggestedPreset(fittingPresets(await readPresets(luna, plate.id), 'Vocal chain', 'reverb'))!;
    await new Promise((r) => setTimeout(r, 600));
    const start = await lastStep();
    const { placed, undoSteps } = await insert(luna, session, track!, [{ plugin: plate, category: 'reverb', preset }], 'Insert reverb');
    const { slot } = placed[0]!;
    await Luna.settle(() => slot.presetName.value === preset.name, 'the preset is in');
    await new Promise((r) => setTimeout(r, 2000));
    expect(slot.params[wetSwitch(slot.params.map((p) => ({ name: p.name.value })))]!.normalized.value).toBe(0);
    console.log('presets', preset.name, 'undo steps', undoSteps);
    await undoAll(undoSteps, start);
    await Luna.settle(() => loaded(track!).length === 0, 'undo takes it out');
  });

  it('puts a reverb on a send, wet only, and shares its bus with the next track', async () => {
    const tracks: Luna.Track[] = [];
    for (const name of ['PF test send 1', 'PF test send 2']) {
      const [track] = await session.newTrack({ name, stemFormat: 'stereo' });
      made.tracks.push(track!.id);
      tracks.push(track!);
    }
    const { plugins } = await readCatalog(luna, session, tracks[0]!, false);
    await loadMix(session, tracks[0]!);
    // One that no bus has yet: the session's own bus would be shared.
    const pick = plugins.find((p) => p.categories[0] === 'reverb' && p.platform === 'uadx' && !busWith(session, tracks[0]!, p))!;
    const buses = (): string[] => session.buses.items.map((b) => b.id);
    const before = buses();
    const send = (track: Luna.Track) => insert(luna, session, track, [{ plugin: pick, category: 'reverb', isOnSend: true }], 'Insert reverb');
    await new Promise((r) => setTimeout(r, 600));
    const steps = stepsFrom();
    const first = await send(tracks[0]!); // LUNA names a step that makes a bus itself
    const { channel: bus, slot } = first.placed[0]!;
    expect(before).not.toContain(bus.id); // or the clean-up would delete the user's bus
    made.buses.push(bus);
    expect(await steps()).toEqual(['New Bus', 'Set wet and dry'].slice(0, first.undoSteps));
    expect(first.notWet).toEqual([]);
    expect(slot.params[wetControl(slot.params.map((p) => ({ name: p.name.value })))]!.normalized.value).toBe(1);
    const output = tracks[0]!.outputs.byId('send_0')!;
    await output.controls.load();
    expect(output.gain.real.value).toBeCloseTo(SEND_LEVEL, 1);
    const second = await send(tracks[1]!);
    expect([second.placed[0]!.isShared, second.placed[0]!.channel === bus, second.undoSteps]).toEqual([true, true, 1]);
    expect(sendsTo(tracks[1]!, bus as Luna.Bus)).toBe(true);
    for (let i = 0; i < 1 + first.undoSteps; i++) await session.undo();
    await Luna.settle(() => buses().join() === before.join(), 'undo takes the bus away');
  });
});

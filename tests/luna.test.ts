// The LUNA side against Luna.MockEngine: which plugins are offered, and how picks are inserted.
import { describe, expect, it } from 'vitest';
import { answer, followSlot, hasApollo, insert, InsertProblem, isLicensing, loadProblem, pluginIn, readCatalog, slotsAfterInserts, step, stripVendor, swap, swapDelay, swapOptions, Uad2Off, type Placed } from '../src/luna';
import { forgetPicks, pluginKey, readPicks, savePicks } from '../src/memory';

async function connected() {
  const engine = new Luna.MockEngine();
  const add = (id: string, name: string, manufacturer: string, more: object = {}): void => engine.addPlugin(id, { name, manufacturer, ...more });
  add('com.FabF.au.aumf_FQ4p', 'FabFilter Pro-Q 4', 'FabFilter');
  add('com.fabfilter.vst3.ProQ4', 'Pro-Q 4', 'FabFilter');
  add('com.FabF.au.aumf_FPds', 'Pro-DS', 'FabFilter');
  add('com.universal_audio_inc.vst.40AU', 'UAD Teletronix LA-2A', 'universal_audio_inc');
  engine.addPlugin('uaudio_studer_a800', { name: 'Studer A800 Tape Recorder', author: 'Universal Audio' });
  add('com.universal_audio_inc.vst.80AU', 'UAD Studer A800', 'universal_audio_inc');
  engine.addPlugin('uaudio_pure_plate', { name: 'Pure Plate Reverb', author: 'Universal Audio' });
  add('com.xfer.au.aumu_Srm2', 'Serum 2', 'Xfer Records', { effectType: 'instrument' });
  engine.addSession('abc', { name: 'Demo', tracks: ['Vocal'] });
  await engine.settled();
  const luna = await Luna.connect({ port_: engine.port() });
  await luna.plugins.watch().ready;
  const session = await luna.session();
  const track = session.tracks.items[0]!;
  await track.effects.load();
  return { engine, luna, session, track };
}
const loaded = (track: Luna.Track) => track.effectSlots.map((s) => s.pluginId.value || null);

describe('PluginFinder in LUNA', () => {
  it('offers effects once each, whatever their formats', async () => {
    const { luna, session, track } = await connected();
    const { plugins } = await readCatalog(luna, session, track);
    expect(plugins.map((p) => p.name).sort()).toEqual([
      'Pro-DS', 'Pro-Q 4', 'Pure Plate Reverb', 'Studer A800 Tape Recorder', 'UAD Studer A800', 'UAD Teletronix LA-2A',
    ]);
    expect(plugins.find((p) => p.name === 'Pro-Q 4')?.id).toBe('com.FabF.au.aumf_FQ4p');
    expect(plugins.every((p) => p.categories.length > 0)).toBe(true);
  });

  it('prefers the native version of the same hardware', async () => {
    const { engine, luna, session, track } = await connected();
    engine.addPlugin('uaudio_teletronix_la-2a_tc', { name: 'LA-2A Tube Compressor', author: 'Universal Audio' });
    await engine.settled();
    const { plugins } = await readCatalog(luna, session, track);
    expect(answer('vocal chain', plugins).items[1]!.plugin.id).toBe('uaudio_teletronix_la-2a_tc');
  });

  it('leaves out plugins LUNA has no license for', async () => {
    const { engine, luna, session, track } = await connected();
    engine.setValue('/plugins/uaudio_pure_plate', 'authorized', false);
    await engine.settled();
    const { plugins, unauthorized } = await readCatalog(luna, session, track);
    expect(unauthorized).toEqual(['Pure Plate Reverb']);
    expect(plugins.some((p) => p.id === 'uaudio_pure_plate')).toBe(false);
  });

  it('inserts a vocal chain in order as one undo step, preferring native UA plugins', async () => {
    const { engine, luna, session, track } = await connected();
    const { plugins } = await readCatalog(luna, session, track);
    const { title, items } = answer('vocal chain', plugins);
    expect(title).toBe('Vocal chain');
    const picks = items.map((i) => i.plugin);
    await insert(session, track, picks, 'Insert vocal chain');
    await engine.settled();
    expect(loaded(track).slice(0, 6)).toEqual([
      'com.FabF.au.aumf_FQ4p', 'com.universal_audio_inc.vst.40AU', 'com.FabF.au.aumf_FPds', 'uaudio_studer_a800', 'uaudio_pure_plate', null,
    ]);
    expect(engine.transactions).toEqual(['begin', 'commit']);
  });

  it('adds after what is there, even past a gap, and refuses a chain that does not fit', async () => {
    const { engine, luna, session, track } = await connected();
    const { plugins } = await readCatalog(luna, session, track);
    await track.insert('uaudio_pure_plate', { slot: 'effect_5' });
    await engine.settled();
    expect(slotsAfterInserts(track).map((s) => s.id)).toEqual(['effect_6', 'effect_7']);
    await expect(insert(session, track, plugins.slice(0, 3), 'x')).rejects.toThrow('2 effect slots are free after the last plugin on Vocal; this needs 3.');
    await insert(session, track, plugins.slice(0, 1), 'x');
    expect(loaded(track)[6]).toBe(plugins[0]!.id);
  });

  it('says which plugin did not load', async () => {
    const { luna, session, track } = await connected();
    const { plugins } = await readCatalog(luna, session, track);
    const gone = { ...plugins[0]!, id: 'com.gone.au.aufx_gone', name: 'Gone' };
    await expect(insert(session, track, [plugins[1]!, gone], 'x')).rejects.toThrow(/couldn’t load Gone \(mixer\.missing_plug-in\)/);
  });

  it('leaves out UAD-2 plugins when they are turned off, and notices when LUNA says so', async () => {
    const { luna, session, track } = await connected();
    const { plugins, hasUad2 } = await readCatalog(luna, session, track, false);
    expect(hasUad2).toBe(true);
    expect(plugins.map((p) => p.name).sort()).toEqual(['Pro-DS', 'Pro-Q 4', 'Pure Plate Reverb', 'Studer A800 Tape Recorder']);
    expect(loadProblem([{ name: 'UAD Neve Preamp', code: 'mixer.plugin_disabled.uad2' }])).toBeInstanceOf(Uad2Off);
    const other = loadProblem([{ name: 'X', code: 'mixer.missing_plug-in' }]);
    expect(other).toBeInstanceOf(InsertProblem);
    expect(other).not.toBeInstanceOf(Uad2Off);
  });

  it('leaves licensing to LUNA', () => {
    expect(isLicensing('mixer.plugin_demo_not_started.uad2')).toBe(true);
    expect(isLicensing('mixer.plugin_disabled.uad2')).toBe(false);
    expect(isLicensing('mixer.missing_plug-in')).toBe(false);
  });

  it('knows when an Apollo is connected', async () => {
    const { engine, luna } = await connected();
    await luna.drivers.watch().ready;
    const connect = async (...drivers: object[]) => {
      engine.setValue('/drivers', 'connected', drivers);
      await engine.settled();
      return hasApollo(luna);
    };
    expect(await connect({ id: 'a', type: 'built_in', name: 'MacBook Pro Speakers' })).toBe(false);
    expect(await connect({ id: 'a', type: 'built_in', name: 'MacBook Pro Speakers' }, { id: 'b', type: 'apollo_thunderbolt', name: 'Studio A' })).toBe(true);
    for (const type of ['apollo', 'apollo_usb', 'apollo_firewire']) expect(await connect({ id: 'b', type, name: 'Studio A' })).toBe(true);
    expect(await connect({ id: 'c', type: 'volt', name: 'Volt 2' })).toBe(false);
  });

  it('asks what an unclear chain is for', () => {
    expect(answer('a nice chain', []).problem).toMatch(/Say what the chain is for/);
  });

  it('names the steps no plugin here can do, and never offers one to buy', async () => {
    const { luna, session, track } = await connected();
    const { plugins } = await readCatalog(luna, session, track);
    const some = answer('vocal chain', plugins.filter((p) => p.name !== 'Pro-DS'));
    expect(some.items).toHaveLength(4);
    expect(some.missing).toEqual(['Tame sibilance']);
    const none = answer('vocal chain', []);
    expect(none.title).toBeUndefined();
    expect(none.items).toEqual([]);
    expect(none.problem).toBe('None of the plugins available here fit a vocal chain.');
  });

  it('strips vendor names only at a word boundary', () => {
    expect(stripVendor('FabFilter Pro-Q 4', 'FabFilter')).toBe('Pro-Q 4');
    expect(stripVendor('Wavesfactory Cassette', 'Waves')).toBe('Wavesfactory Cassette');
  });
});

describe('swapping an inserted plugin', () => {
  async function inserted() {
    const all = await connected();
    const { engine, luna, session, track } = all;
    const { plugins } = await readCatalog(luna, session, track);
    const named = (name: string) => plugins.find((p) => p.name === name)!;
    const options = ['Pro-Q 4', 'Pro-DS', 'UAD Studer A800'].map(named);
    const [slot] = await insert(session, track, [options[0]!], 'Insert');
    await engine.settled();
    const placed: Placed = { channel: track, slot: slot!, options };
    return { ...all, options, placed };
  }

  it('replaces it in its slot, as one undo step', async () => {
    const { engine, session, track, options, placed } = await inserted();
    engine.transactions.length = 0;
    await swap(session, placed, options[1]!);
    await engine.settled();
    expect(loaded(track).slice(0, 2)).toEqual([options[1]!.id, null]);
    expect(pluginIn(placed)).toBe(options[1]);
    expect(engine.transactions).toEqual(['begin', 'commit']);
  });

  it('knows when it is bypassed, also after a swap', async () => {
    const { session, options, placed } = await inserted();
    const seen: (boolean | undefined)[] = [];
    const release = followSlot(placed.slot, () => seen.push(placed.slot.bypassed.value));
    expect(placed.slot.bypassed.value).toBe(false);
    await placed.slot.setBypassed(true);
    await Luna.settle(() => seen.at(-1) === true, 'the listener hears of it');
    await placed.slot.setBypassed(false);
    await Luna.settle(() => seen.at(-1) === false, 'the listener hears of it');
    await swap(session, placed, options[1]!);
    await placed.slot.setBypassed(true);
    await Luna.settle(() => seen.at(-1) === true, 'the listener hears of it');
    release();
  });

  it('spaces out swaps of Audio Units', async () => {
    const { session, options, placed } = await inserted();
    const au = options[0]!.id;
    expect(swapDelay(placed.slot, [au])).toBe(0);
    await swap(session, placed, options[1]!);
    const now = Date.now();
    expect(swapDelay(placed.slot, [au, 'com.x.vst3.y'], now)).toBeGreaterThan(2000);
    expect(swapDelay(placed.slot, ['com.x.vst3.x', 'com.x.vst3.y'], now)).toBe(0);
    expect(swapDelay(placed.slot, [au], now + 3000)).toBe(0);
  });

  it('steps around the options, past UAD-2 plugins', async () => {
    const { options, placed } = await inserted();
    const offered = swapOptions(placed);
    expect(offered).toEqual(options.slice(0, 2));
    expect(step(offered, options[0]!, 1)).toBe(options[1]);
    expect(step(offered, options[1]!, 1)).toBe(options[0]);
    expect(step(offered, options[0]!, -1)).toBe(options[1]);
  });

  it('never replaces what the user put there', async () => {
    const { engine, session, track, options, placed } = await inserted();
    await placed.slot.setPlugin('uaudio_pure_plate');
    await engine.settled();
    expect(pluginIn(placed)).toBeUndefined();
    await expect(swap(session, placed, options[1]!)).rejects.toThrow('changed in LUNA');
    expect(loaded(track)[0]).toBe('uaudio_pure_plate');
    await placed.slot.clear();
    await engine.settled();
    expect(pluginIn(placed)).toBeUndefined();
  });

  it('says what undo brings back when the other one does not load', async () => {
    const { session, options, placed } = await inserted();
    const gone = { ...options[1]!, id: 'com.gone.au.aufx_gone', name: 'Gone' };
    await expect(swap(session, placed, gone)).rejects.toThrow('LUNA couldn’t load Gone (mixer.missing_plug-in). Undo brings back Pro-Q 4, or try another.');
  });
});

describe('remembered picks', () => {
  it('keeps picks in LUNA’s storage, and forgets a step set back to the first pick', async () => {
    const { luna, session, track } = await connected();
    const store = luna.storage.context('test.pluginfinder');
    const { plugins } = await readCatalog(luna, session, track);
    const [a, b] = plugins as [typeof plugins[0], typeof plugins[0]];
    expect(await readPicks(store)).toEqual({});
    await savePicks(store, [{ key: 'x', plugin: a, isDefault: false }]);
    await savePicks(store, [{ key: 'y', plugin: b, isDefault: false }]);
    expect(await readPicks(store)).toEqual({ x: pluginKey(a), y: pluginKey(b) });
    await savePicks(store, [{ key: 'x', plugin: b, isDefault: true }]);
    expect(await readPicks(store)).toEqual({ y: pluginKey(b) });
    await forgetPicks(store);
    expect(await readPicks(store)).toEqual({});
  });

  it('ignores storage it does not understand', async () => {
    const store = { get: async () => ({ x: 3, y: 'a||b' }) as never, set: async () => {} };
    expect(await readPicks(store)).toEqual({ y: 'a||b' });
    expect(await readPicks({ ...store, get: async () => ['x'] as never })).toEqual({});
  });
});

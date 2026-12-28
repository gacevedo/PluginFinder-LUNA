// DOM wiring: connects to LUNA, follows the focused channel, asks and inserts. The answers come
// from src/engine and everything that touches LUNA is in luna.ts.
import { busWith, categoryOf, followMix, isSpace, sendsOf, stepsDone } from './channel';
import { fittingPresets, suggestedPreset, type Fit, type Preset } from './engine/presets';
import { examplesFor } from './engine/tracks';
import { CATEGORIES, characterName, type Plugin } from './engine/types';
import { SEND_LEVEL, answer, followSlot, hasApollo, insert, InsertProblem, pluginIn, readCatalog, readPresets, step, swap, swapOptions, Uad2Off, type Answer, type Channel, type Item, type Placed } from './luna';
import { forgetPicks, pluginKey, readOnSends, readPicks, readUsesPresets, saveOnSends, savePicks, saveUsesPresets, type Picks, type Store } from './memory';

function $<T extends HTMLElement = HTMLElement>(id: string): T {
  const el = document.getElementById(id);
  if (!el) throw new Error(`index.html has no #${id}`);
  return el as T;
}
function make<K extends keyof HTMLElementTagNameMap>(tag: K, className: string, text = ''): HTMLElementTagNameMap[K] {
  return Object.assign(document.createElement(tag), { className, textContent: text });
}

let luna: Luna.Client;
let session: Luna.Session | undefined;
let releases: Luna.Unsubscribe[] = [];
let question = '';
let shown: Answer | undefined;
let store: Store;
let picks: Picks = {};
/** What the user changed in the chain on show, by the step's purpose: the plugin's key, or a step left out. */
let swapped = new Map<string, string>();
/** Steps the user left out or put back in, by purpose: whether each is left out. */
let leftOut = new Map<string, boolean>();
/** Steps that a plugin on the channel does already. */
let done = new Map<Item, Plugin>();
let isOnSends = false;
let usesPresets = true;
/** Each plugin's presets, by its id, read when it is first shown and again after the next question. */
let library = new Map<string, Preset[] | Promise<Preset[]>>();
/** The presets the user chose for a step, by its purpose and the plugin's id: a uid, or '' for the default settings. */
let chosenPresets = new Map<string, string>();
/** What was just inserted, to try other plugins in its place. */
let placed: { target: Channel; title: string; isChain: boolean; items: Placed[]; releases: Luna.Unsubscribe[] } | undefined;
let isBusy = false;
/** Follows the Apollo; the checkbox overrides it until the hardware changes or the page closes. */
let includesUad2 = true;
/** Counts asks, so a slow answer can't replace a newer one. */
let asks = 0;

/** The Add On's id in manifest.json. */
const STORAGE = 'com.gabrielacevedo.pluginfinder.luna';
const UNDO_KEYS = /mac/i.test(navigator.platform) ? '⌘Z' : 'Ctrl+Z';

const channel = (): Channel | undefined => session?.focusedChannel.value;

function say(text: string, kind: '' | 'error' | 'done' = ''): void {
  $('message').textContent = text;
  $('message').className = kind;
}

const problemText = (error: unknown): string => {
  if (error instanceof InsertProblem) return error.message;
  const { code, message } = error as { code?: string; message?: string };
  return `LUNA refused: ${message ?? String(error)}${code ? ` (${code})` : ''}`;
};

async function ask(): Promise<void> {
  if (!question || !luna) return;
  const id = ++asks;
  try {
    const { plugins, unauthorized, hasUad2 } = await readCatalog(luna, session, channel(), includesUad2);
    if (id !== asks) return;
    shown = answer(question, plugins, picks);
    library = new Map();
    $('count').textContent = `${plugins.length} plugins${unauthorized.length ? `, ${unauthorized.length} unlicensed left out` : ''}`;
    $('uad2-option').hidden = !hasUad2;
    render();
  } catch (error) {
    if (id === asks) say(problemText(error), 'error');
  }
}

function setUad2(isOn: boolean): void {
  includesUad2 = isOn;
  $<HTMLInputElement>('uad2').checked = isOn;
  void ask();
}

const canSend = (target: Channel): boolean => sendsOf(target).length > 0;
const goesOnSend = (item: Item): boolean => {
  const target = channel();
  return isOnSends && isSpace(categoryOf(item)) && !!target && canSend(target);
};
const isLeftOut = (item: Item): boolean => leftOut.get(item.purpose ?? '') ?? done.has(item);

/** The step's plugin: the user's own, or for a send one that is on a bus to share already. */
function chosen(item: Item): Plugin {
  const own = item.options.find((p) => pluginKey(p) === swapped.get(item.purpose ?? ''));
  const target = channel();
  if (own || !item.purpose || (item.key && picks[item.key]) || !session || !target || !goesOnSend(item)) return own ?? item.plugin;
  const on = session;
  return item.options.find((p) => busWith(on, target, p)) ?? item.plugin;
}

function presetsOf(plugin: Plugin): Preset[] | Promise<Preset[]> {
  const known = library.get(plugin.id);
  if (known) return known;
  const into = library;
  const reading = readPresets(luna, plugin.id).then((presets) => {
    into.set(plugin.id, presets);
    if (presets.length && into === library) render();
    return presets;
  });
  library.set(plugin.id, reading);
  return reading;
}

const presetKey = (item: Item, plugin: Plugin): string => `${item.purpose}|${plugin.id}`;
function presetFrom(fits: Fit[], item: Item, plugin: Plugin): Preset | undefined {
  const own = chosenPresets.get(presetKey(item, plugin));
  return own === undefined ? suggestedPreset(fits) : fits.find((f) => f.preset.uid === own)?.preset;
}
/** What a step's plugin starts with, once its presets are read. */
async function startingPreset(title: string | undefined, item: Item, plugin: Plugin): Promise<Preset | undefined> {
  if (!title || !usesPresets) return undefined;
  return presetFrom(fittingPresets(await presetsOf(plugin), title, item.category ?? plugin.categories[0]!), item, plugin);
}

/** Runs one edit of LUNA at a time, and shows what went wrong. */
async function edit(doing: string, work: () => Promise<string>): Promise<void> {
  if (isBusy) return;
  isBusy = true;
  render();
  say(doing);
  try {
    say(await work(), 'done');
  } catch (error) {
    say(problemText(error), 'error');
    if (error instanceof Uad2Off) setUad2(false);
  } finally {
    isBusy = false;
    render();
  }
}

/** Saves picks for next time. The plugins are in by now, so a failure is only worth a mention. */
async function remember(items: { item: { key?: string; options: Plugin[] }; plugin: Plugin }[]): Promise<string> {
  const choices = items.flatMap(({ item: { key, options }, plugin }) => (key ? [{ key, plugin, isDefault: plugin === options[0] }] : []));
  if (!choices.length) return '';
  try {
    picks = await savePicks(store, choices);
    return '';
  } catch (error) {
    console.error(error);
    return ' Your pick couldn’t be saved for next time.';
  }
}

function insertItems(items: Item[], title?: string): void {
  const target = channel();
  if (!session || !target || !items.length) return;
  const on = session;
  const plugins = items.map(chosen);
  const what = plugins.length === 1 ? plugins[0]!.name : `${plugins.length} plugins`;
  void edit(`Loading ${what}…`, async () => {
    const presets = await Promise.all(items.map((item, i) => startingPreset(title, item, plugins[i]!)));
    const additions = items.map((item, i) => ({ plugin: plugins[i]!, category: item.category, isOnSend: goesOnSend(item), preset: presets[i] }));
    const { placed: slots, moved, notWet, undoSteps } = await insert(luna, on, target, additions, `Insert ${title?.toLowerCase() ?? what}`);
    const added = items.map(({ options, category, purpose, key }, i): Placed => ({
      ...slots[i]!, options, category, purpose, key,
      // Whoever wanted this one at its default settings wants the others so too.
      presetsFor: chosenPresets.get(presetKey(items[i]!, plugins[i]!)) === '' ? undefined : title,
    }));
    placed?.items.forEach((item) => (item.slot = moved.get(item.slot) ?? item.slot));
    if (session === on) place(added, target, title);
    const note = await remember(items.flatMap((item, i) => (swapped.has(item.purpose ?? '') ? [{ item, plugin: plugins[i]! }] : [])));
    return `Inserted ${what} on ${target.name.value ?? 'the channel'}. ${undoText(undoSteps, 'undoes it')}${sendText(added, notWet)}${note}`;
  });
}

const undoText = (steps: number, does: string): string => (steps === 1 ? `${UNDO_KEYS} ${does}.` : `${UNDO_KEYS} twice ${does}.`);
const wetText = (plugins: Plugin[]): string => (plugins.length ? ` Set ${plugins.map((p) => p.name).join(' and ')} to 100% wet: it has no mix control I recognize.` : '');
const sendText = (items: Placed[], notWet: Plugin[]): string => (items.some((i) => i.isNewSend) ? ` The send is at ${String(SEND_LEVEL).replace('-', '−')} dB.` : '') + wetText(notWet);

/** Shows what was inserted. Single plugins inserted one after the other on a channel stay together. */
function place(items: Placed[], target: Channel, title?: string): void {
  const earlier = !title && placed && !placed.isChain && placed.target === target
    ? placed.items.filter((i) => pluginIn(i) && !items.some((n) => n.slot === i.slot)) : [];
  clearPlaced();
  const all = [...earlier, ...items];
  placed = {
    target,
    title: `${title ?? 'Inserted'} on ${target.name.value ?? 'the channel'}`,
    isChain: title !== undefined,
    items: all,
    releases: all.map(({ slot }) => followSlot(slot, render)),
  };
}

function clearPlaced(): void {
  placed?.releases.forEach((u) => u());
  placed = undefined;
}

/** Back to the answer, which starts with what the user settled on. */
function finishPlaced(): void {
  clearPlaced();
  swapped = new Map();
  leftOut = new Map();
  chosenPresets = new Map();
  say('');
  render();
  void ask();
}

function swapPlaced(item: Placed, by: 1 | -1): void {
  const from = pluginIn(item);
  if (!session || !from) return;
  const on = session;
  const to = step(swapOptions(item), from, by);
  void edit(`Loading ${to.name}…`, async () => {
    const preset = item.presetsFor && usesPresets ? suggestedPreset(fittingPresets(await presetsOf(to), item.presetsFor, item.category ?? to.categories[0]!)) : undefined;
    const { isWet, undoSteps } = await swap(on, item, to, preset);
    return `${to.name} replaced ${from.name}. ${undoText(undoSteps, 'brings it back')}${wetText(isWet ? [] : [to])}${await remember([{ item, plugin: to }])}`;
  });
}

/** The focused button's or checkbox's `data-id`, to focus it again after a render or once it is enabled. */
let focused: string | undefined;

function button(id: string, text: string, label: string, action: () => void, isEnabled = true): HTMLButtonElement {
  const el = make('button', '', text);
  el.dataset.id = id;
  el.setAttribute('aria-label', label);
  el.title = label;
  el.disabled = !isEnabled;
  el.onclick = action;
  return el;
}

const ICONS = {
  power: '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M8 1.8v5.4M4.6 3.8a5.2 5.2 0 1 0 6.8 0"/></svg>',
  open: '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M9.5 2.5h4v4M13.5 2.5 8 8M6.5 3.5h-4v10h10v-4"/></svg>',
};
function iconButton(id: string, icon: keyof typeof ICONS, label: string, action: () => void): HTMLButtonElement {
  const el = button(id, '', label, action, !isBusy);
  el.classList.add('icon', icon);
  el.innerHTML = ICONS[icon];
  return el;
}

function checkbox(id: string, isOn: boolean, change: (isOn: boolean) => void): HTMLInputElement {
  const el = make('input', '');
  el.type = 'checkbox';
  el.id = el.dataset.id = id;
  el.checked = isOn;
  el.disabled = isBusy;
  el.onchange = () => change(el.checked);
  return el;
}

/** Previous and next, with which of the options this one is between them. */
function arrows(id: string, what: string, plugin: Plugin, options: Plugin[], move: (by: 1 | -1) => void): HTMLElement {
  const el = make('div', 'arrows');
  const count = make('span', 'count', `${options.indexOf(plugin) + 1}/${options.length}`);
  count.title = `Plugin ${options.indexOf(plugin) + 1} of ${options.length} for ${what}`;
  el.append(
    button(`${id} previous`, '‹', `Previous plugin for ${what}`, () => move(-1), !isBusy),
    count,
    button(`${id} next`, '›', `Next plugin for ${what}`, () => move(1), !isBusy),
  );
  return el;
}

interface Row { row: HTMLElement; text: HTMLElement; step: HTMLLabelElement; controls: HTMLElement }

/** A step of a chain shows its purpose, and what the plugin is like only when pointed at. */
function pluginRow(plugin: Plugin, purpose?: string, notes: string[] = []): Row {
  const row = make('div', 'row');
  const text = make('div', 'text');
  const step = make('label', 'step');
  step.append(make('div', 'name', `${plugin.isFavorite ? '★ ' : ''}${plugin.name}`));
  const facts = [plugin.vendor, plugin.categories.map((c) => CATEGORIES[c].name).join(', '), plugin.character.slice(0, 3).map(characterName).join(', '), ...notes];
  const all = facts.filter(Boolean).join(' · ');
  if (purpose) {
    step.append(make('div', 'purpose', purpose));
    step.title = all;
  }
  const main = plugin.categories[0];
  step.append(make('div', 'facts', purpose ? [plugin.vendor, main && CATEGORIES[main].name, ...notes].filter(Boolean).join(' · ') : all));
  const controls = make('div', 'controls');
  text.append(step);
  row.append(text, controls);
  return { row, text, step, controls };
}

function renderPlaced(list: HTMLElement): boolean {
  const rows = (placed?.items ?? []).flatMap((item) => {
    const plugin = pluginIn(item);
    return plugin ? [{ item, plugin }] : [];
  });
  if (!placed || !rows.length) return false;
  const head = make('div', 'head');
  head.append(make('h2', '', placed.title), button('done', 'Done', 'Done with these plugins', finishPlaced, !isBusy));
  list.append(head);
  for (const { item, plugin } of rows) {
    const id = item.slot.path;
    const options = swapOptions(item);
    const { row, controls } = pluginRow(plugin, item.purpose, [item.isOnSend ? `on ${item.channel.name.value ?? 'a bus'}` : '', item.slot.presetName.value ?? '']);
    const isOff = item.slot.bypassed.value === true;
    row.classList.toggle('off', isOff);
    // Other channels may use a shared bus: changing it from here would change them too.
    if (!item.isShared) {
      if (options.length > 1) controls.append(arrows(id, item.purpose?.toLowerCase() ?? 'this slot', plugin, options, (by) => swapPlaced(item, by)));
      const bypass = iconButton(`${id} bypass`, 'power', `Bypass ${plugin.name}`, () => void edit('', async () => { await item.slot.setBypassed(!isOff); return ''; }));
      bypass.setAttribute('aria-pressed', String(isOff));
      controls.append(bypass);
    }
    controls.append(iconButton(`${id} open`, 'open', `Open ${plugin.name}`, () => void edit('', async () => { await item.slot.openEditor(); return ''; })));
    list.append(row);
  }
  return placed.isChain;
}

function render(): void {
  const active = document.activeElement instanceof HTMLElement ? document.activeElement : undefined;
  if (active && active !== document.body) focused = active.dataset.id;
  const list = $('results');
  list.replaceChildren();
  const target = channel();
  $('target').textContent = !session ? 'No session open' : target ? `On ${target.name.value ?? 'the focused channel'}` : 'Select a track to insert on';
  renderExamples(target);
  done = shown?.title && session && target ? stepsDone(luna, session, target, shown.items) : new Map();
  $('presets-option').hidden = !shown?.title;
  $('forget').hidden = !Object.keys(picks).length;
  const isChainPlaced = renderPlaced(list);
  $('target').hidden = isChainPlaced;
  list.className = isChainPlaced || shown?.title ? 'steps' : '';
  if (shown && !isChainPlaced) renderAnswer(list, shown, !!target && !isBusy);
  const again = focused === undefined ? undefined : [...document.querySelectorAll<HTMLButtonElement | HTMLInputElement | HTMLSelectElement>('[data-id]')].find((b) => b.dataset.id === focused);
  if (again && !again.disabled) again.focus();
}

let examples: string[] = [];
function renderExamples(target: Channel | undefined): void {
  $('examples').hidden = !!shown;
  const next = examplesFor(target?.name.value, target instanceof Luna.Track ? target.instrumentDetermined.value : undefined, target instanceof Luna.Bus && target.isMaster);
  if (next.join() === examples.join()) return;
  examples = next;
  $('examples').replaceChildren(...next.map((example) => {
    const el = make('button', 'example', example);
    el.onclick = () => submit(example);
    return el;
  }));
}

/** The bus a reverb or delay would share, by name, when one has it already. */
function busFor(plugin: Plugin): string | undefined {
  const target = channel();
  const bus = session && target ? busWith(session, target, plugin) : undefined;
  return bus && (bus.name.value ?? 'a bus');
}

/** The preset a step starts with, to change or turn off. Undefined when none fits. */
function presetChoice(title: string, item: Item, plugin: Plugin): HTMLElement | undefined {
  const presets = presetsOf(plugin);
  if (presets instanceof Promise) return undefined; // it renders again when they are read
  const fits = fittingPresets(presets, title, item.category ?? plugin.categories[0]!);
  if (!fits.length) return undefined;
  const el = make('select', 'preset');
  const id = `preset ${item.purpose}`;
  el.dataset.id = id;
  el.disabled = isBusy;
  el.setAttribute('aria-label', `Preset for ${plugin.name}`);
  el.append(new Option('Default settings', ''), ...fits.map(({ preset }) => new Option(preset.name.trim(), preset.uid)));
  el.value = presetFrom(fits, item, plugin)?.uid ?? '';
  el.onchange = () => {
    chosenPresets.set(presetKey(item, plugin), el.value);
    render();
  };
  const row = make('label', 'presets', 'Preset');
  row.append(el);
  return row;
}

/** One setting for every reverb and delay, so only one of these is ever shown. */
function sendOption(text: string): HTMLElement {
  const el = make('label', 'sends');
  el.append(checkbox('sends', isOnSends, (isOn) => {
    isOnSends = isOn;
    render();
    saveOnSends(store, isOn).catch((e: unknown) => say(problemText(e), 'error'));
  }), text);
  return el;
}

function renderAnswer(list: HTMLElement, { title, items, missing, problem, offer }: Answer, canInsert: boolean): void {
  const wanted = title ? items.filter((i) => !isLeftOut(i)) : items;
  const target = channel();
  const spaces = target && canSend(target) ? wanted.filter((i) => isSpace(categoryOf(i))) : [];
  if (title) {
    const head = make('div', 'head');
    const count = wanted.length;
    const all = button('insert chain', count ? `Insert ${count}` : 'Insert', count === 1 ? 'Insert 1 plugin' : `Insert ${count} plugins`, () => insertItems(wanted, title), canInsert && count > 0);
    all.className = 'primary';
    head.append(make('h2', '', title), all);
    list.append(head);
  } else if (spaces.length) {
    list.append(sendOption(spaces.length === items.length ? 'On a send' : 'Reverb and delay on a send'));
  }
  if (problem) list.append(make('p', 'problem', problem));
  if (offer) {
    const el = button('offer', `Show a ${offer.toLowerCase()}`, `Show a ${offer.toLowerCase()}`, () => submit(offer));
    el.classList.add('offer');
    list.append(el);
  }
  items.forEach((item, i) => {
    const { purpose, options, key } = item;
    const plugin = chosen(item);
    const notes = key !== undefined && picks[key] === pluginKey(plugin) ? ['your pick'] : [];
    const isStep = title !== undefined && purpose !== undefined;
    const bus = goesOnSend(item) ? busFor(plugin) : undefined;
    if (!isStep && goesOnSend(item)) notes.push(bus ? `shares ${bus}` : 'new bus');
    const { row, text, step: label, controls } = pluginRow(plugin, isStep ? purpose : undefined, notes);
    if (!isStep) {
      const el = button(`insert ${plugin.id}`, 'Insert', `Insert ${plugin.name}`, () => insertItems([item]), canInsert);
      el.className = 'insert';
      controls.append(el);
      list.append(row);
      return;
    }
    const isIncluded = !isLeftOut(item);
    row.classList.toggle('off', !isIncluded);
    const include = checkbox(`include-${i}`, isIncluded, (isOn) => {
      leftOut.set(purpose, !isOn);
      render();
    });
    include.setAttribute('aria-label', `Include ${plugin.name}: ${purpose.toLowerCase()}`);
    label.htmlFor = include.id;
    row.prepend(include);
    const there = done.get(item);
    if (there) label.querySelector('.facts')!.replaceWith(make('div', 'there', `Already there: ${there.name}`));
    // A plugin on a shared bus has its settings already.
    const preset = isIncluded && usesPresets && !bus ? presetChoice(title, item, plugin) : undefined;
    if (preset) text.append(preset);
    if (item === spaces[0]) {
      const where = !isOnSends ? '' : bus ? ` (shares ${bus})` : ' (new bus)';
      text.append(sendOption(spaces.length > 1 ? 'Reverb and delay on a send' : `On a send${where}`));
    }
    if (options.length > 1) {
      controls.append(arrows(purpose, purpose.toLowerCase(), plugin, options, (by) => {
        swapped.set(purpose, pluginKey(step(options, plugin, by)));
        render();
      }));
    }
    list.append(row);
  });
  if (missing?.length) list.append(make('p', 'problem', `No plugin available here for: ${missing.join(', ').toLowerCase()}.`));
}

async function bindSession(): Promise<void> {
  const next = luna.sessions.current();
  if (next === session) return;
  releases.forEach((u) => u());
  releases = [];
  session = next;
  clearPlaced();
  if (session) {
    await session.ready();
    if (session !== next) return;
    let followed: Luna.Unsubscribe[] = [];
    const follow = (): void => {
      followed.forEach((u) => u());
      const target = channel();
      followed = target ? [target.name.onChange(render), followMix(next, target, render)] : [];
      if (target instanceof Luna.Track) followed.push(target.instrumentDetermined.onChange(render));
      render();
      void ask(); // which plugins fit depends on the channel's format
    };
    releases.push(session.focusedChannel.onChange(follow), () => followed.forEach((u) => u()));
    follow();
  } else {
    render();
  }
}

async function connect(): Promise<void> {
  for (;;) {
    try {
      luna = await Luna.connect(); // ?port= inside LUNA, else LUNA on localhost
      break;
    } catch (e) {
      say(e instanceof Luna.NotRunning ? 'Waiting for LUNA…' : problemText(e));
      await new Promise((r) => setTimeout(r, 1500));
    }
  }
  Luna.bindShortcuts(luna);
  luna.status.onChange(() => say(luna.status.value === 'disconnected' ? 'Reconnecting to LUNA…' : ''));
  say('Reading your plugins…');
  await Promise.all([luna.sessions.ready(), luna.plugins.watch().ready, luna.drivers.watch().ready]);
  store = luna.storage.context(STORAGE);
  try {
    picks = await readPicks(store);
    isOnSends = await readOnSends(store);
    usesPresets = await readUsesPresets(store);
    $<HTMLInputElement>('presets').checked = usesPresets;
  } catch (error) {
    console.error(error); // only what was remembered is missing
  }
  let isConnected = hasApollo(luna);
  setUad2(isConnected);
  luna.drivers.connected.onChange(() => {
    if (hasApollo(luna) === isConnected) return;
    isConnected = !isConnected;
    setUad2(isConnected);
  });
  say('');
  luna.sessions.focused.onChange(() => void bindSession());
  luna.sessions.onChange(() => void bindSession());
  await bindSession();
  render();
  await ask(); // a question typed while connecting
}

function submit(text: string): void {
  question = text.trim();
  $<HTMLInputElement>('question').value = text;
  say('');
  swapped = new Map();
  leftOut = new Map();
  chosenPresets = new Map();
  clearPlaced();
  if (question) return void ask();
  asks++;
  shown = undefined;
  render();
}

$<HTMLFormElement>('ask').onsubmit = (event) => {
  event.preventDefault();
  submit($<HTMLInputElement>('question').value);
};
$<HTMLInputElement>('uad2').onchange = (event) => {
  setUad2((event.target as HTMLInputElement).checked);
};
$<HTMLInputElement>('presets').onchange = (event) => {
  usesPresets = (event.target as HTMLInputElement).checked;
  render();
  saveUsesPresets(store, usesPresets).catch((e: unknown) => say(problemText(e), 'error'));
};
$('forget').onclick = () =>
  void edit('', async () => {
    picks = await forgetPicks(store);
    void ask();
    return 'Forgot the plugins you swapped in.';
  });
// However the field is emptied, go back to the examples.
$('question').addEventListener('input', () => {
  if (!$<HTMLInputElement>('question').value.trim()) submit('');
});
renderExamples(undefined);
connect().catch((e: unknown) => say(problemText(e), 'error'));

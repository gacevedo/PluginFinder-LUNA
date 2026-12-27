// DOM wiring: connects to LUNA, follows the focused channel, asks and inserts. The answers come
// from src/engine and everything that touches LUNA is in luna.ts.
import { CATEGORIES, characterName, type Plugin } from './engine/types';
import { answer, followSlot, hasApollo, insert, InsertProblem, pluginIn, readCatalog, step, swap, swapOptions, Uad2Off, type Answer, type Channel, type Item, type Placed } from './luna';
import { forgetPicks, pluginKey, readPicks, savePicks, type Picks, type Store } from './memory';

const EXAMPLES = ['Vocal chain', 'Vintage vocal chain', 'Drum bus chain', 'Mastering chain', 'Fix a muddy vocal', 'Warm tape saturation'];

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
let skipped = new Set<string>();
/** What was just inserted, to try other plugins in its place. */
let placed: { title: string; isChain: boolean; items: Placed[]; releases: Luna.Unsubscribe[] } | undefined;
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

/** The step's plugin after the user's own changes. */
const chosen = (item: Item): Plugin => item.options.find((p) => pluginKey(p) === swapped.get(item.purpose ?? '')) ?? item.plugin;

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
    const slots = await insert(on, target, plugins, `Insert ${title?.toLowerCase() ?? what}`);
    const added = items.map(({ options, purpose, key }, i): Placed => ({ channel: target, slot: slots[i]!, options, purpose, key }));
    if (session === on) place(added, target, title);
    const note = await remember(items.flatMap((item, i) => (swapped.has(item.purpose ?? '') ? [{ item, plugin: plugins[i]! }] : [])));
    return `Inserted ${what} on ${target.name.value ?? 'the channel'}. ${UNDO_KEYS} undoes it.${note}`;
  });
}

/** Shows what was inserted. Single plugins inserted one after the other on a channel stay together. */
function place(items: Placed[], target: Channel, title?: string): void {
  const earlier = !title && placed && !placed.isChain && placed.items[0]?.channel === target
    ? placed.items.filter((i) => pluginIn(i) && !items.some((n) => n.slot === i.slot)) : [];
  clearPlaced();
  const all = [...earlier, ...items];
  placed = {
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
    await swap(on, item, to);
    return `${to.name} replaced ${from.name}. ${UNDO_KEYS} brings it back.${await remember([{ item, plugin: to }])}`;
  });
}

/** The focused button's `data-id`, to focus it again after a render or once it is enabled. */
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

function arrows(id: string, what: string, move: (by: 1 | -1) => void): HTMLElement {
  const el = make('div', 'arrows');
  el.append(
    button(`${id} previous`, '‹', `Previous plugin for ${what}`, () => move(-1), !isBusy),
    button(`${id} next`, '›', `Next plugin for ${what}`, () => move(1), !isBusy),
  );
  return el;
}

function pluginRow(plugin: Plugin, options: Plugin[], purpose: string | undefined, isOwnPick: boolean): { row: HTMLElement; controls: HTMLElement } {
  const row = make('div', 'row');
  const text = make('div', 'text');
  text.append(make('div', 'name', `${plugin.isFavorite ? '★ ' : ''}${plugin.name}`));
  if (purpose) text.append(make('div', 'purpose', purpose));
  const facts = [
    plugin.vendor, plugin.categories.map((c) => CATEGORIES[c].name).join(', '), plugin.character.slice(0, 3).map(characterName).join(', '),
    options.length > 1 ? `${options.indexOf(plugin) + 1} of ${options.length}` : '', isOwnPick ? 'your pick' : '',
  ];
  text.append(make('div', 'facts', facts.filter(Boolean).join(' · ')));
  const controls = make('div', 'controls');
  row.append(text, controls);
  return { row, controls };
}

function renderPlaced(list: HTMLElement): boolean {
  const rows = (placed?.items ?? []).flatMap((item) => {
    const plugin = pluginIn(item);
    return plugin ? [{ item, plugin }] : [];
  });
  if (!placed || !rows.length) return false;
  const head = make('div', 'chain');
  head.append(make('h2', '', placed.title), button('done', 'Done', 'Done with these plugins', finishPlaced, !isBusy));
  list.append(head);
  for (const { item, plugin } of rows) {
    const id = item.slot.path;
    const options = swapOptions(item);
    const { row, controls } = pluginRow(plugin, options, item.purpose, false);
    const isOff = item.slot.bypassed.value === true;
    row.classList.toggle('off', isOff);
    if (options.length > 1) controls.append(arrows(id, item.purpose?.toLowerCase() ?? 'this slot', (by) => swapPlaced(item, by)));
    const bypass = button(`${id} bypass`, 'Bypass', `Bypass ${plugin.name}`, () =>
      void edit('', async () => { await item.slot.setBypassed(!isOff); return ''; }), !isBusy);
    bypass.setAttribute('aria-pressed', String(isOff));
    controls.append(bypass, button(`${id} open`, 'Open', `Open ${plugin.name}`, () => void edit('', async () => { await item.slot.openEditor(); return ''; }), !isBusy));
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
  $('examples').hidden = !!shown;
  $('forget').hidden = !Object.keys(picks).length;
  const isChainPlaced = renderPlaced(list);
  $('target').hidden = isChainPlaced;
  if (shown && !isChainPlaced) renderAnswer(list, shown, !!target && !isBusy);
  const again = focused === undefined ? undefined : [...document.querySelectorAll<HTMLButtonElement>('[data-id]')].find((b) => b.dataset.id === focused);
  if (again && !again.disabled) again.focus();
}

function renderAnswer(list: HTMLElement, { title, items, missing, problem, offer }: Answer, canInsert: boolean): void {
  if (title) {
    const head = make('div', 'chain');
    const wanted = items.filter((i) => !skipped.has(i.purpose ?? ''));
    const all = button('insert chain', 'Insert chain', 'Insert chain', () => insertItems(wanted, title), canInsert && wanted.length > 0);
    all.className = 'primary';
    head.append(make('h2', '', title), all);
    list.append(head);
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
    const isOwnPick = key !== undefined && picks[key] === pluginKey(plugin);
    const { row, controls } = pluginRow(plugin, title ? options : [], purpose && `${i + 1}. ${purpose}`, isOwnPick);
    if (title && purpose) {
      const isSkipped = skipped.has(purpose);
      row.classList.toggle('off', isSkipped);
      if (!isSkipped && options.length > 1) {
        controls.append(arrows(purpose, purpose.toLowerCase(), (by) => {
          swapped.set(purpose, pluginKey(step(options, plugin, by)));
          render();
        }));
      }
      const skip = button(`${purpose} skip`, 'Skip', `Leave out: ${purpose.toLowerCase()}`, () => {
        if (!skipped.delete(purpose)) skipped.add(purpose);
        render();
      }, !isBusy);
      skip.setAttribute('aria-pressed', String(isSkipped));
      controls.append(skip);
    }
    controls.append(button(`insert ${purpose ?? plugin.id}`, 'Insert', `Insert ${plugin.name}`, () => insertItems([item]), canInsert));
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
    let named: Luna.Unsubscribe | undefined;
    const follow = (): void => {
      named?.();
      named = channel()?.name.onChange(render);
      render();
      void ask(); // which plugins fit depends on the channel's format
    };
    releases.push(session.focusedChannel.onChange(follow), () => named?.());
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
  } catch (error) {
    console.error(error); // only the remembered picks are missing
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
  skipped = new Set();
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
for (const example of EXAMPLES) {
  const el = make('button', 'example', example);
  el.onclick = () => submit(example);
  $('examples').append(el);
}
connect().catch((e: unknown) => say(problemText(e), 'error'));

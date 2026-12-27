// DOM wiring: connects to LUNA, follows the focused channel, asks and inserts. The answers come
// from src/engine and everything that touches LUNA is in luna.ts.
import { CATEGORIES, characterName, type Plugin } from './engine/types';
import { answer, hasApollo, insert, InsertProblem, readCatalog, Uad2Off, type Answer, type Channel } from './luna';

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
let isBusy = false;
/** Follows the Apollo; the checkbox overrides it until the hardware changes or the page closes. */
let includesUad2 = true;
/** Counts asks, so a slow answer can't replace a newer one. */
let asks = 0;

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
    shown = answer(question, plugins);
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

async function insertPicks(plugins: Plugin[], name: string): Promise<void> {
  const target = channel();
  if (isBusy || !session || !target || !plugins.length) return;
  const where = target.name.value ?? 'the channel';
  isBusy = true;
  render();
  say(plugins.length === 1 ? `Loading ${plugins[0]!.name}…` : `Loading ${plugins.length} plugins…`);
  try {
    await insert(session, target, plugins, name);
    say(`Inserted ${plugins.length === 1 ? plugins[0]!.name : `${plugins.length} plugins`} on ${where}. ${UNDO_KEYS} undoes it.`, 'done');
  } catch (error) {
    say(problemText(error), 'error');
    if (error instanceof Uad2Off) setUad2(false);
  } finally {
    isBusy = false;
    render();
  }
}

function render(): void {
  const target = channel();
  $('target').textContent = !session ? 'No session open' : target ? `On ${target.name.value ?? 'the focused channel'}` : 'Select a track to insert on';
  $('examples').hidden = !!shown;
  const list = $('results');
  list.replaceChildren();
  if (!shown) return;

  const canInsert = !!target && !isBusy;
  if (shown.title) {
    const head = make('div', 'chain');
    const all = make('button', 'primary', 'Insert chain');
    all.disabled = !canInsert;
    const { title, items } = shown;
    all.onclick = () => void insertPicks(items.map((i) => i.plugin), `Insert ${title.toLowerCase()}`);
    head.append(make('h2', '', title), all);
    list.append(head);
  }
  if (shown.problem) list.append(make('p', 'problem', shown.problem));
  shown.items.forEach(({ plugin, purpose }, i) => {
    const row = make('div', 'row');
    const text = make('div', 'text');
    text.append(make('div', 'name', `${plugin.isFavorite ? '★ ' : ''}${plugin.name}`));
    if (purpose) text.append(make('div', 'purpose', `${i + 1}. ${purpose}`));
    const facts = [plugin.vendor, plugin.categories.map((c) => CATEGORIES[c].name).join(', '), plugin.character.slice(0, 3).map(characterName).join(', ')];
    text.append(make('div', 'facts', facts.filter(Boolean).join(' · ')));
    row.append(text);
    const button = make('button', '', 'Insert');
    button.disabled = !canInsert;
    button.setAttribute('aria-label', `Insert ${plugin.name}`);
    button.onclick = () => void insertPicks([plugin], `Insert ${plugin.name}`);
    row.append(button);
    list.append(row);
  });
  if (shown.missing?.length) list.append(make('p', 'problem', `No plugin available here for: ${shown.missing.join(', ').toLowerCase()}.`));
}

async function bindSession(): Promise<void> {
  const next = luna.sessions.current();
  if (next === session) return;
  releases.forEach((u) => u());
  releases = [];
  session = next;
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
// However the field is emptied, go back to the examples.
$('question').addEventListener('input', () => {
  if (!$<HTMLInputElement>('question').value.trim()) submit('');
});
for (const example of EXAMPLES) {
  const button = make('button', 'example', example);
  button.onclick = () => submit(example);
  $('examples').append(button);
}
connect().catch((e: unknown) => say(problemText(e), 'error'));

// The office hours page: holds or joins a session, lets this person ask, and shows every question with the answer
// host.js streams back. The host's page also runs the room (let a question through, decline it, stop an answer, the
// cap, the topic) by asking host.js, like every page, and can save an answer to Handoff notes.
// Names, questions and answers are other people's words, so every piece of text goes on the page with textContent.

import { forget, markSaved, noteText, readLog, serveTool, type Kept } from './log';
import { mark } from './mark';
import { CAP_MAX, OPEN, QUESTION_MAX, TOPIC_MAX, isItem, type Item, type Room, type ToHost } from './protocol';

// The tool comes first, before anything waits, so a page loaded unseen for a call registers it in time.
serveTool();

const lobby = window.lobby;
const shared = lobby.shared;
const $ = <T extends Element = HTMLElement>(s: string) => document.querySelector(s) as T;

const ui = {
  logo: $('.logo'), topicTag: $('.topic-tag'), net: $('.net'), netText: $('.net-text'),
  copy: $<HTMLButtonElement>('.copy'), leave: $<HTMLButtonElement>('.leave'),
  start: $('.start'), host: $<HTMLButtonElement>('.host'), join: $<HTMLButtonElement>('.join'), problem: $('.problem'),
  settings: $<HTMLButtonElement>('.settings'),
  project: $<HTMLSelectElement>('.project'), allowProjects: $<HTMLButtonElement>('.allow-projects'), pickNote: $('.pick-note'),
  notify: $<HTMLButtonElement>('.notify'),
  room: $('.room'), question: $<HTMLTextAreaElement>('.question'), send: $<HTMLButtonElement>('.send'),
  askHint: $('.ask-hint'), following: $('.following'), followingText: $('.following-text'), unfollow: $<HTMLButtonElement>('.unfollow'),
  said: $('.said'), none: $('.none'), qs: $('.qs'),
  controls: $('.controls'), topic: $<HTMLInputElement>('.topic'), taking: $<HTMLInputElement>('.taking'),
  auto: $<HTMLInputElement>('.auto'), cap: $<HTMLInputElement>('.cap'), usage: $('.usage'),
  here: $('.here'), people: $('.people'),
  past: $('.past'), pastList: $('.past-list'), pastEmpty: $('.past-empty'), forget: $<HTMLButtonElement>('.forget'),
};
ui.logo.append(mark(20));

let now: SharedNow | undefined;
let room: Room | null = null;
const items = new Map<string, Item>();
const rows = new Map<string, HTMLLIElement>();
const notes = new Map<string, string>();   // a line under a question: why saving it failed, and so on
let following: string | null = null;
let hello = 0;

const runs = () => now?.role === 'host';
const send = (m: ToHost) => shared.send(m as never).then((r) => { if (!r.ok) say(r.reason); return r.ok; }, () => false);
const say = (text: string) => { (now ? ui.said : ui.problem).textContent = text; };
const el = <K extends keyof HTMLElementTagNameMap>(tag: K, cls?: string, text?: string) => {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text !== undefined) e.textContent = text;
  return e;
};
const button = (text: string, cls: string, onClick: () => void) => {
  const b = el('button', `c-btn ${cls}`, text);
  b.type = 'button';
  b.addEventListener('click', onClick);
  return b;
};
const clock = (t: number) => new Date(t).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });
const day = (t: number) => new Date(t).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
const short = (s: string, n = 90) => (s.length > n ? `${s.slice(0, n - 1)}…` : s);

// --- the session ------------------------------------------------------------------------------------------------

// Until host.js answers, say hello again every second: the first can go before host.js counts this person in.
function helloUntilAnswered() {
  clearInterval(hello);
  void send({ t: 'hello' });
  hello = window.setInterval(() => { if (room || !now) { clearInterval(hello); return; } void send({ t: 'hello' }); }, 1000);
}

function onSession(next: SharedNow | undefined) {
  const joined = next !== undefined && now === undefined;
  now = next;
  if (!now) { room = null; items.clear(); rows.clear(); ui.qs.replaceChildren(); following = null; }
  if (joined) { ui.problem.textContent = ''; ui.said.textContent = ''; helloUntilAnswered(); }
  draw();
}

shared.onChange(onSession);
shared.onMessage((data) => {
  if (typeof data !== 'object' || data === null || Array.isArray(data)) return;
  const m = data as Record<string, unknown>;
  if (m.t === 'room' && Array.isArray(m.people) && typeof m.cap === 'number') {
    room = data as unknown as Room;
    draw();
  } else if (m.t === 'item' && isItem(m.item)) {
    const x = m.item;
    items.set(x.id, x);
    drawItem(x);
    drawAsk();
    ui.none.hidden = items.size > 0;
  } else if (m.t === 'nope' && typeof m.reason === 'string') {
    ui.said.textContent = m.reason;
  }
});

// --- drawing ----------------------------------------------------------------------------------------------------

function draw() {
  const inside = now !== undefined;
  ui.start.hidden = inside;
  ui.room.hidden = !inside;
  ui.copy.hidden = !runs();
  ui.leave.hidden = !inside;
  ui.leave.textContent = runs() ? 'End office hours' : 'Leave';
  ui.net.hidden = !inside;
  if (now) {
    ui.net.classList.toggle('is-down', now.state === 'reconnecting');
    ui.netText.textContent = now.state === 'reconnecting' ? 'Reconnecting' : `${now.people.length} here`;
  }
  const about = room?.topic || room?.project || '';
  ui.topicTag.hidden = !about;
  ui.topicTag.textContent = about ? `about ${about}` : '';
  ui.controls.hidden = !runs();
  ui.here.hidden = !inside;
  ui.past.hidden = inside;
  if (!inside) { void drawPast(); void drawProjects(); return; }
  drawControls();
  drawPeople();
  drawAsk();
  for (const x of items.values()) drawItem(x);
  ui.none.hidden = items.size > 0;
}

function drawControls() {
  if (!runs() || !room) return;
  if (document.activeElement !== ui.topic && topicDraft === null) ui.topic.value = room.topic;
  ui.topic.placeholder = room.project || 'The project’s name';
  ui.taking.checked = room.taking;
  ui.auto.checked = room.auto;
  if (document.activeElement !== ui.cap) ui.cap.value = String(room.cap);
  const waiting = [...items.values()].some((x) => x.status === 'queued');
  ui.usage.textContent = `${room.used} of ${room.cap} answers in the last hour.`
    + (room.used >= room.cap && waiting ? ' The rest wait until the hour frees up.' : '');
  ui.usage.classList.toggle('is-full', room.used >= room.cap);
}

function drawPeople() {
  ui.people.replaceChildren(...(room?.people ?? []).map((x) => {
    const li = el('li', 'person', x.p === now?.you ? `${x.name} (you)` : x.name);
    if (x.p === 0) li.append(el('span', 'role', 'host'));
    return li;
  }));
}

function drawAsk() {
  const mineOpen = [...items.values()].filter((x) => x.p === now?.you && OPEN.includes(x.status)).length;
  const closed = !!room && !room.taking && !runs();
  ui.question.disabled = !room || closed;
  ui.send.disabled = !room || closed;
  ui.askHint.textContent = !room ? 'Waiting for the host…'
    : closed ? 'The host isn’t taking questions right now.'
    : mineOpen >= 3 ? 'You have 3 questions waiting.'
    : runs() ? 'Your own questions go straight to your agent.'
    : room.auto ? 'The host’s agent answers from their code.'
    : 'The host lets each question through, then their agent answers.';
  const f = following ? items.get(following) : undefined;
  ui.following.hidden = !f;
  ui.followingText.textContent = f ? `Following up on “${short(f.text, 80)}”` : '';
}

const STATUS: Record<Item['status'], string> = {
  waiting: 'Waiting for the host', queued: 'Up next', answering: 'Answering', answered: 'Answered',
  declined: 'Declined', withdrawn: 'Withdrawn', stopped: 'Stopped', failed: 'Not answered',
};

// One question's row, kept in place and redrawn whenever host.js sends it again, newest at the top.
function drawItem(x: Item) {
  let li = rows.get(x.id);
  if (!li) {
    li = el('li', 'q');
    li.dataset.id = x.id;
    rows.set(x.id, li);
    const after = [...rows.entries()].filter(([id]) => id !== x.id).map(([id, row]) => ({ row, at: items.get(id)?.at ?? 0 }))
      .filter((r) => r.at <= x.at).sort((a, b) => b.at - a.at)[0];
    ui.qs.insertBefore(li, after?.row ?? null);
  }
  const mine = x.p === now?.you;
  li.className = `q is-${x.status}${mine ? ' is-mine' : ''}`;

  const head = el('div', 'q-head');
  head.append(el('span', 'q-who', mine ? `${x.name} (you)` : x.name), el('span', 'q-when', clock(x.at)), el('span', 'grow'), el('span', 'q-status', STATUS[x.status]));
  const parts: HTMLElement[] = [head];
  const earlier = x.about ? items.get(x.about) : undefined;
  if (earlier) parts.push(el('p', 'q-about', `Following up on “${short(earlier.text, 80)}”`));
  parts.push(el('p', 'q-text', x.text));

  if (x.status === 'answering' || x.answer) {
    const a = el('div', 'answer');
    a.setAttribute('aria-live', x.status === 'answering' ? 'polite' : 'off');
    if (x.answer) a.append(el('div', 'answer-text', x.answer));
    if (x.status === 'answering') a.append(el('p', 'reading', x.reading && x.answer ? 'Still reading the code…' : x.answer ? 'Writing…' : 'Reading the code…'));
    parts.push(a);
  }
  if (x.reason) parts.push(el('p', 'q-reason', x.reason));
  const note = notes.get(x.id);
  if (note) parts.push(el('p', 'q-note', note));

  const acts = el('div', 'q-acts');
  if (x.status === 'answered' && room && (room.taking || runs())) acts.append(button('Follow up', 'ghost', () => follow(x.id)));
  if (mine && (x.status === 'waiting' || x.status === 'queued')) acts.append(button('Withdraw', 'ghost', () => void send({ t: 'withdraw', id: x.id })));
  if (runs()) {
    if (x.status === 'waiting') acts.append(button('Let through', 'primary', () => void send({ t: 'approve', id: x.id })));
    if (!mine && (x.status === 'waiting' || x.status === 'queued')) acts.append(button('Decline', 'ghost', () => void send({ t: 'decline', id: x.id })));
    if (x.status === 'answering') acts.append(button('Stop', 'ghost', () => void send({ t: 'stop', id: x.id })));
    if (x.status === 'answered') {
      if (x.saved) acts.append(el('span', 'saved', 'Saved to Handoff notes'));
      else acts.append(button('Save to Handoff notes', 'ghost', () => void save(x, () => send({ t: 'saved', id: x.id }))));
    }
  }
  if (acts.childElementCount) parts.push(acts);
  li.replaceChildren(...parts);
}

async function drawPast() {
  const log = await readLog();
  ui.pastEmpty.hidden = log.length > 0;
  ui.forget.hidden = log.length === 0;
  ui.pastList.replaceChildren(...log.slice(0, 50).map((x) => {
    const li = el('li', 'past-item');
    const d = el('details');
    const s = el('summary');
    s.append(el('span', 'past-q', x.text), el('small', 'past-meta', `${x.name} · ${day(x.at)}${x.topic ? ` · ${x.topic}` : ''}`));
    const a = el('div', 'answer');
    a.append(el('div', 'answer-text', x.answer));
    d.append(s, a);
    const note = notes.get(x.id);
    if (note) d.append(el('p', 'q-note', note));
    if (x.saved) d.append(el('p', 'saved', 'Saved to Handoff notes'));
    else d.append(button('Save to Handoff notes', 'ghost', () => void save(x, async () => { await markSaved(x.id); })));
    li.append(d);
    return li;
  }));
}

// The projects the host can open office hours on: every place on Lobby's list. The host's agent reads the one picked,
// read-only. With none picked, it reads the folder granted in settings instead.
let projectsDrawn = false;
async function drawProjects() {
  const list = await lobby.sessions.projects().catch(() => []);
  const places = list.flatMap((p) => p.places.map((pl) => ({
    folder: pl.folder,
    label: pl.worktree ? `${p.name} · ${pl.branch ?? pl.folder.split('/').pop()}` : p.name,
  })));
  const last = projectsDrawn ? ui.project.value : await lobby.state.get('project').catch(() => undefined);
  ui.project.replaceChildren(new Option('The folder picked in settings', ''), ...places.map((x) => new Option(x.label, x.folder)));
  if (typeof last === 'string' && places.some((x) => x.folder === last)) ui.project.value = last;
  else if (!projectsDrawn && places[0]) ui.project.value = places[0].folder;
  projectsDrawn = true;
  ui.allowProjects.hidden = places.length > 0;
  ui.pickNote.textContent = places.length > 0 ? '' : ' to pick one of them, or your agent reads the folder picked in settings.';
}
ui.allowProjects.addEventListener('click', async () => {
  if (await lobby.permissions.request(['agent-projects'])) void drawProjects();
});
ui.project.addEventListener('change', () => void lobby.state.set('project', ui.project.value).catch(() => undefined));
ui.notify.addEventListener('click', async () => {
  const on = await lobby.permissions.request(['notifications']);
  ui.notify.textContent = on ? 'Notifications are on' : 'Notify me when questions wait';
});

// --- actions ----------------------------------------------------------------------------------------------------

// An answer becomes a note in Handoff notes, on the project the host named, so the next agent session there reads it.
async function save(x: Item | Kept, done: () => Promise<unknown>) {
  const topic = 'topic' in x ? x.topic : room?.topic ?? '';
  try {
    await lobby.tools.call('handoff-notes', 'add_note', { project: topic || 'Office hours', text: noteText(x), kind: 'note', by: 'Office hours' });
    notes.delete(x.id);
    await done();
  } catch (e) {
    notes.set(x.id, `Couldn’t save it to Handoff notes: ${e instanceof Error ? e.message : 'add Handoff notes and turn on its tools for Office hours in settings'}.`);
  }
  if (now) { const i = items.get(x.id); if (i) drawItem(i); } else void drawPast();
}

function follow(id: string) {
  following = id;
  drawAsk();
  ui.question.focus();
}
ui.unfollow.addEventListener('click', () => { following = null; drawAsk(); ui.question.focus(); });

// Lobby's sandbox sends no form, so a form's submit never fires: the button and Ctrl or Cmd with Return each call this.
// One question goes at a time, so a double click or a held key asks it once.
let asking = false;
async function askQuestion() {
  const text = ui.question.value.trim().slice(0, QUESTION_MAX);
  if (!text || !room || asking) return;
  asking = true;
  ui.said.textContent = '';
  if (await send({ t: 'ask', text, about: following })) { ui.question.value = ''; following = null; drawAsk(); }
  asking = false;
}
ui.send.addEventListener('click', () => void askQuestion());
ui.question.addEventListener('keydown', (e) => {
  if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) { e.preventDefault(); void askQuestion(); }
});

ui.host.addEventListener('click', async () => {
  ui.problem.textContent = '';
  // The project goes with the open, from this click: host.js may then read it, and only it, with no click of its own.
  const project = ui.project.value;
  const r = await shared.open(project ? { project } : undefined);
  if (!r.ok) say(r.reason);
});
ui.join.addEventListener('click', async () => {
  ui.problem.textContent = '';
  const r = await shared.join();
  if (!r.ok && r.reason !== 'The person did not join.') say(r.reason);
});
ui.settings.addEventListener('click', () => void lobby.openSettings());
ui.copy.addEventListener('click', async () => {
  const r = await shared.copyInvitation();
  ui.copy.textContent = r.ok ? 'Copied' : 'Copy invitation';
  if (!r.ok) say(r.reason);
  window.setTimeout(() => { ui.copy.textContent = 'Copy invitation'; }, 1500);
});
ui.leave.addEventListener('click', () => void shared.leave());

// The host's controls. The topic is sent a moment after they stop typing, and when the box loses focus.
let topicDraft: string | null = null;
let typing = 0;
function sendTopic() {
  clearTimeout(typing);
  if (topicDraft === null) return;
  const topic = topicDraft.trim().slice(0, TOPIC_MAX);
  topicDraft = null;
  void send({ t: 'room', topic });
}
ui.topic.addEventListener('input', () => { topicDraft = ui.topic.value; clearTimeout(typing); typing = window.setTimeout(sendTopic, 400); });
ui.topic.addEventListener('blur', sendTopic);
ui.topic.addEventListener('keydown', (e) => { if (e.key === 'Enter') ui.topic.blur(); });
ui.taking.addEventListener('change', () => void send({ t: 'room', taking: ui.taking.checked }));
ui.auto.addEventListener('change', () => void send({ t: 'room', auto: ui.auto.checked }));
ui.cap.addEventListener('change', () => {
  const n = Math.round(Number(ui.cap.value));
  if (Number.isFinite(n) && n >= 1) void send({ t: 'room', cap: Math.min(CAP_MAX, n) });
  else if (room) ui.cap.value = String(room.cap);
});
ui.forget.addEventListener('click', async () => { await forget(); void drawPast(); });

void shared.current().then(onSession, () => onSession(undefined));

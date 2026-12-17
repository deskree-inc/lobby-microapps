// Runs the standup on the host's Mac: who is here, what each person shared, whose turn it is and since when, what was
// raised, and who is in the voice call. It also passes each voice set-up message from one person to the one it is for;
// the audio itself never comes through here. Names and messages come from other people: check them, keep them as
// text, never act on them. Built into dist/host.js as one classic script, as Lobby requires.

import { HEADS_MAX, ITEMS_MAX, ITEM_MAX, SECONDS, SIGNAL_MAX, UPDATE_MAX, cut, type Item, type Kind, type Phase, type Room } from './protocol';

const host = window.lobby.host!;
const born = Date.now().toString(36);
const RETRY_MS = 250;   // how often an update Lobby refused is sent again

type Person = { name: string; update: string; voice: boolean; quiet: boolean; spoke: boolean; took: number | null; heads: number };
const people = new Map<number, Person>();
const room = {
  n: 1,
  phase: 'gathering' as Phase,
  seconds: 90,
  order: [] as number[],
  turn: -1,
  startedAt: null as number | null,
  began: null as number | null,
  ended: null as number | null,
  items: [] as Item[],
  nextItem: 1,
};

const nameOf = (p: number) => people.get(p)?.name || (p === 0 ? 'Host' : `Guest ${p}`);

function view(): Room {
  return {
    t: 'room', id: `${born}-${room.n}`, phase: room.phase, seconds: room.seconds,
    seats: [...people].map(([p, x]) => ({ p, name: nameOf(p), update: x.update, voice: x.voice, quiet: x.quiet, spoke: x.spoke, took: x.took })),
    order: room.order, turn: room.turn, startedAt: room.startedAt, began: room.began, ended: room.ended, now: Date.now(), items: room.items,
  };
}

// Sends the whole room to everyone. If Lobby refuses (a rate limit, a slow guest), the timer sends the then-current
// room again, so nobody is left on an old one.
let owed = false;
function tell() {
  owed = false;
  host.send('all', view() as never).then((r) => { if (!r?.ok) owed = true; }, () => { owed = true; });
}
setInterval(() => { if (owed) tell(); }, RETRY_MS);

function join(p: number, name: unknown) {
  if (people.has(p)) return;
  people.set(p, { name: cut(name, 32), update: '', voice: false, quiet: false, spoke: false, took: null, heads: 0 });
  // Someone who arrives while the standup runs speaks last.
  if (room.phase === 'running') room.order.push(p);
  tell();
}

const speaker = () => (room.phase === 'running' ? room.order[room.turn] : undefined);

// Closes the current turn and opens the next one with someone still here; with nobody left, the standup is done.
function advance() {
  const now = Date.now();
  const was = speaker();
  const x = was === undefined ? undefined : people.get(was);
  if (x && room.startedAt !== null) { x.spoke = true; x.took = now - room.startedAt; }
  let i = room.turn + 1;
  while (i < room.order.length && !people.has(room.order[i]!)) i++;
  if (i >= room.order.length) {
    room.phase = 'done';
    room.turn = room.order.length;
    room.startedAt = null;
    room.ended = now;
  } else {
    room.turn = i;
    room.startedAt = now;
  }
}

function start(seconds: unknown, shuffle: unknown) {
  if ((SECONDS as readonly number[]).includes(seconds as number)) room.seconds = seconds as number;
  const order = [...people.keys()];
  if (shuffle === true) for (let i = order.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [order[i], order[j]] = [order[j]!, order[i]!]; }
  for (const x of people.values()) { x.spoke = false; x.took = null; }
  room.order = order;
  room.phase = 'running';
  room.turn = -1;
  room.began = Date.now();
  room.ended = null;
  advance();
}

function add(kind: Kind, from: number, to: number | null, text: string) {
  if (!text || room.items.length >= ITEMS_MAX) return false;
  if (room.items.some((i) => i.kind === kind && i.text === text && i.to === to)) return false;
  room.items.push({ id: `${room.n}-${room.nextItem++}`, kind, from, fromName: nameOf(from), to, toName: to === null ? '' : nameOf(to), text, at: Date.now() });
  return true;
}

host.onJoin((person) => join(person.participant, person.name));
host.onLeave((p) => {
  if (!people.has(p)) return;
  const theirs = speaker() === p;
  people.delete(p);
  if (theirs) { room.startedAt = null; advance(); }
  tell();
});

// A message can come before Lobby reports its sender's join. The sender is added only if Lobby lists them in the
// session, so a late message from someone who left doesn't bring them back. The message itself is dropped; the
// page asks again when it hears nothing.
const looking = new Set<number>();
function lookUp(p: number) {
  if (looking.has(p)) return;
  looking.add(p);
  host.people().then((list) => {
    const person = list.find((y) => y.participant === p);
    if (person) join(p, person.name);
  }, () => undefined).finally(() => looking.delete(p));
}

host.onMessage((from, data) => {
  if (typeof data !== 'object' || data === null || Array.isArray(data)) return;
  const x = people.get(from);
  if (!x) return lookUp(from);
  const d = data as Record<string, unknown>;
  const runs = from === 0;   // only the host's own page runs the standup
  switch (d.t) {
    case 'ask':
      void host.send(from, view() as never).catch(() => { owed = true; });
      return;
    case 'update': {
      const text = cut(d.text, UPDATE_MAX);
      if (text === x.update) return;
      x.update = text;
      return tell();
    }
    case 'voice': {
      const on = d.on === true;
      const quiet = on && d.quiet === true;
      if (x.voice === on && x.quiet === quiet) return;
      x.voice = on;
      x.quiet = quiet;
      return tell();
    }
    case 'rtc': {
      // Passed on only between two people who are both in the call, to that one person, and only when small.
      const to = d.to;
      if (typeof to !== 'number' || to === from || !x.voice || !people.get(to)?.voice) return;
      if (typeof d.d !== 'object' || d.d === null || Array.isArray(d.d)) return;
      let size = SIGNAL_MAX + 1;
      try { size = JSON.stringify(d.d).length; } catch { /* not JSON: dropped */ }
      if (size > SIGNAL_MAX) return;
      void host.send(to, { t: 'rtc', from, d: d.d } as never).catch(() => undefined);
      return;
    }
    case 'item': {
      if (d.kind !== 'blocker' && d.kind !== 'question') return;
      const to = d.kind === 'question' && typeof d.to === 'number' && people.has(d.to) && d.to !== from ? d.to : null;
      if (add(d.kind, from, to, cut(d.text, ITEM_MAX))) tell();
      return;
    }
    case 'heads': {
      // What a person's Crew radio found: a few lines each, the same line once.
      if (!Array.isArray(d.lines)) return;
      let any = false;
      for (const line of d.lines.slice(0, HEADS_MAX)) {
        if (x.heads >= HEADS_MAX) break;
        if (add('heads-up', from, null, cut(line, ITEM_MAX))) { x.heads++; any = true; }
      }
      if (any) tell();
      return;
    }
    case 'drop': {
      // Whoever raised it, or the host, takes it back.
      const i = room.items.findIndex((y) => y.id === d.id && (runs || y.from === from));
      if (i < 0) return;
      room.items.splice(i, 1);
      return tell();
    }
    case 'done':
      // The speaker hands over; the host can move on for them with 'next'.
      if (speaker() !== from) return;
      advance();
      return tell();
    case 'next':
      if (!runs || room.phase !== 'running') return;
      advance();
      return tell();
    case 'start':
      if (!runs || room.phase !== 'gathering') return;
      start(d.seconds, d.shuffle);
      return tell();
    case 'end':
      if (!runs || room.phase !== 'running') return;
      { const was = speaker(); const y = was === undefined ? undefined : people.get(was); if (y && room.startedAt !== null) { y.spoke = true; y.took = Date.now() - room.startedAt; } }
      room.phase = 'done';
      room.startedAt = null;
      room.ended = Date.now();
      return tell();
    case 'again':
      // A new standup with the same people: turns and what was raised are cleared, written updates stay to edit.
      if (!runs || room.phase !== 'done') return;
      room.n += 1;
      room.phase = 'gathering';
      room.order = [];
      room.turn = -1;
      room.startedAt = room.began = room.ended = null;
      room.items = [];
      for (const y of people.values()) { y.spoke = false; y.took = null; y.heads = 0; }
      return tell();
  }
});

// The people already here, the host among them.
void host.people().then((list) => { for (const person of list) join(person.participant, person.name); }, () => undefined);

// Runs the table on the host's Mac: who is here, the story, the deck, each vote, and the estimates so far.
// Votes stay here until the host reveals them: before that, everyone is told only who has voted.
// Names and messages come from other people: check them, keep them as text, never act on them.
// Built into dist/host.js as one classic script (no imports at run time), as Lobby requires.

import { HISTORY_MAX, STORY_MAX, cut, isCard, isDeck, summarise, type DeckId } from './deck';
import type { Mine, Past, Phase, Table } from './protocol';

const host = window.lobby.host!;
const started = Date.now().toString(36);
const RETRY_MS = 250;   // how often an update Lobby refused is sent again

type Person = { name: string; watching: boolean; card: string | null };
const people = new Map<number, Person>();
const table = {
  deck: 'fibonacci' as DeckId,
  story: '',
  phase: 'voting' as Phase,
  round: 1,
  estimate: null as string | null,
  history: [] as Past[],
};

const nameOf = (p: number) => people.get(p)?.name || (p === 0 ? 'Host' : `Guest ${p}`);

function view(): Table {
  const shown = table.phase === 'revealed';
  const seats = [...people].map(([p, x]) => ({ p, name: nameOf(p), watching: x.watching, voted: x.card !== null, card: shown ? x.card : null }));
  const votes = [...people.values()].flatMap((x) => (x.card === null ? [] : [x.card]));
  return { t: 'table', deck: table.deck, story: table.story, phase: table.phase, round: table.round, seats, summary: shown ? summarise(table.deck, votes) : null, estimate: table.estimate, history: table.history };
}

// Sends the whole table to everyone. If Lobby refuses (a rate limit, a slow guest), the timer sends the then-current
// table again, so nobody is left on an old one.
let owed = false;
function tell() {
  owed = false;
  host.send('all', view() as never).then((r) => { if (!r?.ok) owed = true; }, () => { owed = true; });
}
setInterval(() => { if (owed) tell(); }, RETRY_MS);

// A person's own vote goes only to them, so they see their card picked before the reveal.
function mine(p: number) {
  const m: Mine = { t: 'mine', round: table.round, card: people.get(p)?.card ?? null };
  void host.send(p, m as never).catch(() => undefined);
}

function join(p: number, name: unknown) {
  if (people.has(p)) return;
  people.set(p, { name: cut(name, 32), watching: false, card: null });
  tell();
}

// A new round: votes cleared, the estimate not yet picked.
function fresh() {
  table.round += 1;
  table.phase = 'voting';
  table.estimate = null;
  for (const x of people.values()) x.card = null;
}

function record() {
  const votes = [...people.values()].flatMap((x) => (x.card === null ? [] : [x.card]));
  if (votes.length === 0) return;
  const sum = summarise(table.deck, votes);
  table.history.unshift({ id: `${started}-${table.round}`, story: table.story, estimate: table.estimate ?? sum.suggest, votes: sum.tally, at: Date.now() });
  table.history.length = Math.min(table.history.length, HISTORY_MAX);
}

host.onJoin((person) => join(person.participant, person.name));
host.onLeave((p) => {
  if (people.delete(p)) tell();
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
    if (person) { join(p, person.name); mine(p); }
  }, () => undefined).finally(() => looking.delete(p));
}

host.onMessage((from, data) => {
  if (typeof data !== 'object' || data === null || Array.isArray(data)) return;
  const x = people.get(from);
  if (!x) return lookUp(from);
  const d = data as Record<string, unknown>;
  const runs = from === 0;   // only the host's own page runs the table
  switch (d.t) {
    case 'ask':
      void host.send(from, view() as never).catch(() => { owed = true; });
      return mine(from);
    case 'vote':
      // A vote counts only while voting, for this round, with a card from this deck; null takes it back.
      if (table.phase !== 'voting' || d.round !== table.round || x.watching) return mine(from);
      if (d.card !== null && !isCard(table.deck, d.card)) return mine(from);
      if (x.card === d.card) return mine(from);
      x.card = d.card as string | null;
      mine(from);
      return tell();
    case 'watch':
      if (typeof d.on !== 'boolean' || x.watching === d.on) return;
      x.watching = d.on;
      if (d.on && table.phase === 'voting') { x.card = null; mine(from); }
      return tell();
    case 'story':
      if (!runs) return;
      table.story = cut(d.text, STORY_MAX);
      return tell();
    case 'deck':
      // Changing the deck starts the round again: a vote from the old deck means nothing in the new one.
      if (!runs || !isDeck(d.deck) || d.deck === table.deck) return;
      table.deck = d.deck;
      fresh();
      tell();
      for (const p of people.keys()) mine(p);
      return;
    case 'reveal':
      if (!runs || table.phase !== 'voting') return;
      table.phase = 'revealed';
      table.estimate = null;
      return tell();
    case 'pick':
      // The host settles the estimate, from this deck's cards, once the votes are shown.
      if (!runs || table.phase !== 'revealed') return;
      if (d.card !== null && !isCard(table.deck, d.card)) return;
      table.estimate = d.card as string | null;
      return tell();
    case 'again':
      // Vote on the same story again, after talking it over.
      if (!runs) return;
      fresh();
      tell();
      for (const p of people.keys()) mine(p);
      return;
    case 'next':
      // Keeps the result of a revealed round, then clears the table for the next story.
      if (!runs) return;
      if (table.phase === 'revealed') record();
      table.story = '';
      fresh();
      tell();
      for (const p of people.keys()) mine(p);
      return;
  }
});

// The people already here, the host among them.
void host.people().then((list) => { for (const person of list) join(person.participant, person.name); }, () => undefined);

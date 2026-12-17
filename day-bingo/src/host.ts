// The race on the host's Mac. The host's own page gives the card of the day; every Lobby in the session says which of
// its squares it has; host.js keeps them, marks who reached bingo first, in the order it hears them, and tells everyone
// after each change. Built into dist/host.js as one classic script. Names are other people's words: host.js only
// stores and passes them on.

import { cleanCard, onCard, type Ask, type Player, type Tell, type Winner } from './race';
import { score, type Card } from './squares';

const host = window.lobby.host!;
let card: Card | null = null;
let winner: Winner | null = null;
const players = new Map<number, Player>();

const tell = (to: number | 'all', m: Tell) => host.send(to, m as never).catch(() => undefined);
const list = () => [...players.values()].sort((a, b) => a.participant - b.participant);

let queued = false;
function broadcast() {
  if (queued) return;
  queued = true;
  setTimeout(() => { queued = false; void tell('all', { t: 'race', card, players: list(), winner }); }, 50);
}

function seat(participant: number, name: string) {
  const p = players.get(participant);
  if (p) p.name = name;
  else players.set(participant, { participant, name, done: [], bingoAt: null });
}

host.onMessage((from, data) => {
  const m = data as Ask;
  if (!m || typeof m !== 'object' || typeof from !== 'number') return;
  if (m.t === 'card' && from === 0) {
    const c = cleanCard(m.card);
    if (!c || (card && card.day === c.day && card.cells.join() === c.cells.join())) return;
    // A new card starts the race again: nobody keeps squares of another card.
    card = c;
    winner = null;
    for (const p of players.values()) { p.done = []; p.bingoAt = null; }
    void tell('all', { t: 'ticks?' });
  } else if (m.t === 'ticks') {
    if (!card || m.day !== card.day) return;
    if (!players.has(from)) seat(from, `Guest ${from}`);
    const p = players.get(from)!;
    // Squares are never taken back during a day: what was heard stays.
    p.done = [...new Set([...p.done, ...onCard(card, m.done)])];
    if (p.bingoAt === null && score(card, new Set(p.done)).bingos.length > 0) {
      p.bingoAt = Date.now();
      if (!winner) winner = { participant: p.participant, name: p.name, at: p.bingoAt };
    }
  } else return;
  broadcast();
});

host.onJoin(({ participant, name }) => {
  seat(participant, name);
  void tell(participant, { t: 'ticks?' });
  broadcast();
});

host.onLeave((participant) => { if (players.delete(participant)) broadcast(); });

void host.people().then((people) => {
  for (const p of people) seat(p.participant, p.name);
  broadcast();
  // The host's own page gives the card and its squares.
  void tell(0, { t: 'ticks?' });
}).catch(() => undefined);

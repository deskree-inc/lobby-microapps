// The radio on the host's Mac: one roster of every agent's intent, from every Lobby in the session. Each Lobby
// announces its own agents' intents, host.js keeps them until they run out or their Lobby leaves, and tells everyone
// the whole roster after each change. Collisions are worked out by each page from the roster, with the same rules.
// Built into dist/host.js as one classic script. Names, agents and summaries are other people's words: host.js only
// stores and passes them on.

import { LIMITS, cleanIntent, ownerKey, type Ask, type Tell, type WireCrew, type WireIntent } from './radio';

const host = window.lobby.host!;
interface Held extends Omit<WireIntent, 'age' | 'left'> { participant: number; at: number; until: number }
const roster = new Map<string, Held>();
const names = new Map<number, string>();
const BYTES = 55_000;   // under the session's 60,000-byte message cap

const tell = (to: number | 'all', m: Tell) => host.send(to, m as never).catch(() => undefined);

function wire(now = Date.now()): WireCrew[] {
  const list = [...roster.values()].filter((h) => h.until > now).sort((a, b) => b.at - a.at).slice(0, LIMITS.roster)
    .map((h): WireCrew => ({ participant: h.participant, name: names.get(h.participant) ?? `Guest ${h.participant}`, agent: h.agent, project: h.project, paths: h.paths, summary: h.summary, age: now - h.at, left: h.until - now }));
  // The oldest go first when the roster would not fit in one message.
  while (list.length && JSON.stringify(list).length > BYTES) list.pop();
  return list;
}

// Changes that arrive together go out as one roster, so a busy crew (or a guest that floods) costs one send a beat.
let queued = false;
function broadcast() {
  if (queued) return;
  queued = true;
  setTimeout(() => { queued = false; void tell('all', { t: 'roster', intents: wire() }); }, 50);
}

function put(from: number, w: WireIntent, now = Date.now()) {
  roster.set(ownerKey(from, w.agent), { participant: from, agent: w.agent, project: w.project, paths: w.paths, summary: w.summary, at: now - w.age, until: now + w.left });
  // One Lobby announces for at most a few agents: its oldest give way.
  const theirs = [...roster.entries()].filter(([, h]) => h.participant === from).sort((a, b) => b[1].at - a[1].at);
  for (const [key] of theirs.slice(LIMITS.perPerson)) roster.delete(key);
}

function dropAll(participant: number) {
  let changed = false;
  for (const [key, h] of roster) if (h.participant === participant) { roster.delete(key); changed = true; }
  return changed;
}

host.onMessage((from, data) => {
  const m = data as Ask;
  if (typeof m !== 'object' || m === null || typeof from !== 'number') return;
  if (m.t === 'hello' && Array.isArray(m.intents)) {
    dropAll(from);
    for (const w of m.intents.slice(0, LIMITS.perPerson)) { const c = cleanIntent(w); if (c && c.left > 0) put(from, c); }
  } else if (m.t === 'declare') {
    const c = cleanIntent(m.intent);
    if (!c) return;
    if (c.left > 0) put(from, c); else roster.delete(ownerKey(from, c.agent));
  } else if (m.t === 'clear' && typeof m.agent === 'string') {
    if (!roster.delete(ownerKey(from, m.agent.trim()))) return;
  } else return;
  broadcast();
});

host.onJoin(({ participant, name }) => {
  names.set(participant, name);
  void tell(participant, { t: 'roster', intents: wire() });
  void tell(participant, { t: 'hello?' });
});

host.onLeave((participant) => { if (dropAll(participant)) broadcast(); });

// Intents run out on their own: drop them and tell everyone.
setInterval(() => {
  const now = Date.now();
  let changed = false;
  for (const [key, h] of roster) if (h.until <= now) { roster.delete(key); changed = true; }
  if (changed) broadcast();
}, 15_000);

void host.people().then((people) => {
  for (const p of people) names.set(p.participant, p.name);
  // The host's own Lobby announces what its agents already work on.
  void tell(0, { t: 'hello?' });
}).catch(() => undefined);

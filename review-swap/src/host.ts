// Runs the room on the host's computer: who is here, what each put up, and the swaps. Names and titles come from other
// people: they are checked, kept as text and never acted on. Built into dist/host.js as one classic script.
import { pairKey, pairs, type Seat } from "./match";
import { isRepo, keyOf, MOST_PRS, readPr, type Person, type Pr, type Room, type Side, type Swap } from "./protocol";

const host = window.lobby.host!;
const RETRY = 250, WAIT = 10 * 60_000, KEEP = 40;

type Seated = Person & { can: Set<string> };
const people = new Map<number, Seated>(), swaps: Swap[] = [], refused = new Set<string>();
let last = 0, count = 0, owed = false;

const open = (s: Swap) => s.state === "asked" || s.state === "on";
const mine = (p: number) => swaps.find((s) => open(s) && s.sides.some((x) => x.p === p));
/** A change that is being reviewed in a swap, or was, is not offered again. */
const used = (p: number, pr: Pr) => swaps.some((s) => (s.state === "on" || s.state === "done") && s.sides.some((x) => x.p === p && keyOf(x.pr) === keyOf(pr)));

function view(): Room {
  // Everyone gets the whole room, so a big one carries fewer changes each, to stay under Lobby's limit for a message.
  const each = people.size > 60 ? 1 : people.size > 25 ? 2 : MOST_PRS;
  return { t: "room", people: [...people.values()].map(({ p, name, free, prs }) => ({ p, name, free, prs: prs.slice(0, each) })), swaps: swaps.filter((s) => open(s) || Date.now() - s.at < 3_600_000).slice(-KEEP), count };
}
function tell() {
  owed = false;
  host.send("all", view() as never).then((r) => { if (!r?.ok) owed = true; }, () => { owed = true; });
}
function begin(sides: [Side, Side], yes: number[] = []) {
  swaps.push({ id: ++last, sides, state: "asked", yes, done: [], at: Date.now() });
  if (swaps.length > 400) swaps.splice(0, swaps.length - 400);
}
function end(s: Swap, why: string) {
  s.state = "off";
  s.why = why;
  s.at = Date.now();
}
/** Asks every two people that fit, then tells everyone. */
function settle() {
  const seats: Seat[] = [...people.values()].filter((x) => x.free && !mine(x.p)).map((x) => ({ p: x.p, can: x.can, prs: x.prs.filter((pr) => !used(x.p, pr)) })).filter((x) => x.prs.length > 0);
  for (const pair of pairs(seats, refused)) begin(pair);
  tell();
}
setInterval(() => {
  const late = swaps.filter((s) => s.state === "asked" && Date.now() - s.at > WAIT);
  for (const s of late) { refused.add(pairKey(...s.sides)); end(s, "nobody answered"); }
  if (late.length) settle(); else if (owed) tell();
}, RETRY);

function join(p: number, name: unknown) {
  if (people.has(p)) return;
  people.set(p, { p, name: typeof name === "string" ? name.replace(/\s+/g, " ").slice(0, 32) : `Guest ${p}`, free: false, prs: [], can: new Set() });
  tell();
}
host.onJoin((x) => join(x.participant, x.name));
host.onLeave((p) => {
  const who = people.get(p), s = mine(p);
  if (!who) return;
  people.delete(p);
  if (s) end(s, `${who.name} left`);
  settle();
});
// A message can come before Lobby reports its sender's join: they are added only if Lobby lists them in the session.
const looking = new Set<number>();
function lookUp(p: number) {
  if (looking.has(p)) return;
  looking.add(p);
  host.people().then((list) => { const x = list.find((y) => y.participant === p); if (x) join(p, x.name); }, () => undefined).finally(() => looking.delete(p));
}

host.onMessage((from, data) => {
  if (typeof data !== "object" || data === null || Array.isArray(data)) return;
  const me = people.get(from), d = data as Record<string, unknown>;
  if (!me) return lookUp(from);
  // Only the two people in a swap can answer it.
  const s = Number.isInteger(d.id) ? swaps.find((x) => x.id === d.id && x.sides.some((y) => y.p === from)) : undefined;
  const has = (list: number[]) => list.includes(from);
  switch (d.t) {
    case "ask": void host.send(from, view() as never).catch(() => { owed = true; }); return;
    case "offer": {
      if (!Array.isArray(d.prs)) return;
      const seen = new Set<string>(), prs = d.prs.flatMap((x) => { const pr = readPr(x); return pr && !seen.has(keyOf(pr)) ? (seen.add(keyOf(pr)), [pr]) : []; }).slice(0, MOST_PRS);
      if (JSON.stringify(prs) === JSON.stringify(me.prs)) return;
      me.prs = prs;
      // A change taken back while the two were still being asked ends the question.
      const now = mine(from);
      if (now?.state === "asked" && now.sides.some((x) => x.p === from && !seen.has(keyOf(x.pr)))) end(now, `${me.name} took it back`);
      return settle();
    }
    case "can": {
      if (!Array.isArray(d.repos)) return;
      const can = new Set(d.repos.filter(isRepo).slice(0, 500).map((r) => r.toLowerCase()));
      if (can.size === me.can.size && [...can].every((r) => me.can.has(r))) return;
      me.can = can;
      return settle();
    }
    case "free": {
      const asked = d.drop === true && d.on === false ? mine(from) : undefined, drop = asked?.state === "asked" && !has(asked.yes);
      if (typeof d.on !== "boolean" || (d.on === me.free && !drop)) return;
      me.free = d.on;
      if (drop) end(asked!, `${me.name} can't right now`);
      return settle();
    }
    case "want": {
      const other = people.get(d.p as number), a = me.prs.find((x) => keyOf(x) === d.mine), b = other?.prs.find((x) => keyOf(x) === d.theirs);
      if (!other || other === me || !a || !b || mine(from) || mine(other.p) || used(from, a) || used(other.p, b)) return tell();
      // Asked for by a person, so neither the size nor being free stands in the way. The one who asks has said yes.
      begin([{ p: from, pr: a }, { p: other.p, pr: b }], [from]);
      return tell();
    }
    case "yes":
      if (s?.state !== "asked" || has(s.yes)) return;
      s.yes.push(from);
      if (s.yes.length === 2) { s.state = "on"; s.at = Date.now(); }
      return tell();
    case "no":
      if (!s || !open(s) || s.done.length) return;
      refused.add(pairKey(...s.sides));
      end(s, s.state === "on" ? `${me.name} called it off` : `${me.name} said no`);
      return settle();
    case "done":
      if (s?.state !== "on" || has(s.done)) return;
      s.done.push(from);
      if (s.done.length === 2) { s.state = "done"; s.at = Date.now(); count++; return settle(); }
      return tell();
  }
});
void host.people().then((list) => { for (const x of list) join(x.participant, x.name); }, () => undefined);

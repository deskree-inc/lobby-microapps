// Rocket's host.js: the one place a game together is decided, on the host's Mac. It keeps who plays, who's ready,
// which pad the game is on, who has landed on it and in what order, the clock, and the points; and passes each
// rocket's position on to everyone. It knows nothing of the ground: every page builds the same hills from the seed and
// the world's size it sends, and works out the deck and each pad from them, so all it sends is numbers.
// Names and messages are other people's words: checked, kept as text, passed on, never acted on.
const host = window.lobby.host;

// (everyone flies the capsule: one rocket, so a game is about the flying)
const KIND = "apollo";
const FLYING = 6;            // the most who fly; anyone past that watches
const PADS = 10;             // pads in a game
const WAIT_MS = 30_000;      // after the first lands on a pad, how long the rest have to lift off
const LAST_MS = 60_000;      // after that, the most a run in the air gets (its fuel ends it sooner)
const COUNT_MS = 3_000;      // the countdown before the clamps let go
const BETWEEN_MS = 2_000;    // all down: this long before the next pad
const SEND_MS = 50;          // how often it looks for a run that's ended

// participant -> { name, kind, ready, flying, spot, points, landed (order on this pad, 0 not yet), at }
const players = new Map();
const game = {
  seed: Math.floor(Math.random() * 0x7fffffff),
  w: 0, h: 0,                // the world, px, from the host's own window when it opened
  phase: "waiting",          // waiting, count, play, between, over
  spots: 1,                  // how many spots the launch deck was built with (fixed once a game starts)
  round: 0,                  // the pad the game is on, 1 to PADS
  ends: 0,                   // when the countdown, the wait or the pause ends: Date.now() ms, 0 none
  order: 0,                  // how many have landed on this pad
  closed: false,             // the takeoff window has shut: who's in the air finishes, no one lifts off again
  night: true,               // every pad in the dark, for everyone: as the host's own page has it
  over: 0,                   // when the game ended: Date.now() ms
};
let timer = 0;

const nameOf = (p) => players.get(p)?.name || (p === 0 ? "Host" : `Player ${p}`);
const flyers = () => [...players.values()].filter((x) => x.flying);

// Everyone, as each page needs it: reliable, on every change. Refused (Lobby's limit on how much host.js sends, or a
// guest far behind), it's said again at the next look, 50 ms on, as it is then: no page left on a phase that's gone
let owed = false;
function tell() {
  owed = false;
  const list = [...players].map(([p, x]) => ({ p, name: x.name, kind: x.kind, ready: x.ready, flying: x.flying, spot: x.spot, points: x.points, landed: x.landed }));
  host.send("all", { t: "game", seed: game.seed, w: game.w, h: game.h, phase: game.phase, spots: game.spots, round: game.round, pads: PADS, closed: game.closed, night: game.night, left: game.ends ? Math.max(0, game.ends - Date.now()) : -1, players: list })
    .then((r) => { if (!r?.ok) owed = true; }, () => { owed = true; });
}

// The spots on the deck, in the order people came, for those who fly; the deck as wide as they need while waiting.
function seat() {
  let spot = 0;
  for (const x of players.values()) {
    x.flying = game.phase === "waiting" ? spot < FLYING : x.flying;
    if (game.phase === "waiting") x.spot = x.flying ? spot++ : -1;
  }
  if (game.phase === "waiting") game.spots = Math.max(1, spot);
}

function join(p, name) {
  if (players.has(p)) return;
  // (a latecomer watches till the next game)
  players.set(p, { name: typeof name === "string" ? name.slice(0, 32) : "", kind: KIND, ready: false, flying: false, spot: -1, points: 0, landed: 0, at: null });
  seat();
  tell();
}

function at(phase, ms) {
  game.phase = phase;
  game.ends = ms > 0 ? Date.now() + ms : 0;
  clearTimeout(timer);
  if (ms > 0) timer = setTimeout(next, ms);
  tell();
}

// The clock ran out: what comes after where the game is.
function next() {
  if (game.phase === "count") return pad(1);
  // (the takeoff window shut: those in the air finish their run, up to LAST_MS)
  if (game.phase === "play" && !game.closed) { game.closed = true; game.ends = Date.now() + LAST_MS; timer = setTimeout(next, LAST_MS); tell(); return check(); }
  if (game.phase === "play") return roundOver();
  if (game.phase === "between") { if (game.round < PADS) return pad(game.round + 1); game.over = Date.now(); return at("over", 0); }
}

function pad(n) {
  game.round = n;
  game.order = 0;
  game.closed = false;
  for (const x of players.values()) x.landed = 0;
  at("play", 0);   // (no clock till the first lands)
}

function roundOver() {
  at("between", BETWEEN_MS);
}

// (a flyer's done with this pad: landed on it; or, once the window's shut, crashed or standing anywhere)
// (or not heard from for 5 s: its page closed, it won't come down)
const silent = (x) => x.heard !== undefined && Date.now() - x.heard > 5000;
const done = (x) => x.landed > 0 || (game.closed && (!x.at || x.at.d === 1 || x.at.on === 1 || silent(x)));

// All who fly are done with the pad: it's over.
function check() {
  if (game.phase === "waiting") {
    // (one not heard from for 5 s, its page closed without leaving, holds no one up)
    const f = flyers().filter((x) => !silent(x));
    if (f.length > 0 && f.every((x) => x.ready)) start();
    return;
  }
  // (the game over and the host's page closed: only it can say "again", so after 10 s it's said for it)
  if (game.phase === "over" && Date.now() - game.over > 10_000 && players.has(0) && silent(players.get(0))) again();
  if (game.phase === "play" && flyers().length > 0 && flyers().every(done)) roundOver();
}

// (another game: new ground, so no crater, wreck or map of the last one's left in it, and one who joins now builds the
// same ground as everyone)
function again() {
  game.round = 0;
  game.seed = Math.floor(Math.random() * 0x7fffffff);
  for (const y of players.values()) { y.ready = false; y.points = 0; y.landed = 0; }
  at("waiting", 0);
  seat();
  tell();
}

function start() {
  if (game.phase !== "waiting") return;
  for (const x of players.values()) { x.points = 0; x.landed = 0; }
  at("count", COUNT_MS);
}

host.onJoin((person) => join(person.participant, person.name));
host.onLeave((p) => {
  players.delete(p);
  if (game.phase === "waiting") seat();
  if (flyers().length === 0 && game.phase !== "waiting") { game.round = 0; at("waiting", 0); seat(); }
  tell();
  check();
});

host.onMessage((from, data) => {
  if (typeof data !== "object" || data === null || Array.isArray(data)) return;
  // (one heard from before Lobby said they'd joined: in, with their name once Lobby has it)
  if (!players.has(from)) {
    join(from, "");
    void host.people().then((people) => { for (const person of people) { const y = players.get(person.participant); if (y && !y.name) y.name = String(person.name).slice(0, 32); } tell(); });
  }
  const x = players.get(from);
  if (!x) return;
  x.heard = Date.now();
  switch (data.t) {
    case "here":
      return;
    case "hello":
      // (the host's own page sets the world's size once, from its window)
      if (from === 0 && game.w === 0 && Number.isFinite(data.w) && Number.isFinite(data.h)) {
        game.w = Math.round(Math.min(Math.max(data.w, 4000), 16000));
        game.h = Math.round(Math.min(Math.max(data.h, 400), 3000));
      }
      tell();
      return;
    case "ready":
      if (game.phase === "waiting" && x.flying) { x.ready = data.on === true; tell(); check(); }
      return;
    case "start":
      if (from === 0 && flyers().filter((y) => y.ready).length >= 2) start();
      return;
    case "again":
      if (from === 0 && game.phase === "over") again();
      return;
    case "landed":
      // (on this pad, once each, while it's in play: points by the order they came down in)
      if (game.phase === "play" && x.flying && x.landed === 0 && data.round === game.round) {
        game.order += 1;
        x.landed = game.order;
        x.points += Math.max(1, flyers().length - game.order + 1);
        if (game.order === 1) { game.ends = Date.now() + WAIT_MS; clearTimeout(timer); timer = setTimeout(next, WAIT_MS); }
        tell();
        check();
      }
      return;
    case "night":
      // (the host's day or night is everyone's)
      if (from === 0) { game.night = data.on === true; tell(); }
      return;
    case "ping":
      // (straight back to who asked: how long a message takes, there and back)
      // (once a second at most: a page asks every two; more is someone else's, and would spend what host.js may send)
      if (Number.isFinite(data.n) && Date.now() - (x.ponged ?? 0) >= 900) { x.ponged = Date.now(); void host.send(from, { t: "pong", n: data.n }, { fast: true }); }
      return;
    case "at":
      // (where it is now, as its page has it: passed on as it is, numbers only)
      if (x.flying && [data.x, data.y, data.a].every(Number.isFinite)) {
        const n = (v) => (Number.isFinite(v) ? v : 0);
        x.at = { x: data.x, y: data.y, a: data.a, vx: n(data.vx), vy: n(data.vy), w: n(data.w), lv: n(data.lv), l: Number.isFinite(data.l) ? data.l : 1, on: data.on === 1 ? 1 : 0, d: data.d === 1 ? 1 : 0, hx: n(data.hx), hy: n(data.hy) };
        // (straight on to everyone, as it comes: not held for a round of all of them, which kept it up to 50 ms. No more
        // than one every 40 ms from each: a page sends one every 50, and one sending more would spend what host.js may
        // send, 200 a second for all it says, and leave nothing for the game's own news)
        if (Date.now() - (x.relayed ?? 0) >= 40) { x.relayed = Date.now(); void host.send("all", { t: "pos", list: [{ p: from, kind: x.kind, ...x.at }] }, { fast: true }); }
      }
      return;
  }
});

// (a run that ended after the window shut, and news that couldn't be sent: looked for every so often)
setInterval(() => { if (owed) tell(); check(); }, SEND_MS);

// The host is in from the start, under the name it has in Lobby.
void host.people().then((people) => { for (const person of people) join(person.participant, person.name); });

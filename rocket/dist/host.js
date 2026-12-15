// Runs a shared game on the host's machine: players, readiness, the current pad, landing order, the clock and points.
// It also relays each rocket's position. It never sees the terrain: every page builds the same ground from the seed
// and world size it sends.
// Names and messages come from other people: validate them, keep them as text, never act on them.
const host = window.lobby.host;

const KIND = "apollo";
const FLYING = 6;            // the most players who fly; the rest watch
const PADS = 10;             // pads per game
const WAIT_MS = 30_000;      // after the first landing, how long the rest have to lift off
const LAST_MS = 60_000;      // after that, the longest a rocket still in the air gets
const COUNT_MS = 3_000;      // countdown before launch
const BETWEEN_MS = 2_000;    // pause between pads
const SEND_MS = 50;          // how often to retry owed updates and check for a finished pad
const K = 90 / 44;           // px per metre, as in src/game/flight.ts
const CLAIM_MS = 2_000;      // how long a landing claim waits for a position that confirms it
const FRESH_MS = 1_000;      // a position older than this can't confirm a landing

// participant -> { name, kind, ready, flying, spot, points, landed (landing order on this pad, 0 if not yet), at,
//   atMs (when at arrived), flew (seen in the air on this pad), claim (pad of a pending landing claim), claimMs }
const players = new Map();
const game = {
  seed: Math.floor(Math.random() * 0x7fffffff),
  w: 0, h: 0,                // world size in px, set once by the host's page
  phase: "waiting",          // waiting, count, play, between, over
  spots: 1,                  // launch spots on the deck, fixed once a game starts
  round: 0,                  // current pad, 1 to PADS
  ends: 0,                   // when the current timer ends, Date.now() ms; 0 for none
  order: 0,                  // how many have landed on this pad
  closed: false,             // takeoff window shut: rockets in the air finish, no one lifts off again
  night: true,               // set by the host's page, applies to everyone
  over: 0,                   // when the game ended, Date.now() ms
};
let timer = 0;

const nameOf = (p) => players.get(p)?.name || (p === 0 ? "Host" : `Player ${p}`);
const flyers = () => [...players.values()].filter((x) => x.flying);

// Sends the full game state to everyone. If Lobby refuses the send (rate limit or a slow guest),
// the next tick resends the then-current state.
let owed = false;
function tell() {
  owed = false;
  const list = [...players].map(([p, x]) => ({ p, name: nameOf(p), kind: x.kind, ready: x.ready, flying: x.flying, spot: x.spot, points: x.points, landed: x.landed }));
  host.send("all", { t: "game", seed: game.seed, w: game.w, h: game.h, phase: game.phase, spots: game.spots, round: game.round, pads: PADS, closed: game.closed, night: game.night, left: game.ends ? Math.max(0, game.ends - Date.now()) : -1, players: list })
    .then((r) => { if (!r?.ok) owed = true; }, () => { owed = true; });
}

// While waiting, the first FLYING players get spots in join order and the deck is sized to fit them.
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
  // Latecomers watch until the next game.
  players.set(p, { name: typeof name === "string" ? name.slice(0, 32) : "", kind: KIND, ready: false, flying: false, spot: -1, points: 0, landed: 0, ...fresh() });
  seat();
  tell();
}

// Per-pad state: a new pad or game starts with no position and no claim.
const fresh = () => ({ at: null, atMs: 0, flew: false, claim: 0, claimMs: 0 });

function at(phase, ms) {
  game.phase = phase;
  game.ends = ms > 0 ? Date.now() + ms : 0;
  clearTimeout(timer);
  if (ms > 0) timer = setTimeout(next, ms);
  tell();
}

// Called when the phase timer runs out.
function next() {
  if (game.phase === "count") return pad(1);
  // Takeoff window shut: rockets in the air get up to LAST_MS to finish.
  if (game.phase === "play" && !game.closed) { game.closed = true; game.ends = Date.now() + LAST_MS; timer = setTimeout(next, LAST_MS); tell(); return check(); }
  if (game.phase === "play") return roundOver();
  if (game.phase === "between") { if (game.round < PADS) return pad(game.round + 1); game.over = Date.now(); return at("over", 0); }
}

function pad(n) {
  game.round = n;
  game.order = 0;
  game.closed = false;
  for (const x of players.values()) Object.assign(x, { landed: 0 }, fresh());
  at("play", 0);   // the clock starts at the first landing
}

function roundOver() {
  at("between", BETWEEN_MS);
}

// A player is silent after 5 s with no message, usually because their page closed.
// A flyer is done with the pad once landed, or after the window shuts if crashed, standing still or silent.
const silent = (x) => x.heard !== undefined && Date.now() - x.heard > 5000;
const done = (x) => x.landed > 0 || (game.closed && (!x.at || x.at.d === 1 || x.at.on === 1 || silent(x)));

function check() {
  if (game.phase === "waiting") {
    // Silent players don't hold up the start.
    const f = flyers().filter((x) => !silent(x));
    if (f.length > 0 && f.every((x) => x.ready)) start();
    return;
  }
  // Only the host can restart, so if the host's page has gone silent, restart 10 s after the game ends.
  if (game.phase === "over" && Date.now() - game.over > 10_000 && players.has(0) && silent(players.get(0))) again();
  if (game.phase === "play" && flyers().length > 0 && flyers().every(done)) roundOver();
}

// A new seed gives fresh ground, so nothing from the last game is left and late joiners build the same terrain.
function again() {
  game.round = 0;
  game.seed = Math.floor(Math.random() * 0x7fffffff);
  for (const y of players.values()) Object.assign(y, { ready: false, points: 0, landed: 0 }, fresh());
  at("waiting", 0);
  seat();
  tell();
}

// A landing counts only if, since the pad began, the rocket was seen in the air and its latest position shows it
// standing intact, upright and still. host.js never sees the terrain, so it can't check which pad that is: a page
// that lies about its position can still cheat.
const upright = (a) => Math.abs(((a % (2 * Math.PI)) + 3 * Math.PI) % (2 * Math.PI) - Math.PI) <= 0.25;
function settle(x) {
  if (x.claim === 0) return;
  if (game.phase !== "play" || x.claim !== game.round || !x.flying || x.landed > 0 || Date.now() - x.claimMs > CLAIM_MS) { x.claim = 0; return; }
  const s = x.at;
  if (!x.flew || !s || Date.now() - x.atMs > FRESH_MS || s.on !== 1 || s.d === 1 || Math.abs(s.vx) > 1 || Math.abs(s.vy) > 1 || !upright(s.a)) return;
  x.claim = 0;
  game.order += 1;
  x.landed = game.order;
  x.points += Math.max(1, flyers().length - game.order + 1);
  if (game.order === 1) { game.ends = Date.now() + WAIT_MS; clearTimeout(timer); timer = setTimeout(next, WAIT_MS); }
  tell();
  check();
}

// Positions are relayed to every page, so each number is kept to a range the game can draw.
const clamp = (v, lo, hi, or = 0) => (Number.isFinite(v) ? Math.min(Math.max(v, lo), hi) : or);
function position(data) {
  const span = Math.max(game.w || 16000, game.h || 3000) / K;   // world size in metres, generously
  const m = (v) => clamp(v, -span, 2 * span);
  return { x: m(data.x), y: m(data.y), a: clamp(data.a, -100, 100), vx: clamp(data.vx, -500, 500), vy: clamp(data.vy, -500, 500), w: clamp(data.w, -50, 50), lv: clamp(data.lv, 0, 1), l: clamp(data.l, 0, 1, 1), on: data.on === 1 ? 1 : 0, d: data.d === 1 ? 1 : 0, hx: m(data.hx), hy: m(data.hy) };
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

// A message can arrive before Lobby reports the join. Its sender is added only if Lobby lists them as in the session,
// so a late message from someone who has left doesn't bring them back. The message itself is dropped; the next one counts.
const looking = new Set();
function lookUp(p) {
  if (looking.has(p)) return;
  looking.add(p);
  host.people().then((people) => {
    const person = people.find((y) => y.participant === p);
    if (person) join(p, person.name);
  }, () => undefined).finally(() => looking.delete(p));
}

host.onMessage((from, data) => {
  if (typeof data !== "object" || data === null || Array.isArray(data)) return;
  if (!players.has(from)) return lookUp(from);
  const x = players.get(from);
  if (!x) return;
  x.heard = Date.now();
  switch (data.t) {
    case "here":
      return;
    case "hello":
      // Only the host's page sets the world size, once.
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
      // Counts once per player per pad, once a position confirms it (settle); earlier landings score more.
      if (game.phase === "play" && x.flying && x.landed === 0 && data.round === game.round) { x.claim = game.round; x.claimMs = Date.now(); settle(x); }
      return;
    case "night":
      if (from === 0) { game.night = data.on === true; tell(); }
      return;
    case "name":
      // The host's page asks its player for a name (Lobby asks only guests), kept as text like any other.
      if (from === 0 && typeof data.name === "string") { const name = [...data.name.trim()].slice(0, 32).join("").trim(); if (name && name !== x.name) { x.name = name; tell(); } }
      return;
    case "ping":
      // Echoed to the sender to measure round-trip time. Pages ping every 2 s; replies are capped at about 1/s
      // per player so a misbehaving page can't spend host.js's send budget.
      if (Number.isFinite(data.n) && Date.now() - (x.ponged ?? 0) >= 900) { x.ponged = Date.now(); void host.send(from, { t: "pong", n: data.n }, { fast: true }); }
      return;
    case "at":
      // Position update: numbers only, kept in range, relayed to everyone immediately.
      if (x.flying && [data.x, data.y, data.a].every(Number.isFinite)) {
        x.at = position(data);
        x.atMs = Date.now();
        if (game.phase === "play" && x.at.on === 0 && x.at.d === 0) x.flew = true;
        settle(x);
        // At most one relay per player every 40 ms (pages send every 50 ms). host.js may send 200 messages a
        // second in total, and game-state updates need their share.
        if (Date.now() - (x.relayed ?? 0) >= 40) { x.relayed = Date.now(); void host.send("all", { t: "pos", list: [{ p: from, kind: x.kind, ...x.at }] }, { fast: true }); }
      }
      return;
  }
});

setInterval(() => { if (owed) tell(); check(); }, SEND_MS);

// The host joins under its Lobby name.
void host.people().then((people) => { for (const person of people) join(person.participant, person.name); });

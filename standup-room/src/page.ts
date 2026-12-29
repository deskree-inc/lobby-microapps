// The standup page: opens or joins a session and shows the room host.js keeps. The middle shows everyone as squares,
// in speaking order once a standup runs, with whoever speaks on the left and any screen being shown; a dock under it
// holds the microphone, the standup button, the button that asks the note taker, the turn and the way out. What was said, the
// summary and the tasks open on the right only when someone wants them, and tasks go on to Handoff notes and
// Ask-me desk on a click.
// Names, updates, what is raised and what was said are other people's words, and the note taker's answers were
// written from them, so every piece of text goes on the page with textContent, and reaches another microapp only when
// this person clicks.

import { ackFor } from './ack';
import { DIRECT, askForCall } from './allow';
import * as folder from './folder';
import { startNext } from './next';
import { keepPast, readPast, serveTool } from './past';
import { calledMe } from './plan';
import { LINE_MAX, NAME, NOTHING, SECONDS, UPDATE_MAX, clock, docsOf, pastOf, summaryText, transcriptText, type Ask, type Docs, type Item, type Line, type Note, type Past, type Room, type Seat, type Summary } from './protocol';
import { Scribe } from './scribe';
import { Speaker } from './speaker';
import { Voice } from './voice';

// The tool comes first, before anything waits, so a page loaded unseen for a call registers it in time.
serveTool();

const lobby = window.lobby;
const shared = lobby.shared;
const $ = <T extends Element = HTMLElement>(s: string) => document.querySelector(s) as T;
type Btn = HTMLButtonElement;

const ui = {
  start: $('.start'), host: $<Btn>('.host'), join: $<Btn>('.join'), problem: $('.problem'),
  past: $('.was-list'), pastNone: $('.was-none'), keep: $('.keep'), keepPick: $<Btn>('.keep-pick'), kept: $('.kept'), keptText: $('.kept-text'), keptPick: $<Btn>('.kept-pick'),
  view: $('.view'), viewBack: $<Btn>('.view-back'), viewTitle: $('.view-title'), viewWhen: $('.view-when'), viewSeg: $('.view-seg'),
  viewCopy: $<Btn>('.view-copy'), viewBody: $('.view-body'),
  app: $('.app'), su: $<Btn>('.su'), suSplit: $('.su-split'), suPick: $<Btn>('.su-pick'), suMenu: $('.su-menu'),
  net: $('.net'), noting: $('.noting'), notingText: $('.noting-text'),
  stage: $('.stage'), screens: $('.screens'), grid: $('.grid'),
  spk: $('.spk'), spkFace: $('.spk-face'), spkName: $('.spk-name'), spkTime: $('.spk-time'), spkBody: $('.spk-body'), fetch: $<Btn>('.fetch'), mineNote: $('.mine-note'),
  banner: $('.banner'), bannerText: $('.banner-text'), seeSummary: $<Btn>('.see-summary'), openNotes: $<Btn>('.open-notes'), dot: $('.open-notes .dot'), toast: $('.toast'),
  asking: $('.asking'), askingWho: $('.asking-who'), askingSaid: $('.asking-said'),
  askingQ: $('.asking-q'), askingDots: $('.asking .typing'), askingMore: $<Btn>('.asking-more'),
  askForm: $<HTMLFormElement>('.ask-form'), askText: $<HTMLTextAreaElement>('.ask-form:not(.raise) .ask-text'), askSend: $<Btn>('.ask-send'),
  micMenu: $('.mic-menu'),
  callNote: $('.call-note'), callAllow: $<Btn>('.call-allow'), split: $('.split'), mute: $<Btn>('.mute'), screenBtn: $<Btn>('.pad.screen'), cc: $<Btn>('.pad.cc'), micPick: $<Btn>('.mic-pick'),
  hold: $<Btn>('.hold'), turn: $<Btn>('.turn'), copy: $<Btn>('.copy'), door: $<Btn>('.door'), doorMenu: $('.door-menu'), doorList: $('.door-list'), doorAll: $('.door-all'), doorAllIn: $<Btn>('.door-all-in'),
  waiting: $('.waiting'), waitLead: $('.wait-lead'), waitLeave: $<Btn>('.wait-leave'), time: $('.time'), wayOut: $<Btn>('.way-out'),
  insp: $('.insp'), seg: $('.insp .seg'), closeNotes: $<Btn>('.close-notes'),
  notesLine: $('.notes-line'), model: $<Btn>('.model'), feed: $('.feed'), blank: $('.blank'), blankText: $('.blank-text'),
  notesNote: $('.notes-note'), tabCopy: $<Btn>('.tab-tools .tab-copy'), grip: $('.insp-grip'),
  sumState: $('.sum-state'), sum: $('.sum'),
  things: $('.things'), none: $('.none'), raise: $<HTMLFormElement>('.raise'), raiseText: $<HTMLTextAreaElement>('.raise-text'),
};

let now: SharedNow | undefined;
let room: Room | null = null;
let skew = 0;                 // the host's clock minus this one
let asking = 0;
let unseen = false;           // loaded by Lobby with nobody looking: no voice, nothing asked of the person
let front = false;            // this is the full page the person opened, the one place the call can live
// Where Lobby shows this page is known before the call is joined: a page nobody is looking at joins none.
const surfaced: Promise<void> = (lobby.surface?.() ?? Promise.resolve(undefined)).then((s) => { unseen = s === 'background'; front = s === 'page'; }, () => undefined);
let radioed = '';             // the standup Crew radio was already asked about
const handed = new Map<string, string>();  // what happened to a task this person handed on
const kept = new Set<string>();
let joining = false;
// What the note taker heard and answered in this standup, as host.js sent it.
const said = new Map<string, Line>();
// The door: for the host, who waits there; for someone there, that host.js said to wait.
let door: { p: number; name: string }[] = [];
let atDoor = false;
const asked = new Map<string, Note>();
// The summary of the meeting so far, which host.js has the agent write again as the meeting goes.
let summary: Summary | null = null;
const rows = new Map<string, HTMLElement>();
const fading = new Map<number, number>();   // the timer that takes away a person's half-said line
let feedOf = '';                            // the standup the feed belongs to
let notesOpen = false;
let tab: 'transcript' | 'summary' | 'tasks' = 'transcript';
let tabCopied = 0;          // while the copy icon shows its check
let copiedTab: 'transcript' | 'summary' | 'tasks' = 'transcript';
let sumShown = '';           // what the Summary tab was last built from
// Whether the host wants the call written down. Off until they turn it on, for this standup.
let wantNotes = false;
let since = Date.now();                     // when this person came into the room

// How the host will run the next standup: the time for each person, and whether the order is shuffled.
let eachSeconds = 90;
let shuffled = false;

const send = (m: Ask) => shared.send(m as never).then((r) => { if (!r.ok) say(r.reason); return r.ok; }, () => false);
const say = (text: string) => { if (now) toast(text); else ui.problem.textContent = text; };
const runs = () => now?.role === 'host';
const el = <K extends keyof HTMLElementTagNameMap>(tag: K, cls?: string, text?: string) => {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text !== undefined) e.textContent = text;
  return e;
};
const button = (text: string, cls: string, on: () => void) => {
  const b = el('button', `textbtn ${cls}`, text);
  b.type = 'button';
  b.addEventListener('click', on);
  return b;
};

const voice = new Voice(
  () => now?.you ?? -1,
  (to, d) => { void shared.send({ t: 'rtc', to, d } as never).catch(() => undefined); },
  () => { syncShare(); drawList(); drawStage(); drawDock(); drawCall(); syncScribe(); },
);
// Whether this Mac shows its screen, as host.js last heard it: it tells everyone, so their pages lay the screen out.
let toldShare = false;
function syncShare() {
  if (voice.state.sharing === toldShare) return;
  toldShare = voice.state.sharing;
  void send({ t: 'share', on: toldShare });
}

// --- what is said, written down --------------------------------------------------------------------------------
// Only the host's page does this: it already hears everyone in the call, so Lobby on the host's Mac turns each voice
// into text and host.js gets the lines. Nobody else's Mac runs the model.

const speech = lobby.speech;
const load = Math.random().toString(36).slice(2, 8);   // keeps this page's line ids apart from an earlier page's
let speechIs = '';        // what Lobby last said of speech to text: off, unavailable, missing, downloading, ready
let told = false;         // whether this page told host.js it is listening
let toldAsks: boolean | null = null;   // what this page told host.js of whether it can write down a question asked aloud
// With the notes off, whose voice host.js asked this page to write down: someone holding the button, for their
// question only. A voice stays a moment after the button is let go, for the end of the last word.
const ears = new Set<number>();
const earEnds = new Map<number, number>();
const EAR_TAIL_MS = 350;
const scribe = new Scribe(
  speech,
  (p, id, text, live) => { void shared.send({ t: 'line', id: `${load}-${id}`, p, text: text.slice(0, LINE_MAX), live } as never).catch(() => undefined); },
  // A stream Lobby closed may mean the switch went off: ask where speech stands before trying again.
  () => { if (scribe.problem) void readSpeech().then(syncScribe); else syncScribe(); },
  // While its own voice comes out of this Mac's speakers, this Mac's microphone is not written down: it would
  // write down itself. Someone who wants to speak over it holds the button, which stops it first.
  (p) => p === now?.you && speaker.heard,
);
(window as unknown as { standupScribe: Scribe }).standupScribe = scribe;

async function readSpeech() {
  if (!speech) { speechIs = voiceIs = 'unavailable'; return; }
  const s = await speech.status().catch(() => ({ state: 'unavailable' as const }));
  speechIs = s.state;
  if (s.state === 'downloading') ui.model.textContent = `Downloading Speech to text… ${Math.floor((s.bytes / s.of) * 100)}%`;
  // A Lobby from before it could speak has no voice calls: the note taker then answers in text only.
  const v = typeof speech.voiceStatus === 'function' ? await speech.voiceStatus().catch(() => ({ state: 'unavailable' as const })) : { state: 'unavailable' as const };
  voiceIs = v.state;
  if (v.state === 'downloading') ui.model.textContent = `Downloading Agent voice… ${Math.floor((v.bytes / v.of) * 100)}%`;
}

// --- its voice ---------------------------------------------------------------------------------------------------
// A question asked aloud is answered aloud, by the host's page: a word at once so the room knows it heard, then the
// answer when the host's agent has it. Everyone in the call hears it; a typed question stays text.

let voiceIs = '';         // what Lobby last said of speaking: off, unavailable, missing, downloading, ready
const speaker = new Speaker(speech, () => voice.outlet());
(window as unknown as { standupSpeaker: Speaker }).standupSpeaker = speaker;
const FRESH_MS = 15_000;  // a question older than this when the page first sees it is history, not something to answer aloud
// Spoken questions this page has acknowledged while it could speak, or finished with.
const voiced = new Map<string, 'seen' | 'done'>();
let lastAck = '';
const speaks = () => runs() && voice.state.on && speechIs === 'ready' && voiceIs === 'ready';

// A question asked aloud is answered aloud in two parts: the agent's own few words about it, the moment they are
// written, then the answer. Nothing canned is said in between.
// The host's page tells host.js which answer its voice is saying, so whoever asked can stop it until it ends.
let saying: string | null = null;
let toldSaying: string | null = null;
setInterval(() => {
  if (saying && !speaker.busy) saying = null;
  const id = runs() && room ? saying : null;
  if (id === toldSaying || !runs() || !room) return;
  toldSaying = id;
  void send({ t: 'talking', id });
}, 200);

function voiceNote(n: Note) {
  if (!n.spoken) return;
  const was = voiced.get(n.id);
  if (was === 'done') return;
  // A question it could not speak to when it came stays text, even if its voice arrives before the answer does.
  if (was === undefined && (!speaks() || Date.now() - n.at > FRESH_MS)) return void voiced.set(n.id, 'done');
  if (n.status === 'waiting' || n.status === 'answering') {
    // Taken: a few words at once, chosen on this Mac from the question, while the agent starts on the answer.
    if (was === undefined) {
      voiced.set(n.id, 'seen');
      const ack = ackFor(n.text, { people: (room?.seats ?? []).map((x) => x.name), asker: n.fromName, said: said.size + (room?.seats ?? []).filter((x) => x.update).length + (room?.items.length ?? 0), last: lastAck });
      if (ack) { lastAck = ack; void speaker.say(ack); }
    }
    return;
  }
  voiced.set(n.id, 'done');
  if (n.hush) speaker.hush();
  if (n.status === 'answered') {
    saying = n.id;
    void speaker.say(n.answer);
  } else if (n.status === 'stopped') speaker.hush();
  else if (!n.hush) void speaker.say('Sorry, I couldn’t get that.');
}

// The names and words likely to be said: the people here, the project, the note taker's own name.
// Names a team that uses Lobby says every day, which speech to text otherwise hears as ordinary words ("cloth").
const SAID_OFTEN = ['Claude', 'Claude Code', 'Codex', 'Grok Build', 'OpenCode', 'Antigravity', 'GitHub', 'passkey', 'Postgres'];
const termsNow = () => [room?.scribe.name || NAME, `Hey ${room?.scribe.name || NAME}`, 'note taker', ...SAID_OFTEN, room?.scribe.project ?? '', ...(room?.seats ?? []).flatMap((x) => [x.name, ...x.name.split(/\s+/)])].filter((t) => t.length >= 3);

function syncScribe() {
  // What this Mac can write down: every voice in the call once the host turned the notes on; with them off, only
  // whoever holds the button that asks, for as long as they hold it.
  const can = runs() && voice.state.on && speechIs === 'ready';
  const want = can && wantNotes;
  if (can) {
    const all = voice.voices();
    scribe.setTerms(termsNow());
    scribe.set(want ? all : new Map([...all].filter(([p]) => ears.has(p))));
  } else { scribe.stop(); speaker.stop(); }
  const on = want && scribe.listening;
  if (on !== told && runs() && room) { told = on; void send({ t: 'scribe', on, name: room.scribe.name || NAME }); }
  if (can !== toldAsks && runs() && room) { toldAsks = can; void send({ t: 'asks', on: can }); }
  drawNotes();
  drawDock();
}
// For tests of the call in a browser.
(window as unknown as { standupVoice: Voice }).standupVoice = voice;

// Until host.js answers, ask again every second: the first ask can go before host.js counts this person in.
function askUntilAnswered() {
  clearInterval(asking);
  void send({ t: 'ask' });
  asking = window.setInterval(() => { if (room || !now) { clearInterval(asking); return; } void send({ t: 'ask' }); }, 1000);
}

function onSession(next: SharedNow | undefined) {
  const joined = next !== undefined && now === undefined;
  now = next;
  // A page learns this person's name only in a session: kept, so a standup they plan later says who planned it.
  const me = now?.people.find((x) => x.participant === now?.you)?.name;
  if (me) void calledMe(me);
  if (!now) {
    // A meeting that never ran its turns is kept as it ends, when anything was said or summed up.
    if (room && room.phase !== 'done' && worth()) keepDone(room);
    room = null; summary = null; handed.clear(); clearFeed(); feedOf = '';
    door = []; atDoor = false; ui.doorMenu.hidden = true;
    if (voice.state.on) voice.leave();
    voice.state.problem = '';
    notesOpen = false; wantNotes = false; told = false; toldAsks = null;
    ears.clear(); for (const t of earEnds.values()) clearTimeout(t); earEnds.clear();
    closePop(); closeMenus();
    void drawPast();
  }
  if (joined) {
    ui.problem.textContent = ''; since = Date.now(); askUntilAnswered();
  }
  if (joined && runs()) void readSpeech().then(syncScribe);
  draw();
}

// A page Lobby loaded unseen (to answer list_standups for an agent) takes no part in the session: with no microphone
// it would tell host.js nobody can ask aloud or be written down, over the host's real page, and its unload would
// say goodbye for the host. Everything waits until Lobby has said where this page is.
shared.onChange((next) => void surfaced.then(() => { if (!unseen) onSession(next); }));
shared.onMessage((data) => void surfaced.then(() => { if (!unseen) onShared(data); }));
function onShared(data: JsonValue) {
  if (typeof data !== 'object' || data === null || Array.isArray(data)) return;
  const m = data as Record<string, unknown>;
  if (m.t === 'room' && Array.isArray(m.seats) && Array.isArray(m.order) && Array.isArray(m.items) && typeof m.now === 'number') {
    // Being in the standup is being in its call: the microphone comes on once host.js lets this person in (at the
    // door, nobody hears them), and Mute is one click away.
    const first = !room;
    if (first) void surfaced.then(() => { if (now && !voice.state.on) void joinVoice(); });
    room = data as unknown as Room;
    // The host's page came back to a call it was writing down (a reload): it goes on, as everyone is still told it does.
    if (first && runs() && room.scribe?.on) wantNotes = true;
    atDoor = false;
    skew = room.now - Date.now();
    onRoom(room);
    draw();
  } else if (m.t === 'wait' && !room) {
    atDoor = true;
    draw();
  } else if (m.t === 'door' && Array.isArray(m.at) && runs()) {
    door = (m.at as unknown[]).filter((x): x is { p: number; name: string } => typeof (x as { p?: unknown })?.p === 'number' && typeof (x as { name?: unknown })?.name === 'string');
    drawDoor();
  } else if (m.t === 'rtc' && typeof m.from === 'number' && typeof m.d === 'object' && m.d !== null) {
    void voice.signal(m.from, m.d as Record<string, unknown>);
  } else if (m.t === 'said' && isLine(m.line)) {
    putLine(m.line);
  } else if (m.t === 'heard' && Array.isArray(m.lines)) {
    for (const l of m.lines) if (isLine(l)) putLine(l);
  } else if (m.t === 'hush') {
    speaker.hush();
  } else if (m.t === 'ear' && typeof m.p === 'number' && runs()) {
    const p = m.p;
    clearTimeout(earEnds.get(p));
    if (m.on === true) { ears.add(p); syncScribe(); }
    else earEnds.set(p, window.setTimeout(() => { ears.delete(p); earEnds.delete(p); syncScribe(); }, EAR_TAIL_MS));
  } else if (m.t === 'summary' && typeof m.text === 'string') {
    summary = { t: 'summary', text: m.text.slice(0, 6000), at: Number(m.at) || 0, writing: m.writing === true, reason: typeof m.reason === 'string' ? m.reason : null };
    drawSummary();
    if (room?.phase === 'done') keepDone(room); else keepSoon();
  } else if (m.t === 'note' && isNote(m.note)) {
    const fresh = !asked.has(m.note.id);
    putNote(m.note);
    voiceNote(m.note);
    popNote(m.note, fresh);
  }
}

function onRoom(r: Room) {
  // A new standup starts with an empty feed.
  if (feedOf && feedOf !== r.id) { clearFeed(); closePop(); }
  feedOf = r.id;
  const me = r.seats.find((s) => s.p === now?.you);
  // Someone muted is not played here, even while their Mac sends a question to the host's.
  for (const s of r.seats) if (s.p !== now?.you) voice.hush(s.p, s.voice && s.quiet);
  // The call follows who host.js says is in it. If host.js lost this person's place in it, say it again.
  if (voice.state.on) {
    if (me && (!me.voice || me.quiet !== voice.state.quiet)) void send({ t: 'voice', on: true, quiet: voice.state.quiet });
    voice.setPeers(r.seats.filter((s) => s.voice && s.p !== now?.you).map((s) => s.p));
  } else if (front && me?.voice && !joining) {
    // host.js still counts this person in a call that ended with an earlier page: take them out.
    void send({ t: 'voice', on: false, quiet: false });
  }
  // The first page after a session opens can tell host.js these before it counts the host in, and host.js drops
  // them: say them again until the room shows them.
  if (runs() && toldAsks === true && !r.scribe.asks) void send({ t: 'asks', on: true });
  if (runs() && told && !r.scribe.on) void send({ t: 'scribe', on: true, name: r.scribe.name || NAME });
  // A finished standup is kept on every Mac that was in it.
  if (r.phase === 'done') keepDone(r); else if (r.items.length > 0) keepSoon();
  if (r.phase === 'running' && radioed !== r.id) { radioed = r.id; void askCrewRadio(); }
}

// A finished standup is kept with what the note taker answered, and kept again when it answers after the end: in
// Lobby's state, and as three files in the folder the person picked, if they picked one.
const meetingName = () => $('.room-name').textContent || 'Standup';
function keepDone(r: Room) {
  const p = pastOf(r, [...asked.values()], summary?.text, [...said.values()]);
  // With no timed standup, the meeting is as long as this person was in it.
  if (r.ended === null) p.took = Date.now() - since;
  void keepPast(p).then(async () => {
    await folder.save(p, meetingName());
    if (!kept.has(r.id)) { kept.add(r.id); void drawPast(); }
  });
}
// A meeting is worth keeping once its turns are done, a task was added, something said was written down, or a summary
// exists.
const worth = () => room?.phase === 'done' || (room?.items.length ?? 0) > 0 || [...said.values()].some((l) => !l.live) || (!!summary?.text && summary.text.trim() !== NOTHING);

// Kept a moment after a line once the turns are done; before that, while people just talk, every half minute, so a
// meeting that ends without warning (a closed tab, a lost connection) is still there.
let keeping = 0;
function keepSoon() {
  if (keeping) return;
  keeping = window.setTimeout(() => { keeping = 0; if (room && worth()) keepDone(room); }, room?.phase === 'done' ? 2000 : 30_000);
}

// When the standup starts, each person's Crew radio says whether agents are working in the same place. A missing or
// switched-off Crew radio is skipped without a word.
async function askCrewRadio() {
  try {
    const got = await lobby.tools.call('crew-radio', 'who_is_touching', {}) as { collisions?: unknown } | null;
    const list = Array.isArray(got?.collisions) ? got!.collisions as Record<string, unknown>[] : [];
    const side = (v: unknown) => {
      const x = (v ?? {}) as { person?: unknown; agent?: unknown };
      return [x.person, x.agent].filter((s) => typeof s === 'string' && s).join(' · ') || 'An agent';
    };
    const lines = list.slice(0, 5).map((c) => {
      const [a, b] = Array.isArray(c.between) ? c.between : [];
      const where = Array.isArray(c.where) ? c.where.filter((w) => typeof w === 'string').slice(0, 3).join(', ') : '';
      return `${side(a)} and ${side(b)} are both working in ${where || 'the same place'}.`;
    });
    if (lines.length > 0) void send({ t: 'heads', lines });
  } catch { /* no Crew radio here */ }
}


// --- drawing --------------------------------------------------------------------------------------------------

const NS = 'http://www.w3.org/2000/svg';
const icon = (name: string) => {
  const s = document.createElementNS(NS, 'svg');
  s.setAttribute('class', 'i');
  s.setAttribute('aria-hidden', 'true');
  const u = document.createElementNS(NS, 'use');
  u.setAttribute('href', `#i-${name}`);
  s.append(u);
  return s;
};
const hue = (p: number) => (250 + p * 67) % 360;
const initial = (name: string) => ([...name.trim()][0] ?? '?').toUpperCase();
const called = (s: { p: number; name: string }) => (s.p === now?.you ? 'You' : s.name);
const scribeName = () => room?.scribe.name || NAME;
const seatOf = (p: number | undefined) => (p === undefined ? undefined : room?.seats.find((s) => s.p === p));
const speakerNow = () => (room && room.phase === 'running' ? room.order[room.turn] : undefined);
const leftMs = (r: Room) => (r.startedAt === null ? 0 : r.seconds * 1000 - (Date.now() + skew - r.startedAt));
// Who is speaking in the running standup, when no screen is being shown: their update fills the left of the stage.
const speaking = () => (showing().length ? undefined : seatOf(speakerNow()));
// Who shows their screen just now, in the order they sit.
const showing = () => (room?.seats ?? []).filter((s) => s.screen && s.voice);
// The screen clicked to fill the middle, or null.
let zoomed: number | null = null;

// A button's tooltip hides from a click until the pointer leaves it, even when the click changes what it says.
const clicked = new WeakSet<HTMLElement>();
function tip(b: HTMLElement, text: string) {
  b.dataset.tip = text;
  if (!clicked.has(b)) b.title = text;
}
document.addEventListener('pointerdown', (e) => {
  const b = (e.target as Element).closest<HTMLElement>('button[title], button[data-tip]');
  if (!b || clicked.has(b)) return;
  b.dataset.tip ??= b.title;
  b.removeAttribute('title');
  clicked.add(b);
  b.addEventListener('pointerleave', () => { clicked.delete(b); b.title = b.dataset.tip ?? ''; }, { once: true });
});

let toasting = 0;
// The past standup being read, if one is open, and which of its three documents shows.
type DocName = keyof Docs;
let viewing: { name: string; at: number; docs: Docs } | null = null;
let viewDoc: DocName = 'summary';
let viewCopied = 0;
function toast(text: string, ms = 4500) {
  clearTimeout(toasting);
  ui.toast.textContent = text;
  ui.toast.hidden = !text;
  if (text) toasting = window.setTimeout(() => { ui.toast.hidden = true; }, ms);
}

function draw() {
  const inside = now !== undefined;
  const waits = inside && atDoor && !room;
  if (inside) viewing = null;
  ui.start.hidden = inside || !!viewing;
  ui.view.hidden = !viewing;
  ui.waiting.hidden = !waits;
  ui.app.hidden = !inside || waits;
  if (waits) {
    const host = now!.people.find((x) => x.participant === 0)?.name;
    ui.waitLead.textContent = `${host || 'The host'} will let you in.`;
  }
  if (!now) return;
  drawDoor();
  ui.net.hidden = now.state !== 'reconnecting';
  drawList();
  drawStage();
  drawDock();
  drawCall();
  drawNotes();
  drawSummary();
  drawRaised();
  drawAsking();
  tick();
}

// --- people: everyone as squares, in speaking order once a standup runs ---------------------------------------------

let dragged: number | null = null;

// What a square says about a person, small: a muted microphone.
function marks(s: Seat) {
  const m = el('span', 'm');
  const add = (name: string, title: string) => { const x = el('span', 'mk'); x.title = title; x.append(icon(name)); m.append(x); };
  if (s.voice && s.quiet) add('mic-off', 'Muted');
  return m;
}

type Kind = 'now' | 'next' | 'wait' | 'done' | '';
function seatTile(s: Seat, kind: Kind) {
  const cell = el('div', 'cell');
  cell.dataset.p = String(s.p);
  const b = el('button', `sq seat${kind === 'now' ? ' is-now' : ''}${kind === 'done' ? ' is-done' : ''}`);
  b.type = 'button';
  b.dataset.p = String(s.p);
  b.dataset.voice = s.voice ? (s.quiet ? 'quiet' : 'on') : 'off';
  b.dataset.link = voice.state.links.get(s.p) ?? '';
  b.dataset.update = s.update ? 'shared' : '';
  b.classList.toggle('is-me', s.p === now?.you);
  // Someone who is not in the call cannot hear whoever is.
  b.classList.toggle('is-away', voice.state.on && !s.voice);
  b.style.setProperty('--h', String(hue(s.p)));
  const name = el('span', 'nm', called(s));
  name.append(marks(s));
  b.append(el('span', 'face', initial(s.name)), name);
  const label = kind === 'now' ? 'Now' : kind === 'next' ? 'Next' : kind === 'done' ? 'Done' : '';
  if (label) {
    const tag = el('span', 'tag');
    tag.append(el('span', 'tag-l', label));
    if (kind === 'now') tag.append(el('span', 'sub'));
    if (kind === 'done') tag.title = s.took !== null ? `Spoke for ${clock(s.took)}` : 'Had their turn';
    b.append(tag);
  }
  if ((kind === 'next' || kind === 'wait') && runs()) {
    b.title = 'Drag to change who is next';
    b.draggable = true;
    drags(b, s.p);
  }
  cell.append(b);
  return cell;
}

// The host drags someone who is waiting, or moves them with Option and the arrow keys.
function drags(tile: HTMLElement, p: number) {
  tile.addEventListener('dragstart', (e) => { dragged = p; tile.classList.add('is-dragged'); e.dataTransfer?.setData('text/plain', String(p)); if (e.dataTransfer) e.dataTransfer.effectAllowed = 'move'; });
  tile.addEventListener('dragend', () => { dragged = null; gridIs = ''; drawStage(); });
  tile.addEventListener('dragover', (e) => {
    if (dragged === null || dragged === p) return;
    e.preventDefault();
    const box = tile.getBoundingClientRect();
    const before = e.clientX < box.left + box.width / 2;
    tile.classList.toggle('is-over-before', before);
    tile.classList.toggle('is-over-after', !before);
  });
  tile.addEventListener('dragleave', () => tile.classList.remove('is-over-before', 'is-over-after'));
  tile.addEventListener('drop', (e) => {
    if (dragged === null || dragged === p) return;
    e.preventDefault();
    moveNext(dragged, p, tile.classList.contains('is-over-after'));
  });
  tile.addEventListener('keydown', (e) => {
    const earlier = e.key === 'ArrowUp' || e.key === 'ArrowLeft', later = e.key === 'ArrowDown' || e.key === 'ArrowRight';
    if (!e.altKey || (!earlier && !later)) return;
    e.preventDefault();
    const next = waiting();
    const i = next.indexOf(p);
    const by = next[earlier ? i - 1 : i + 1];
    if (by !== undefined) moveNext(p, by, later, true);
  });
}
const waiting = () => (room && room.phase === 'running' ? room.order.slice(room.turn + 1) : []);
let refocus: number | null = null;
function moveNext(p: number, by: number, after: boolean, keep = false) {
  const rest = waiting().filter((x) => x !== p);
  rest.splice(rest.indexOf(by) + (after ? 1 : 0), 0, p);
  dragged = null;
  if (keep) refocus = p;
  void send({ t: 'order', order: rest });
}

// Everyone in the order the squares show: whoever speaks, who is next, who is still to come, who is done.
function seated(r: Room): { s: Seat; kind: Kind }[] {
  const here = (p: number) => r.seats.find((s) => s.p === p);
  if (r.phase === 'running') {
    const queued = new Set(r.order);
    const at = here(r.order[r.turn]!);
    const next = [...r.order.slice(r.turn + 1).map(here), ...r.seats.filter((s) => !queued.has(s.p))].filter((s): s is Seat => !!s);
    const done = r.order.slice(0, r.turn).map(here).filter((s): s is Seat => !!s);
    return [...(at ? [{ s: at, kind: 'now' as Kind }] : []), ...next.map((s, i) => ({ s, kind: (i === 0 ? 'next' : 'wait') as Kind })), ...done.map((s) => ({ s, kind: 'done' as Kind }))];
  }
  // In speaking order once there was one, else as they came in.
  const rank = (p: number) => { const i = r.order.indexOf(p); return i < 0 ? 1e6 + p : i; };
  return [...r.seats].sort((a, b) => rank(a.p) - rank(b.p)).map((s) => ({ s, kind: (r.phase === 'done' && s.spoke ? 'done' : '') as Kind }));
}

// The dock's standup button.
function drawList() {
  const r = room;
  if (!now) return;
  const host = runs();
  const phase = r?.phase ?? 'gathering';
  ui.suSplit.hidden = !(host && r);
  const su = phase === 'gathering' ? 'Start standup' : phase === 'running' ? 'End standup' : 'New standup';
  ui.su.setAttribute('aria-label', su);
  tip(ui.su, su);
  ui.su.querySelector('use')!.setAttribute('href', phase === 'running' ? '#i-stop' : '#i-play');
  // The time and order for the next standup: there before it starts and after it ends, not while it runs.
  ui.suPick.hidden = phase === 'running';
  if (phase === 'running') ui.suMenu.hidden = true;
}

// --- the middle: everyone as squares, or the speaker and what they shared, and screens shown ------------------------

let gridIs = '';
let onScreens: number[] = [];   // whose screens the middle shows just now
const GAP = 8;
// The biggest squares for n people in w by h; of two layouts about as big, the one with fewer rows.
function squares(n: number, w: number, h: number) {
  let best = { sq: 0, cols: 1 };
  for (let cols = n; cols >= 1; cols--) {
    const rows = Math.ceil(n / cols);
    const sq = Math.floor(Math.min((w - GAP * (cols - 1)) / cols, (h - GAP * (rows - 1)) / rows));
    if (sq > best.sq * 1.08) best = { sq, cols };
  }
  return { sq: Math.max(72, Math.min(best.sq, 300)), cols: best.cols };
}
// k screens in w by h: side by side or one above the other, whichever shows each screen bigger.
function screensIn(k: number, w: number, h: number, aspect: number) {
  const across = Math.min((w - GAP * (k - 1)) / k, h * aspect);
  const down = Math.min((h - GAP * (k - 1)) / k, w / aspect) * aspect;
  const sw = Math.floor(Math.max(across, down)), sh = Math.floor(sw / aspect);
  return across >= down
    ? { sw, sh, col: false, bw: k * sw + GAP * (k - 1), bh: sh }
    : { sw, sh, col: true, bw: sw, bh: k * sh + GAP * (k - 1) };
}
function fit() {
  const n = room?.seats.length ?? 0;
  if (n === 0) return;
  // Inside the stage's padding: room under the header row, beside the squares and above the dock.
  const cs = getComputedStyle(ui.stage), px = (v: string) => parseFloat(v) || 0;
  const w = ui.stage.clientWidth - px(cs.paddingLeft) - px(cs.paddingRight), h = ui.stage.clientHeight - px(cs.paddingTop) - px(cs.paddingBottom);
  const k = onScreens.length, m = zoomed !== null ? 0 : n - k;
  let tiles = squares(n, w, h);
  if (k > 0) {
    // The screens on the left, as wide as they can be while the others' squares beside them stay readable: the
    // squares are only as tall as the screens.
    const v = ui.screens.querySelector('video');
    const aspect = v && v.videoWidth && v.videoHeight ? v.videoWidth / v.videoHeight : 16 / 10;
    let lay = screensIn(k, w, h, aspect);
    if (m > 0) {
      // Of the splits that leave the squares at least 120px, the one that shows the most screen.
      let best: { lay: typeof lay; tiles: typeof tiles; area: number } | undefined;
      for (let frac = 0.85; frac >= 0.4; frac -= 0.01) {
        const l = screensIn(k, w * frac, h, aspect), t = squares(m, w - l.bw - GAP, l.bh);
        const area = t.sq >= 120 ? l.sw * l.sh : 0;
        if (!best || area > best.area || (area === best.area && t.sq > best.tiles.sq)) best = { lay: l, tiles: t, area };
      }
      lay = best!.lay;
      tiles = best!.tiles;
    }
    ui.screens.style.setProperty('--sw', `${lay.sw}px`);
    ui.screens.style.setProperty('--sh', `${lay.sh}px`);
    ui.screens.classList.toggle('is-col', lay.col);
  }
  // The standup running: everyone in a column on the right, as big as fits, a second column only when one would be
  // too small.
  if (k === 0 && speaking()) {
    let cols = 1, sq = 0;
    for (; cols <= 3; cols++) {
      const rows = Math.ceil(n / cols);
      sq = Math.floor(Math.min(160, (h - GAP * (rows - 1)) / rows));
      if (sq >= 88) break;
    }
    tiles = { sq: Math.max(64, sq), cols: Math.min(cols, 3) };
  }
  ui.grid.style.setProperty('--cols', String(tiles.cols));
  ui.grid.style.setProperty('--sq', `${tiles.sq}px`);
}

// A screen being shown: the picture, with whose it is. Kept from draw to draw so the picture does not restart.
const shots = new Map<number, HTMLElement>();
function drawScreens(shows: Seat[]) {
  for (const [p, box] of shots) if (!shows.some((s) => s.p === p)) { box.remove(); shots.delete(p); }
  shows.forEach((s, i) => {
    let box = shots.get(s.p);
    if (!box) {
      box = el('button', 'shot');
      (box as HTMLButtonElement).type = 'button';
      box.dataset.p = String(s.p);
      // A click fills the middle with this screen alone; another puts it back beside the squares.
      const p = s.p;
      box.addEventListener('click', () => { zoomed = zoomed === p ? null : p; draw(); });
      const v = el('video');
      v.autoplay = v.muted = v.playsInline = true;
      v.addEventListener('resize', fit);
      const nm = el('span', 'nm');
      nm.append(icon('screen'), el('span', 'nm-t'));
      box.append(v, nm);
      shots.set(s.p, box);
    }
    const whose = s.p === now?.you ? 'Your screen' : `${s.name}’s screen`;
    box.setAttribute('aria-label', whose);
    box.setAttribute('aria-pressed', String(zoomed === s.p));
    box.querySelector('.nm-t')!.textContent = s.p === now?.you ? 'You' : s.name;
    const stream = voice.screen(s.p) ?? null;
    const v = box.querySelector('video')!;
    if (v.srcObject !== stream) { v.srcObject = stream; if (stream) void v.play().catch(() => undefined); }
    box.classList.toggle('is-waiting', !stream);
    if (ui.screens.children[i] !== box) ui.screens.insertBefore(box, ui.screens.children[i] ?? null);
  });
}
new ResizeObserver(fit).observe(ui.stage);

function drawStage() {
  const r = room;
  // Someone's screen: it sits on the left, in the place of their square, and the others' squares beside it; a screen
  // clicked fills the middle alone.
  const all = showing();
  if (zoomed !== null && !all.some((x) => x.p === zoomed)) zoomed = null;
  const shows = zoomed !== null ? all.filter((x) => x.p === zoomed) : all;
  const others = r && zoomed === null ? seated(r).filter(({ s }) => !all.some((x) => x.p === s.p)) : [];
  ui.stage.classList.toggle('is-presenting', shows.length > 0);
  ui.screens.hidden = shows.length === 0;
  drawScreens(shows);
  const was = onScreens.join();
  onScreens = shows.map((s) => s.p);
  ui.grid.hidden = !r || others.length === 0;
  const took = r && r.began !== null && r.ended !== null ? r.ended - r.began : 0;
  ui.banner.hidden = !!r && r.phase !== 'done';
  ui.bannerText.textContent = !r ? 'Getting the room…' : `Standup done in ${clock(took)}`;
  ui.seeSummary.hidden = !r;
  if (!r) return;
  const spk = speaking();
  const running = ui.stage.classList.contains('is-running');
  ui.stage.classList.toggle('is-running', !!spk);
  drawSpeaker(spk);
  // The squares are made again only when who they show or what they say changes.
  const is = JSON.stringify([now?.you, runs(), voice.state.on, r.phase, r.turn, r.order, onScreens, zoomed, r.seats.map((s) => [s.p, s.name, s.voice, s.quiet, s.spoke, s.took])]);
  let fitted = false;
  if (is !== gridIs && dragged === null) {
    gridIs = is;
    ui.grid.replaceChildren(...others.map(({ s, kind }) => seatTile(s, kind)));
    if (refocus !== null) { ui.grid.querySelector<HTMLElement>(`.seat[data-p="${refocus}"]`)?.focus(); refocus = null; }
    fitted = true;
  }
  for (const sq of ui.grid.querySelectorAll<HTMLElement>('.sq')) sq.dataset.update = seatOf(Number(sq.dataset.p))?.update ? 'shared' : '';
  if (fitted || onScreens.join() !== was || running !== !!spk) fit();
  talking();
  tick();
}

// Whoever is speaking: their face and name, small, and their update. On your own turn, Fetch updates brings yours
// from Agent standup.
let spkOf: number | undefined;
function drawSpeaker(s: Seat | undefined) {
  ui.spk.hidden = !s;
  if (!s) { spkOf = undefined; return; }
  if (spkOf !== undefined && spkOf !== s.p) { ui.spk.classList.remove('is-new'); void ui.spk.offsetWidth; ui.spk.classList.add('is-new'); }
  spkOf = s.p;
  const mine = s.p === now?.you;
  ui.spk.style.setProperty('--h', String(hue(s.p)));
  ui.spkFace.textContent = initial(s.name);
  ui.spkName.textContent = mine ? 'You' : s.name;
  // The update as lists: its "- " (or "1. ") lines are the points, each plain line above them a dim heading. With no
  // marked lines at all, every line is a point.
  const lines = (s.update ?? '').split('\n').map((l) => l.trim());
  const MARK = /^(?:[-*•]|\d{1,3}[.)])\s+/;
  const marked = lines.some((l) => MARK.test(l));
  const points = lines.filter(Boolean);
  if (points.length) {
    const out: HTMLElement[] = [];
    let ul: HTMLElement | null = null, gap = false;
    const put = (e: HTMLElement) => { e.classList.toggle('is-gap', gap && out.length > 0); gap = false; out.push(e); };
    for (const l of lines) {
      if (!l) { gap = true; ul = null; continue; }   // a blank line: the next part starts further down
      if (!marked || MARK.test(l)) {
        if (!ul) { ul = el('ul'); put(ul); }
        ul.append(el('li', '', l.replace(MARK, '')));
      } else { ul = null; put(el('p', 'spk-h', l)); }
    }
    ui.spkBody.replaceChildren(...out);
  } else ui.spkBody.textContent = mine ? 'Your update from Agent standup shows here.' : 'No update yet.';
  ui.spkBody.classList.toggle('is-empty', !points.length);
  ui.fetch.hidden = !mine;
  ui.fetch.textContent = s.update ? 'Fetch again' : 'Fetch updates';
}

// The meeting's clock, and the time left of a turn on whoever is speaking: on the speaker and on their square.
function tick() {
  if (!now) return;
  ui.time.textContent = clock(Date.now() - since);
  const r = room;
  const at = speakerNow();
  if (!r || at === undefined || r.startedAt === null) return;
  const left = leftMs(r);
  const text = left >= 0 ? clock(left) : `+${clock(-left)}`;
  const sub = ui.grid.querySelector('.is-now .sub');
  if (sub) sub.textContent = text;
  ui.spkTime.textContent = text;
}
setInterval(tick, 250);

// --- the dock ---------------------------------------------------------------------------------------------------

const canHold = () => voice.state.on && room?.scribe.asks === true;

function drawDock() {
  if (!now) return;
  const v = voice.state;
  const r = room;
  // The microphone is on from the moment of coming in. Where it could not come on, the same button tries again.
  ui.split.hidden = unseen;
  ui.micPick.hidden = !v.on;
  ui.mute.classList.toggle('is-off', !v.on);
  ui.mute.disabled = !v.on && joining;
  ui.mute.setAttribute('aria-pressed', String(v.on && v.quiet));
  ui.mute.setAttribute('aria-label', !v.on ? 'Turn on microphone' : v.quiet ? 'Unmute' : 'Mute');
  tip(ui.mute, !v.on ? (v.problem || 'Turn on microphone') : v.quiet ? 'Unmute (M)' : 'Mute (M)');
  ui.mute.querySelector('use')!.setAttribute('href', !v.on || v.quiet ? '#i-mic-off' : '#i-mic');
  // Showing a screen goes over the call, so it needs the call.
  ui.screenBtn.hidden = unseen;
  ui.screenBtn.disabled = !v.on;
  ui.screenBtn.classList.toggle('is-on', v.sharing);
  ui.screenBtn.setAttribute('aria-pressed', String(v.sharing));
  ui.screenBtn.querySelector('use')!.setAttribute('href', v.sharing ? '#i-screen-stop' : '#i-screen');
  const shareSay = !v.on ? 'Turn on the microphone to show your screen' : v.sharing ? 'Stop showing your screen' : 'Show your screen';
  ui.screenBtn.setAttribute('aria-label', v.sharing ? 'Stop showing your screen' : 'Show your screen');
  tip(ui.screenBtn, shareSay);
  // The notes, for the host: on, the call is written down on their Mac; the button stays white while it is.
  const noting = wantNotes || r?.scribe.on === true;
  ui.cc.hidden = unseen || !runs();
  ui.cc.setAttribute('aria-pressed', String(noting));
  ui.cc.setAttribute('aria-label', noting ? 'Turn off transcription' : 'Turn on transcription');
  tip(ui.cc, noting ? 'Turn off transcription' : 'Turn on transcription');

  if (holding && !canHold()) holdTalk(false);
  const name = scribeName();
  const open = popped();
  ui.hold.classList.toggle('is-on', holding);
  ui.hold.dataset.s = holding ? 'listening' : open && (open.status === 'waiting' || open.status === 'answering') ? 'thinking' : 'idle';
  // While it answers, whoever can stop the answer (who asked, and the host) sees a stop mark where Space was: a tap stops it.
  const stops = !holding && ((answering(open) && (open!.from === now.you || runs())) || talkingMine());
  ui.hold.classList.toggle('can-stop', stops);
  ui.hold.setAttribute('aria-label', stops ? `Stop ${name}’s answer` : `Hold to ask ${name} aloud`);
  ui.hold.disabled = !r;

  // On your own turn the button is yours. Otherwise the host moves the standup on.
  const at = speakerNow();
  const after = r && at !== undefined ? r.order.slice(r.turn + 1).map((p) => seatOf(p)).find((s) => s) : undefined;
  // For the last speaker the host has End standup beside it, which does the same.
  const label = at === undefined ? '' : at === now.you ? 'Finish my standup' : runs() && after ? `Pass to ${after.name}` : '';
  ui.turn.hidden = !label;
  ui.turn.textContent = label;
  ui.turn.dataset.does = at === now.you ? 'done' : 'next';
  ui.copy.hidden = !runs();
  ui.wayOut.setAttribute('aria-label', runs() ? 'End meeting' : 'Leave');
  tip(ui.wayOut, runs() ? 'End meeting' : 'Leave');
}

// Who is talking, and what the call needs said about it, without redrawing anyone.
function talking() {
  const t = voice.state.talking;
  for (const x of document.querySelectorAll<HTMLElement>('.seat')) x.classList.toggle('is-talking', t.has(Number(x.dataset.p)) && !seatOf(Number(x.dataset.p))?.quiet);
  for (const x of ui.grid.querySelectorAll<HTMLElement>('.seat')) x.dataset.link = voice.state.links.get(Number(x.dataset.p)) ?? '';
}
function drawCall() {
  if (!now) return;
  const v = voice.state;
  const others = (room?.seats ?? []).filter((s) => s.voice && s.p !== now?.you);
  let text = '';
  // With the microphone off the mute button shows it, and its tooltip says why.
  if (!unseen && v.on) {
    const live = others.filter((s) => v.links.get(s.p) === 'connected').length;
    const failed = others.filter((s) => v.links.get(s.p) === 'failed' || v.links.get(s.p) === 'disconnected').length;
    text = v.problem || (v.blocked ? 'The others can’t hear you until you let Standup room connect to them.' : failed > 0 ? 'A connection dropped. Trying again. Some networks block direct voice.' : live < others.length ? `Connecting to ${others.length - live} of ${others.length}…` : '');
  }
  ui.callNote.textContent = text;
  ui.callAllow.hidden = !(v.on && v.blocked && !v.problem);
  talking();
}

// --- asking the note taker: held aloud, answered aloud -----------------------------------------------------------

// The question being answered just now, whoever asked it. Nothing opens for it: the answer is said aloud and kept in
// the transcript. It turns the ask button's orb while it lasts, and a tap on the button (or Escape) stops it.
let pop: { id: string } | null = null;
// Whoever holds the ask button: a gradient over the stage, who is asking, and their words as they are written down.
// Your own words come back to you; someone else's show when this page is sent them (with the notes on).
let mine: { said: string; live: string; why?: string } | null = null;
let mineEnds = 0;
const theirs = new Map<number, { said: string; live: string }>();
// Once let go, the question becomes a small bubble where "You're asking" was, and the words' place shows the agent's
// typing dots, then its answer, cut at five lines with Read full. It stays while the answer is given and long enough
// to read after (longer while the pointer is on Read full, and until Escape or the next question once read in full),
// unless someone holds again. It shows whether or not the notes are open.
let shownQ: string | null = null;
let shownEnds = 0;
function showAnswer(id: string | null, ms = 0) {
  clearTimeout(shownEnds);
  if (id !== shownQ) ui.asking.classList.remove('is-full');
  shownQ = id;
  if (id && ms) shownEnds = window.setTimeout(() => showAnswer(null), ms);
  drawAsking();
}
// Let go having said something, and the words become the question's bubble at once, the agent's dots under it, until
// the question itself comes back (or 8s pass without one).
let saidQ = '';
let saidEnds = 0;
function showSaid(text: string) {
  clearTimeout(saidEnds);
  saidQ = text;
  if (text) saidEnds = window.setTimeout(() => showSaid(''), 8000);
  drawAsking();
}
ui.askingMore.addEventListener('click', () => { ui.asking.classList.add('is-full'); clearTimeout(shownEnds); drawAsking(); });
ui.askingMore.addEventListener('pointerenter', () => clearTimeout(shownEnds));
const readMs = (text: string) => Math.min(40_000, 3000 + text.split(/\s+/).length * 400);
function drawAsking() {
  const r = room;
  if (r) for (const p of [...theirs.keys()]) if (!r.asking?.includes(p)) theirs.delete(p);
  const other = mine ? undefined : r?.asking?.find((p) => p !== now?.you);
  const who = mine ? now?.you : other;
  const q = who !== undefined ? undefined
    : shownQ ? asked.get(shownQ) : saidQ ? { from: now?.you, fromName: '', text: saidQ, answer: '' } : undefined;
  ui.asking.hidden = who === undefined && !q;
  ui.asking.classList.toggle('is-answer', !!q);
  if (q) {
    ui.askingWho.textContent = '';
    const line = el('span');
    line.append(el('b', '', `${q.from === now?.you ? 'You' : q.fromName}: `), q.text);
    ui.askingQ.replaceChildren(line);
    ui.asking.style.setProperty('--dock-w', `${$('.dock').offsetWidth}px`);
    ui.askingSaid.textContent = q.answer;
    ui.askingDots.hidden = !!q.answer;
    ui.askingMore.hidden = ui.asking.classList.contains('is-full') || ui.askingSaid.scrollHeight <= ui.askingSaid.clientHeight + 1;
    return;
  }
  ui.askingQ.textContent = '';
  ui.askingDots.hidden = true;
  ui.askingMore.hidden = true;
  if (who === undefined) return;
  const w = mine ?? theirs.get(who) ?? { said: '', live: '' };
  ui.askingWho.textContent = mine?.why ?? (who === now?.you ? (voice.state.quiet ? 'You’re asking · Muted, only Lobby hears you' : 'You’re asking') : `${seatOf(who)?.name ?? 'Someone'} is asking`);
  ui.askingSaid.textContent = mine?.why ? '' : `${w.said} ${w.live}`.trim();
}
function endMine(ms: number) { clearTimeout(mineEnds); mineEnds = window.setTimeout(() => { mine = null; drawAsking(); }, ms); }
const popped = () => (pop ? asked.get(pop.id) : undefined);
const answering = (n: Note | undefined) => !!n && (n.status === 'waiting' || n.status === 'answering');
function closePop() {
  if (pop === null) return;
  pop = null;
  drawDock();
}
// Stops the answer being given, for whoever asked it and for the host. Says whether there was one to stop.
function stopAnswer() {
  const n = popped();
  if (n && answering(n) && (n.from === now?.you || runs())) { void send({ t: 'stopq', id: n.id }); return true; }
  // Written, but its voice is still saying it: that stops.
  if (!talkingMine()) return false;
  if (runs()) { speaker.hush(); saying = null; } else void send({ t: 'hush' });
  return true;
}
// Whether the note taker's voice is saying an answer this person may stop: one they asked, or any for the host.
function talkingMine() {
  const id = room?.talking;
  if (!id) return false;
  const n = asked.get(id);
  return runs() || n?.from === now?.you;
}

// A question that was just asked, whoever asked it. One from before this person came in is not followed. If it can't be answered, whoever asked it and the host are told why.
function popNote(n: Note, fresh: boolean) {
  if (pop?.id !== n.id) {
    if (!fresh || Date.now() + skew - n.at > FRESH_MS) return;
    pop = { id: n.id };
    // The question takes the place of the words it was made of.
    if (n.from === now?.you && mine && !mine.why) { mine = null; clearTimeout(mineEnds); }
    if (n.from === now?.you && n.spoken) { clearTimeout(saidEnds); saidQ = ''; }
    if (n.spoken) showAnswer(n.id);
  }
  if (shownQ === n.id) {
    if (n.status === 'answered' && !ui.asking.classList.contains('is-full')) showAnswer(n.id, readMs(n.answer));
    else if (!answering(n) && n.status !== 'answered') showAnswer(null);
    else drawAsking();
  }
  if (!answering(n)) {
    pop = null;
    if (n.status === 'failed' && (n.from === now?.you || runs())) toast(n.reason || 'The agent could not answer.');
  }
  drawDock();
}

// --- the note taker's notes, on the right when opened ---------------------------------------------------------

const LIVE_MS = 8000;   // a half-said line that gets no more words goes away after this long
const isLine = (v: unknown): v is Line => {
  const l = v as Line | null;
  return typeof l === 'object' && l !== null && typeof l.id === 'string' && typeof l.p === 'number' && typeof l.name === 'string' && typeof l.text === 'string' && typeof l.at === 'number';
};
const isNote = (v: unknown): v is Note => {
  const n = v as Note | null;
  return typeof n === 'object' && n !== null && typeof n.id === 'string' && typeof n.from === 'number' && typeof n.fromName === 'string' && typeof n.text === 'string' && typeof n.answer === 'string' && typeof n.status === 'string' && typeof n.at === 'number';
};

function clearFeed() {
  said.clear();
  asked.clear();
  rows.clear();
  for (const t of fading.values()) clearTimeout(t);
  fading.clear();
  ui.feed.replaceChildren();
  drawNotes();
}

// A change keeps the feed at its end when the person was reading the end, and leaves it alone when they scrolled up.
function keepingEnd(change: () => void) {
  const atEnd = ui.feed.scrollHeight - ui.feed.scrollTop - ui.feed.clientHeight < 48;
  const was = ui.feed.childElementCount;
  change();
  if ((was === 0) !== (ui.feed.childElementCount === 0)) drawNotes();
  if (atEnd) ui.feed.scrollTop = ui.feed.scrollHeight;
}

// Rows are in the order things happened. A person's name shows on the first of the lines they said in a row.
function place(row: HTMLElement, at: number) {
  row.dataset.at = String(at);
  let before: Element | null = null;
  for (let e = ui.feed.lastElementChild; e && Number((e as HTMLElement).dataset.at) > at; e = e.previousElementSibling) before = e;
  ui.feed.insertBefore(row, before);
}
function group(row: Element | null) {
  if (!(row instanceof HTMLElement) || !row.classList.contains('line')) return;
  const prev = row.previousElementSibling as HTMLElement | null;
  row.classList.toggle('is-more', !!prev && prev.classList.contains('line') && prev.dataset.p === row.dataset.p);
}

function lineRow(l: Line, key: string) {
  let row = rows.get(key);
  if (!row) {
    row = el('li', 'line');
    row.dataset.p = String(l.p);
    const face = el('span', 'face', initial(l.name));
    face.style.setProperty('--h', String(hue(l.p)));
    face.setAttribute('aria-hidden', 'true');
    row.append(face, el('span', 'line-who'), el('span', 'line-text'));
    rows.set(key, row);
    place(row, l.at);
    group(row);
    group(row.nextElementSibling);
  }
  row.classList.toggle('is-live', l.live);
  row.children[1]!.textContent = l.p === now?.you ? 'You' : l.name;
  row.children[2]!.textContent = l.text;
}
function dropLive(p: number) {
  clearTimeout(fading.get(p));
  fading.delete(p);
  const row = rows.get(`live-${p}`);
  if (!row) return;
  const next = row.nextElementSibling;
  rows.delete(`live-${p}`);
  row.remove();
  group(next);
}

function putLine(l: Line) {
  // While the button is down, this person's own words show over the dock as they come.
  const w = l.p === now?.you ? mine : room?.asking?.includes(l.p) ? (theirs.get(l.p) ?? theirs.set(l.p, { said: '', live: '' }).get(l.p)) : undefined;
  if (w && !mine?.why) {
    if (l.live) w.live = l.text; else { w.said = `${w.said} ${l.text}`.trim(); w.live = ''; }
    drawAsking();
  }
  // With the notes off those words are the question and nothing more: they are not kept as something said.
  if (l.aside) return;
  keepingEnd(() => {
    if (l.live) {
      // One half-said line a person, at the end of the feed, replaced as the words come.
      lineRow({ ...l, at: Number.MAX_SAFE_INTEGER - 1000 + l.p }, `live-${l.p}`);
      clearTimeout(fading.get(l.p));
      fading.set(l.p, window.setTimeout(() => keepingEnd(() => dropLive(l.p)), LIVE_MS));
      return;
    }
    dropLive(l.p);
    said.set(l.id, l);
    lineRow(l, l.id);
    // What is said is kept with the meeting as it goes, after the last turn too.
    keepSoon();
  });
}

function putNote(n: Note) {
  const before = asked.get(n.id);
  asked.set(n.id, n);
  keepingEnd(() => {
    let row = rows.get(n.id);
    if (!row) {
      row = el('li', 'answer');
      const dots = el('span', 'typing');
      dots.setAttribute('aria-label', 'Agent is writing');
      dots.append(el('i'), el('i'), el('i'));
      row.append(el('span', 'answer-head'), el('p', 'answer-q'), el('span', 'answer-by', 'Agent'), dots, el('p', 'answer-text'), el('div', 'answer-foot'));
      rows.set(n.id, row);
      place(row, n.at);
      group(row.nextElementSibling);
    }
    const open = n.status === 'waiting' || n.status === 'answering';
    const who = n.from === now?.you ? 'You' : n.fromName;
    row.children[0]!.textContent = `${who} asked`;
    row.children[1]!.textContent = n.text;
    // Typing dots until the agent writes; then its words.
    (row.children[3] as HTMLElement).hidden = !(open && !n.answer);
    row.children[4]!.textContent = n.answer;
    const foot = row.children[5]!;
    const status = n.status === 'failed' ? n.reason || 'The agent could not answer.' : n.status === 'stopped' ? 'Stopped.' : '';
    foot.replaceChildren(el('span', 'answer-status', status));
    if (open && (n.from === now?.you || runs())) foot.append(button('Stop', '', () => void send({ t: 'stopq', id: n.id })));
  });
  // An answer that comes after the standup ended is kept with it.
  if (n.status === 'answered' && before?.status !== 'answered' && room?.phase === 'done') keepDone(room);
}

function drawNotes() {
  const s = room?.scribe;
  const name = s?.name || NAME;
  const host = seatOf(0);
  ui.noting.hidden = !s?.on;
  ui.notingText.textContent = ui.noting.title = `${name} is taking notes`;
  ui.dot.hidden = !s?.on;
  ui.openNotes.hidden = notesOpen;
  ui.insp.hidden = !notesOpen;
  for (const b of ui.seg.querySelectorAll('button')) b.setAttribute('aria-pressed', String(b.dataset.tab === tab));
  for (const t of ui.insp.querySelectorAll<HTMLElement>('.tab')) t.hidden = t.dataset.tab !== tab;

  // What stands between the host and a written-down call, said only to the host and only once they asked for notes.
  const mine = runs() && wantNotes && !scribe.listening;
  const lacks = !mine ? ''
    : !speech || speechIs === 'unavailable' ? 'Transcription needs a Mac with Apple silicon and macOS 15 or later.'
    : !voice.state.on ? `${name} writes down what it hears in the call. Turn on your microphone to start.`
    : speechIs === 'off' ? 'To write down the call, turn on speech to text.'
    // Speech to text is a download Lobby keeps in Settings › Components, asked for once and deletable there.
    : speechIs === 'missing' || speechIs === 'downloading' ? 'Transcription needs Speech to text, a one-time download on this Mac.'
    : scribe.problem ? `It is not writing down the call: ${scribe.problem}` : '';
  // Once it listens, the one thing left is its voice: without it, it answers in text.
  const mute = runs() && voice.state.on && speechIs === 'ready' && (voiceIs === 'missing' || voiceIs === 'downloading');
  const needs = mine && voice.state.on && (speechIs === 'off' || speechIs === 'missing' || speechIs === 'downloading');
  ui.model.hidden = !needs && !mute;
  ui.model.disabled = needs ? speechIs === 'downloading' : voiceIs === 'downloading';
  if (needs && speechIs === 'off') ui.model.textContent = 'Turn on speech to text';
  if (needs && speechIs === 'missing') ui.model.textContent = 'Download Speech to text';
  if (mute && voiceIs === 'missing') ui.model.textContent = 'Download Agent voice';
  const line = lacks || (mute ? 'To answer aloud, it needs Agent voice, a one-time download on this Mac.' : '');
  ui.notesLine.hidden = !line;
  ui.notesLine.textContent = line;

  const empty = ui.feed.childElementCount === 0;
  ui.feed.hidden = empty;
  ui.blank.hidden = !empty;
  ui.blank.classList.toggle('is-off', !s?.on);
  ui.blankText.textContent = s?.on ? 'Transcribing. What everyone says shows here.'
    : runs() ? 'Transcription is off. Turn it on with CC in the dock.'
    : `Transcription is off. ${host?.name ?? 'The host'} can turn it on.`;
  drawTabCopy();
}

// The summary: what the agent wrote of the meeting so far, the last one kept on screen while the next is written.
function drawSummary() {
  const r = room;
  const sm = summary;
  const has = !!sm?.text && sm.text.trim() !== NOTHING;
  // The first line is the date and length, dimmed.
  const head = r ? summaryText(pastOf(r)).split('\n')[0]! : '';
  // Rebuilt only when what it shows changed: any room update redraws, and would lose text being selected here.
  const shown = has ? `${head}\n${sm!.text}` : '';
  if (shown !== sumShown) {
    sumShown = shown;
    ui.sum.replaceChildren(...(has ? [el('span', 'sum-day', head), ...markdown(sm!.text)] : []));
  }
  const state = has ? (sm!.writing ? 'Updating…' : sm!.reason ? `Couldn’t update: ${sm!.reason}` : '')
    : sm?.writing ? 'Writing the summary…'
    : sm?.reason ? sm.reason
    : 'The summary fills in as the meeting goes.';
  ui.sumState.hidden = !state;
  ui.sumState.textContent = state;
  ui.sumState.classList.toggle('is-empty', !has);
  drawTabCopy();
}

// The little markdown the note taker writes: headings, bullets, bold and paragraphs, as elements (never as HTML).
// With `joined`, a line right under another (no blank line between) stays in its paragraph, on a line of its own: a
// name and what that person said read as one block.
function markdown(text: string, joined = false): Node[] {
  const out: Node[] = [];
  let list: HTMLElement | null = null;
  let para: HTMLElement | null = null;
  const inline = (s: string, into: HTMLElement) => {
    for (const [i, part] of s.split(/\*\*(.+?)\*\*/g).entries()) {
      const t = part.replace(/\*\*|__/g, '');
      if (t) into.append(i % 2 ? el('strong', '', t) : t);
    }
    return into;
  };
  for (const raw of text.split('\n')) {
    const line = raw.trim();
    const head = /^#{1,4}\s+(.*)$/.exec(line);
    const item = /^(?:[-*•]|\d+[.)])\s+(.*)$/.exec(line);
    if (item) {
      if (!list) out.push(list = el('ul', 'sum-list'));
      list.append(inline(item[1]!, el('li')));
      para = null;
      continue;
    }
    list = null;
    if (head) { out.push(inline(head[1]!, el('h3', 'sum-head'))); para = null; }
    else if (!line) para = null;
    else if (joined && para) { para.append(el('br')); inline(line, para); }
    else out.push(para = inline(line, el('p', 'sum-p')));
  }
  return out;
}

// Tasks: the ones people add, and what Crew radio found (and blockers and questions kept from before). Each goes on
// from here on a click.
function drawRaised() {
  const r = room;
  const items = r?.items ?? [];
  ui.none.hidden = items.length > 0;
  ui.things.replaceChildren(...items.map(drawItem));
  const n = ui.seg.querySelector<HTMLElement>('[data-tab="tasks"]')!;
  n.textContent = items.length > 0 ? `Tasks ${items.length}` : 'Tasks';
  drawTabCopy();
}

function drawItem(i: Item) {
  const li = el('li', `thing is-${i.kind}`);
  const from = i.from === now?.you ? 'you' : i.fromName;
  const who = i.kind === 'question' ? `Question from ${from} to ${i.to === null ? 'everyone' : i.to === now?.you ? 'you' : i.toName}` : i.kind === 'heads-up' ? `Crew radio, from ${from}` : i.kind === 'task' ? `Added by ${from}` : `Blocker from ${from}`;
  li.append(el('p', 'thing-text', i.text), el('span', 'thing-who', who));
  const acts = el('div', 'thing-acts');
  if (i.kind === 'question') {
    if (i.from !== now?.you && (i.to === null || i.to === now?.you)) acts.append(button('Send to my Ask-me desk', '', () => void toDesk(i)));
  } else acts.append(button('Save to Handoff notes', '', () => void toNotes(i)));
  if (i.from === now?.you || runs()) acts.append(button('Remove', '', () => void send({ t: 'drop', id: i.id })));
  li.append(acts);
  const note = handed.get(i.id);
  if (note) li.append(el('span', 'thing-note', note));
  return li;
}

const when = (ms: number) => new Date(ms).toLocaleString(undefined, { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });

// One meeting in a list: its name, and its date and time dimmed on the right. A click opens it.
type Kept = { name: string; at: number; p?: Past; dir?: string };
function meetingRow(k: Kept) {
  const li = el('li');
  const b = el('button', 'was');
  (b as HTMLButtonElement).type = 'button';
  b.append(el('span', 'was-name', k.name), el('span', 'was-when', when(k.at)));
  b.addEventListener('click', () => void openPast(k));
  li.append(b);
  return li;
}

// A past standup, read only: the three documents a folder gets, drawn here. One Lobby kept is written out from what
// it kept; one found only in the folder is read from its files, so what the person changed there shows.
const DOC_NONE: Record<DocName, string> = { summary: 'No summary was written.', transcript: 'Transcription was off.', tasks: 'Nothing was raised.' };
// A document without its title and date: those are the view's own heading.
function docBody(doc: string): { when: string; text: string } {
  const lines = doc.split('\n');
  if (!lines[0]?.startsWith('# ')) return { when: '', text: doc.trim() };
  lines.shift();
  const next = lines[0]?.trim() ?? '';
  const dated = next !== '' && !/^([#*-]|\d+[.)])/.test(next);
  if (dated) lines.shift();
  return { when: dated ? next : '', text: lines.join('\n').trim() };
}
async function openPast(k: Kept) {
  const docs = k.p ? docsOf(k.p, k.name) : await folder.read(k.dir!);
  viewing = { name: k.name, at: k.at, docs };
  viewDoc = 'summary';
  drawView();
  draw();
  ui.view.scrollTop = 0;
  ui.viewBack.focus();
}
function closePast() {
  if (!viewing) return false;
  viewing = null;
  draw();
  return true;
}
function drawView() {
  const v = viewing;
  if (!v) return;
  ui.viewTitle.textContent = v.name;
  ui.viewWhen.textContent = docBody(v.docs.summary).when || when(v.at);
  for (const b of ui.viewSeg.querySelectorAll<HTMLElement>('button')) b.setAttribute('aria-pressed', String(b.dataset.doc === viewDoc));
  // A task's checkbox is for the file; here it is a plain bullet.
  const text = docBody(v.docs[viewDoc]).text.replace(/^(\s*[-*]) \[[ xX]\] /gm, '$1 ');
  ui.viewBody.replaceChildren(...(text ? markdown(text, true) : [el('p', 'sum-p view-none', DOC_NONE[viewDoc])]));
  clearTimeout(viewCopied);
  viewCopied = 0;
  ui.viewCopy.hidden = !v.docs[viewDoc].trim();
  ui.viewCopy.querySelector('use')!.setAttribute('href', '#i-copy');
  ui.viewCopy.classList.remove('is-done');
  ui.viewCopy.setAttribute('aria-label', `Copy ${viewDoc}`);
  tip(ui.viewCopy, `Copy ${viewDoc}`);
}
ui.viewBack.addEventListener('click', () => { closePast(); });
ui.viewSeg.addEventListener('click', (e) => {
  const doc = (e.target as HTMLElement).closest<HTMLElement>('[data-doc]')?.dataset.doc as DocName | undefined;
  if (!doc || doc === viewDoc) return;
  viewDoc = doc;
  drawView();
});
ui.viewCopy.addEventListener('click', async () => {
  if (!viewing) return;
  const ok = await copy(viewing.docs[viewDoc]);
  if (!ok) return toast('Couldn’t copy. Try again.');
  ui.viewCopy.querySelector('use')!.setAttribute('href', '#i-check');
  ui.viewCopy.classList.add('is-done');
  ui.viewCopy.setAttribute('aria-label', 'Copied');
  tip(ui.viewCopy, 'Copied');
  clearTimeout(viewCopied);
  viewCopied = window.setTimeout(drawView, 1600);
});
let pastDrawn = 0;
async function drawPast() {
  const mine = ++pastDrawn;
  const name = meetingName();
  const past = await readPast();
  const rows: Kept[] = past.map((p) => ({ name, at: p.at, p }));
  // The folder may hold more: standups from before Standup room was added again, or older than the 30 Lobby keeps.
  if (folder.supported()) {
    const dirs = await folder.dirsById();
    const own = new Set(past.map((p) => dirs[p.id]));
    for (const s of await folder.saved()) if (!own.has(s.dir)) rows.push({ name: s.name, at: s.at, dir: s.dir });
    rows.sort((a, b) => b.at - a.at);
  }
  // A later call that read newer data has drawn already: this one is stale.
  if (mine !== pastDrawn) return;
  ui.pastNone.hidden = rows.length > 0;
  ui.past.hidden = rows.length === 0;
  ui.past.replaceChildren(...rows.map(meetingRow));
}

// Where standups are saved: in Lobby alone, which goes with the app, or also in a folder of the person's. Nothing shows on a Lobby that cannot give a page a folder.
async function drawKeep() {
  const f = folder.supported() ? await folder.status() : null;
  // No folder yet: the offer, above the list. A folder picked: only a small line under the list, with Change.
  ui.keep.hidden = !f || f.ready;
  ui.kept.hidden = !f?.ready;
  ui.keptText.textContent = `Standups are saved to “${f?.name ?? 'your folder'}”.`;
}
const pickFolder = async () => {
  // Lobby opens its folder dialog only right after a click, so nothing waits before this call.
  if (!(await folder.pick())) return;
  await drawKeep();
  // What Lobby kept so far goes into the folder too.
  const name = meetingName();
  await folder.fill((await readPast()).reverse(), name);
  void drawPast();
};
ui.keepPick.addEventListener('click', () => void pickFolder());
ui.keptPick.addEventListener('click', () => void pickFolder());
window.addEventListener('focus', () => { void drawKeep(); });

// --- what the person does -------------------------------------------------------------------------------------

async function copy(text: string): Promise<boolean> {
  try { await navigator.clipboard.writeText(text); return true; } catch { /* no clipboard for this page: select and copy */ }
  const t = el('textarea', 'offscreen');
  t.value = text;
  document.body.append(t);
  t.select();
  let ok = false;
  try { ok = document.execCommand('copy'); } catch { ok = false; }
  t.remove();
  return ok;
}

// The project Handoff notes and the Ask-me desk file things under: the one the note taker reads, else "Standup".
const project = () => room?.scribe.project?.split('/').filter(Boolean).pop() || 'Standup';
const missing = (name: string, e: unknown) => `Couldn’t reach ${name}: ${e instanceof Error && e.message ? e.message : `add ${name} and turn on its tools for Standup room in settings`}`;

async function toNotes(i: Item) {
  handed.set(i.id, 'Saving…');
  drawRaised();
  try {
    await lobby.tools.call('handoff-notes', 'add_note', { project: project(), text: i.text, kind: i.kind === 'blocker' ? 'blocker' : 'note', by: `${i.fromName}, in standup` });
    handed.set(i.id, `Saved to Handoff notes, on ${project()}.`);
  } catch (e) { handed.set(i.id, missing('Handoff notes', e)); }
  drawRaised();
}

async function toDesk(i: Item) {
  handed.set(i.id, 'Sending…');
  drawRaised();
  try {
    await lobby.tools.call('ask-me-desk', 'ask_person', { project: project(), question: i.text, by: `${i.fromName}, in standup`, context: 'Asked in Standup room.' });
    handed.set(i.id, 'On your Ask-me desk.');
  } catch (e) { handed.set(i.id, missing('Ask-me desk', e)); }
  drawRaised();
}

// Hosting: notes start off, and the host turns them on inside.
// Held while Lobby opens the session, without fading: a second click does nothing.
let hosting = false;
ui.host.addEventListener('click', async () => {
  if (hosting) return;
  ui.problem.textContent = '';
  hosting = true;
  // Taking a moment: the spinner, from 200ms on so a quick open does not flash it.
  const slow = window.setTimeout(() => ui.host.classList.add('is-busy'), 200);
  const r = await shared.open().catch(() => ({ ok: false as const, reason: 'Lobby could not open a session.' }));
  clearTimeout(slow);
  ui.host.classList.remove('is-busy');
  hosting = false;
  if (!r.ok) ui.problem.textContent = r.reason;
  else draw();
});
ui.join.addEventListener('click', async () => {
  ui.problem.textContent = '';
  const r = await shared.join().catch(() => ({ ok: false as const, reason: 'Lobby could not show its join box.' }));
  if (!r.ok && r.reason !== 'The person did not join.') ui.problem.textContent = r.reason;
});

// The standup button starts, ends and starts again; the turn button moves the standup on.
ui.su.addEventListener('click', () => {
  const phase = room?.phase;
  void send(phase === 'gathering' ? { t: 'start', seconds: eachSeconds, shuffle: shuffled } : phase === 'running' ? { t: 'end' } : { t: 'again' });
});
ui.turn.addEventListener('click', () => void send({ t: ui.turn.dataset.does === 'done' ? 'done' : 'next' }));

// This person's update, fetched from Agent standup on their own turn.
const mineSay = (text: string) => {
  ui.mineNote.textContent = text;
  window.setTimeout(() => { ui.mineNote.textContent = ''; }, 4000);
};
ui.fetch.addEventListener('click', async () => {
  ui.fetch.disabled = true;
  try {
    const got = await lobby.tools.call('agent-standup', 'today', {}) as { text?: unknown } | null;
    const text = typeof got?.text === 'string' ? got.text.trim() : '';
    if (!text) mineSay('Agent standup had nothing for today.');
    else if (room) void send({ t: 'update', text: text.slice(0, UPDATE_MAX) });
  } catch (e) { mineSay(missing('Agent standup', e)); }
  ui.fetch.disabled = false;
});

// The call.
async function joinVoice(): Promise<boolean> {
  if (voice.state.on) return true;
  if (joining || unseen) return false;
  joining = true;
  draw();
  // Lobby's own dialog turns the switch on when it is off; when it is on already this resolves at once.
  // The host is asked for speech to text in the same dialog: their Mac writes down a question asked aloud, and the
  // whole call once they turn the notes on.
  // Connecting straight to the others is a switch too. Turned on just now, Lobby loads this page again, and the call
  // starts as the page comes back.
  if (lobby.permissions) await askForCall((names) => lobby.permissions!.request(names), runs() && speech ? ['microphone', 'speech'] : ['microphone']);
  const ok = await voice.join({ writeDown: runs() && speech !== undefined });
  if (ok) {
    await send({ t: 'voice', on: true, quiet: false });
    if (room) onRoom(room);
  }
  joining = false;
  if (runs()) { await readSpeech(); syncScribe(); }
  draw();
  return ok;
}
// Shown when the call could not start for want of that switch: whoever came in without a click could not be asked.
ui.callAllow.addEventListener('click', () => void lobby.permissions?.request([DIRECT]).catch(() => false));
function setQuiet(quiet: boolean) {
  if (!voice.state.on) return;
  voice.setQuiet(quiet);
  void send({ t: 'voice', on: true, quiet: voice.state.quiet });
}
ui.mute.addEventListener('click', () => { if (voice.state.on) setQuiet(!voice.state.quiet); else void joinVoice(); });
// The first time, Lobby asks for its Show your screen switch; macOS's own picker then asks which screen or window.
ui.screenBtn.addEventListener('click', async () => {
  if (voice.state.sharing) return voice.unshare();
  const asked = Date.now();
  const ok = lobby.permissions ? await lobby.permissions.request(['screen']).catch(() => false) : true;
  if (!ok) return;
  // Lobby's dialog took the click with it: the picker needs a fresh one.
  const fresh = Date.now() - asked < 400;
  const why = await voice.share();
  if (why) toast(why);
  else if (!voice.state.sharing && !fresh) toast('Press Show your screen again to pick what to show.');
});

// Menus open above the button that opened them, and close on a click anywhere else.
function closeMenus(): boolean {
  const was = !ui.micMenu.hidden || !ui.suMenu.hidden || !ui.doorMenu.hidden;
  ui.micMenu.hidden = ui.suMenu.hidden = ui.doorMenu.hidden = true;
  ui.door.setAttribute('aria-expanded', 'false');
  return was;
}

// The door, for the host: a button beside Copy meeting link while someone waits, with a red dot, and a popover with
// each of them.
function drawDoor() {
  const n = runs() ? door.length : 0;
  ui.door.hidden = n === 0;
  const say = n === 1 ? `${door[0]!.name} is at the door` : `${n} people are at the door`;
  ui.door.setAttribute('aria-label', say);
  ui.door.dataset.hint = say;
  if (n === 0) { ui.doorMenu.hidden = true; ui.door.setAttribute('aria-expanded', 'false'); return; }
  ui.doorList.replaceChildren(...door.map(({ p, name }) => {
    const li = el('li');
    li.append(el('span', 'door-who', name),
      button('Deny', 'c-btn ghost door-deny', () => void send({ t: 'deny', p })),
      button('Let in', 'c-btn primary door-in', () => void send({ t: 'letin', p })));
    return li;
  }));
  ui.doorAll.hidden = n < 2;
}
ui.door.addEventListener('click', (e) => {
  const open = openMenu(ui.doorMenu, ui.door, 'left');
  ui.door.setAttribute('aria-expanded', String(open));
  // Opened from the keyboard, the first Let in takes the focus; opened with the pointer, nothing is focused.
  if (open && e.detail === 0) ui.doorMenu.querySelector<HTMLElement>('.door-in')?.focus();
});
ui.doorAllIn.addEventListener('click', () => void send({ t: 'letin', p: 'all' }));
ui.waitLeave.addEventListener('click', () => void shared.leave().catch(() => undefined));
function openMenu(menu: HTMLElement, by: HTMLElement, side: 'left' | 'right') {
  const open = menu.hidden;
  closeMenus();
  if (!open) return false;
  menu.hidden = false;
  const b = by.getBoundingClientRect(), s = ui.stage.getBoundingClientRect();
  menu.style.left = menu.style.right = '';
  if (side === 'left') menu.style.left = `${Math.max(12, b.left - s.left - 8)}px`;
  else menu.style.right = `${Math.max(12, s.right - b.right - 8)}px`;
  return true;
}
addEventListener('pointerdown', (e) => {
  const t = e.target as Element | null;
  if (!t?.closest('.menu, .mic-pick, .su-pick, .way-out, .door')) closeMenus();
});
ui.micPick.addEventListener('click', async () => {
  if (!openMenu(ui.micMenu, ui.mute, 'left')) return;
  ui.micMenu.replaceChildren(el('div', 'lbl', 'Microphone'));
  const mics = await voice.mics();
  if (mics.length === 0) ui.micMenu.append(el('div', 'lbl', 'No microphone was found on this Mac.'));
  for (const m of mics) {
    const b = el('button', 'is-pick');
    b.type = 'button';
    b.setAttribute('role', 'menuitemradio');
    b.setAttribute('aria-checked', String(m.on));
    b.append(el('span', '', m.name), m.on ? icon('check') : el('span'));
    b.addEventListener('click', async () => {
      closeMenus();
      if (m.on) return;
      const ok = await voice.setMic(m.id);
      toast(ok ? `Using ${m.name}` : voice.state.problem || 'That microphone could not be used.');
    });
    ui.micMenu.append(b);
  }
});
// Start standup's arrow: the time for each person, and Shuffle. It stays open while you set both.
function drawSuMenu() {
  ui.suMenu.replaceChildren(el('div', 'lbl', 'Each person'));
  for (const sec of SECONDS) {
    const b = el('button', 'is-pick');
    b.type = 'button';
    b.setAttribute('role', 'menuitemradio');
    b.setAttribute('aria-checked', String(sec === eachSeconds));
    b.append(el('span', '', sec < 120 ? `${sec} seconds` : `${sec / 60} minutes`), sec === eachSeconds ? icon('check') : el('span'));
    b.addEventListener('click', () => { eachSeconds = sec; drawSuMenu(); });
    ui.suMenu.append(b);
  }
  ui.suMenu.append(el('div', 'rule'));
  const sh = el('button', 'is-pick');
  sh.type = 'button';
  sh.setAttribute('role', 'menuitemcheckbox');
  sh.setAttribute('aria-checked', String(shuffled));
  sh.append(el('span', '', 'Shuffle the order'), shuffled ? icon('check') : el('span'));
  sh.addEventListener('click', () => { shuffled = !shuffled; drawSuMenu(); });
  ui.suMenu.append(sh);
}
ui.suPick.addEventListener('click', () => { if (openMenu(ui.suMenu, ui.su, 'left')) drawSuMenu(); });
// The red button leaves at once; the host's ends the meeting for everyone.
ui.wayOut.addEventListener('click', () => { closeMenus(); void shared.leave().catch(() => undefined); });
// Lobby's tooltip for the header's icon buttons: after a moment of pointing (at once when moving from one to the
// other), under the icon, kept inside the window.
const hint = $('.hint');
let hintOn: HTMLElement | null = null, hintWait = 0, hintGone = 0;
function showHint(b: HTMLElement) {
  hintOn = b;
  hint.textContent = b.dataset.hint ?? '';
  hint.hidden = false;
  const r = b.getBoundingClientRect(), w = hint.offsetWidth;
  hint.style.left = `${Math.round(Math.min(innerWidth - w - 8, Math.max(8, r.left + r.width / 2 - w / 2)))}px`;
  hint.style.top = `${Math.round(r.bottom + 6)}px`;
}
function hideHint() { clearTimeout(hintWait); hintOn = null; hint.hidden = true; hintGone = Date.now(); }
for (const b of document.querySelectorAll<HTMLElement>('[data-hint]')) {
  b.addEventListener('pointerenter', () => { clearTimeout(hintWait); hintWait = window.setTimeout(() => showHint(b), Date.now() - hintGone < 300 ? 0 : 400); });
  b.addEventListener('pointerleave', hideHint);
  b.addEventListener('pointerdown', hideHint);
  b.addEventListener('focus', () => { if (b.matches(':focus-visible')) showHint(b); });
  b.addEventListener('blur', hideHint);
}
let copiedEnds = 0;
ui.copy.addEventListener('click', async () => {
  const r = await shared.copyInvitation().catch(() => ({ ok: false as const, reason: '' }));
  if (!r.ok) return toast(r.reason || 'Couldn’t copy the invitation.');
  // Copied: a check and "Copied" in the tooltip for a moment, then back.
  const use = ui.copy.querySelector('use')!;
  clearTimeout(copiedEnds);
  use.setAttribute('href', '#i-check');
  ui.copy.dataset.hint = 'Copied';
  ui.copy.setAttribute('aria-label', 'Meeting link copied');
  ui.copy.classList.remove('is-done'); void ui.copy.offsetWidth; ui.copy.classList.add('is-done');
  showHint(ui.copy);
  copiedEnds = window.setTimeout(() => {
    use.setAttribute('href', '#i-copy');
    ui.copy.dataset.hint = 'Copy meeting link';
    ui.copy.setAttribute('aria-label', 'Copy meeting link');
    ui.copy.classList.remove('is-done');
    if (hintOn === ui.copy) showHint(ui.copy); else hideHint();
  }, 1600);
});

// Hold to speak to the note taker: everything said while the button is down is for it, with no name needed, and it
// is taken when the button is let go. Holding also stops it talking. Space does the same from anywhere on the page.
// A short tap stops an answer being given; a press while it cannot listen says why.
const QUICK_MS = 300;
let holding = false;
let unmuted = false;
let hostOnly = false;   // muted, and heard by the host's Mac only, for a question
let unmuting = 0;
// The bars beside "Listening" follow the voice of whoever holds the button, read from their microphone each frame.
const bars = [...ui.hold.querySelectorAll<HTMLElement>('.eq i')];
let eqFrame = 0;
function eq() {
  cancelAnimationFrame(eqFrame);
  if (!holding) { for (const b of bars) b.style.removeProperty('--l'); return; }
  const levels = voice.bands(bars.length);
  bars.forEach((b, i) => b.style.setProperty('--l', Math.min(1, levels[i]! * 1.5).toFixed(2)));
  eqFrame = requestAnimationFrame(eq);
}
function holdTalk(on: boolean, cancel = false) {
  if (on === holding || (on && !canHold())) return;
  holding = on;
  if (on) {
    speaker.hush(); clearTimeout(mineEnds); mine = { said: '', live: '' }; showSaid(''); showAnswer(null);
    // Someone muted stays muted: once the press is plainly a hold, only the Mac that writes the call down hears them.
    // Where that can't be, they are unmuted for the question and muted again after it.
    clearTimeout(unmuting);
    unmuting = window.setTimeout(() => {
      if (!holding || !voice.state.quiet) return;
      if (voice.hearOnly(0)) hostOnly = true;   // the host is participant 0
      else { unmuted = true; setQuiet(false); }
    }, QUICK_MS);
  } else {
    clearTimeout(unmuting);
    if (hostOnly) { hostOnly = false; window.setTimeout(() => { if (!holding) voice.hearOnly(null); }, cancel ? 0 : EAR_TAIL_MS); }
    if (unmuted) { unmuted = false; window.setTimeout(() => { if (!holding) setQuiet(true); }, cancel ? 0 : EAR_TAIL_MS); }
    // Let go: the fade goes at once. Words already written become the question's bubble straight away; the question
    // the host makes of them takes its place when it comes (a question still being written down shows then).
    if (mine) {
      const words = `${mine.said} ${mine.live}`.trim();
      if (words && !cancel && !mine.why) showSaid(words);
      endMine(0);
    }
  }
  void send(cancel ? { t: 'talk', on, cancel } : { t: 'talk', on });
  eq();
  drawAsking();
  drawDock();
}
let pressed = 0;
function press() {
  if (pressed || !room) return;
  pressed = Date.now();
  if (canHold()) { holdTalk(true); return; }
  // It can't listen: it says why, in a line.
  clearTimeout(mineEnds);
  mine = { said: '', live: '', why: voice.state.on ? 'Your agent can’t hear right now.' : 'Your microphone is off.' };
  drawAsking();
}
function release() {
  if (!pressed) return;
  const quick = Date.now() - pressed < QUICK_MS;
  const could = holding;
  pressed = 0;
  holdTalk(false, quick);
  // A tap while it answers stops the answer.
  if (quick) stopAnswer();
  if (!could && mine) endMine(0);
}
ui.hold.addEventListener('pointerdown', (e) => { try { ui.hold.setPointerCapture(e.pointerId); } catch { /* not a pointer that can be held */ } press(); });
for (const end of ['pointerup', 'pointercancel', 'lostpointercapture', 'blur'] as const) ui.hold.addEventListener(end, release);
window.addEventListener('pagehide', () => holdTalk(false));

const typing = (t: EventTarget | null) => t instanceof HTMLElement && (t.matches('input, textarea, select') || t.isContentEditable);
addEventListener('keydown', (e) => {
  if (!now && e.key === 'Escape' && !e.metaKey && !e.ctrlKey && !e.altKey && closePast()) return;
  if (!now || e.metaKey || e.ctrlKey || e.altKey) return;
  if (e.key === 'Escape') {
    if (closeMenus()) return;
    if (!holding && stopAnswer()) return;
    if (typing(e.target)) return (e.target as HTMLElement).blur();
    if ((shownQ || saidQ) && !ui.asking.hidden && !mine) { showSaid(''); return showAnswer(null); }
    if (zoomed !== null) { zoomed = null; return draw(); }
    return;
  }
  if (typing(e.target)) return;
  // Space holds the ask button, also when a button in the dock has the focus (the last one clicked): that button is
  // let go of the focus, so Space (or M) neither presses it nor rings it.
  const dock = e.target instanceof HTMLButtonElement && e.target.closest('.docks');
  if (e.key === ' ' && (!(e.target instanceof HTMLButtonElement) || dock)) {
    e.preventDefault();
    if (dock) (e.target as HTMLElement).blur();
    if (!e.repeat) press();
  } else if ((e.key === 'm' || e.key === 'M') && !e.repeat) {
    if (dock) (e.target as HTMLElement).blur();
    setQuiet(!voice.state.quiet);
  }
});
addEventListener('keyup', (e) => {
  if (e.key !== ' ') return;
  if (e.target instanceof HTMLButtonElement && e.target.closest('.docks')) e.preventDefault();
  release();
});


// Asking the agent by typing, at the foot of the transcript: the question and its answer join the transcript.
const drawAsk = () => { ui.askSend.disabled = !ui.askText.value.trim() || !room; };
ui.askText.addEventListener('input', drawAsk);
// Lobby runs this page without form submission, so a form's submit never fires: Return and the button each call the
// sender themselves. Return sends, Shift-Return starts a new line (for both this field and Add a task).
const sends = new Map<HTMLFormElement, () => void>();
for (const f of [ui.askForm, ui.raise]) {
  f.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && !e.shiftKey && !e.isComposing && (e.target as Element).matches('textarea')) { e.preventDefault(); sends.get(f)?.(); }
  });
  f.querySelector('.ask-send')!.addEventListener('click', () => sends.get(f)?.());
}
// One send at a time from each field, so a double Return or a double click sends it once.
let askBusy = false, addBusy = false;
sends.set(ui.askForm, () => {
  const text = ui.askText.value.trim();
  if (!text || askBusy || ui.askSend.disabled) return;
  askBusy = true;
  void send({ t: 'q', text }).then((ok) => { askBusy = false; if (ok) { ui.askText.value = ''; drawAsk(); } });
});
drawAsk();

// The notes on the right: opened by whoever wants them, for themselves.
function showNotes(open: boolean, to = tab) {
  notesOpen = open;
  tab = to;
  drawNotes();
  drawAsking();
  fit();
  if (open && tab === 'transcript') ui.feed.scrollTop = ui.feed.scrollHeight;
}
ui.openNotes.addEventListener('click', () => showNotes(true));
ui.closeNotes.addEventListener('click', () => showNotes(false));
ui.seeSummary.addEventListener('click', () => showNotes(true, 'summary'));
ui.seg.addEventListener('click', (e) => {
  const t = (e.target as Element).closest<HTMLElement>('[data-tab]')?.dataset.tab;
  if (t === 'transcript' || t === 'summary' || t === 'tasks') showNotes(true, t);
});

// The host turns the notes on: the call is written down on their Mac from then on, and everyone sees that it is.
async function setNotes(on: boolean) {
  wantNotes = on;
  ui.notesNote.textContent = '';
  if (on && speech) {
    if (!voice.state.on) await joinVoice();
    else if (speechIs === 'off') await lobby.permissions?.request(['speech']).catch(() => false);
    await readSpeech();
  }
  syncScribe();
  // Off is said even when this page was not the one that turned it on (an earlier page of the host's did).
  if (!on && runs() && room?.scribe.on && !told) void send({ t: 'scribe', on: false, name: scribeName() });
  drawDock();
  drawNotes();
}
ui.cc.addEventListener('click', () => void setNotes(!(wantNotes || room?.scribe.on === true)));
ui.model.addEventListener('click', async () => {
  if (!speech) return;
  if (speechIs === 'off') {
    await lobby.permissions?.request(['speech']).catch(() => false);
    await readSpeech();
    return syncScribe();
  }
  // Lobby asks for a download only right after a click, so nothing may wait before this call. Its own sheet says what
  // it is and what it costs; the person may say no. Speech to text comes first; Agent voice is asked for by the next click.
  const voiceNext = speechIs === 'ready';
  const fetched = (voiceNext ? speech.prepareVoice() : speech.prepare()).catch(() => ({ ok: false as const, reason: 'Lobby could not fetch it.' }));
  if (voiceNext) voiceIs = 'downloading'; else speechIs = 'downloading';
  ui.model.textContent = voiceNext ? 'Downloading Agent voice…' : 'Downloading Speech to text…';
  drawNotes();
  const watch = window.setInterval(() => void readSpeech(), 500);
  const r = await fetched;
  clearInterval(watch);
  await readSpeech();
  syncScribe();
  // "Not now" in Lobby's sheet is an answer, not a problem: the button stays for when they want it.
  if (!r.ok && r.reason !== 'Not downloaded.') ui.notesNote.textContent = r.reason;
});
// One copy icon under the tabs, for the open tab: the transcript, the summary as written, or the tasks. Hidden when
// the tab has nothing in it. Copied, it shows a check for a moment, then the copy icon again.
function tabText(): string {
  // The transcript: what was said, and the questions typed or asked aloud with their answers, in the order they came.
  if (tab === 'transcript') return transcriptCopy();
  if (tab === 'summary') return summary?.text && summary.text.trim() !== NOTHING ? summary.text.trim() : '';
  const items = room?.items ?? [];
  return items.map((i) => `- ${i.text}`).join('\n');
}
// Whether the open tab has anything to copy, read from what it holds rather than from the screen.
function tabHas(): boolean {
  if (tab === 'transcript') return said.size > 0 || asked.size > 0;
  if (tab === 'summary') return !!summary?.text && summary.text.trim() !== NOTHING;
  return (room?.items.length ?? 0) > 0;
}
function transcriptCopy(): string {
  type Entry = { at: number; line?: Line; note?: Note };
  const all: Entry[] = [...[...said.values()].map((l) => ({ at: l.at, line: l })), ...[...asked.values()].map((n) => ({ at: n.at, note: n }))]
    .sort((a, b) => a.at - b.at);
  const out: string[] = [];
  let run: Line[] = [];
  const flush = () => { if (run.length) out.push(transcriptText(run)); run = []; };
  for (const e of all) {
    if (e.line) { run.push(e.line); continue; }
    flush();
    const n = e.note!;
    out.push(`${n.fromName} asked: ${n.text}${n.answer ? `\n${NAME}: ${n.answer}` : ''}`);
  }
  flush();
  return out.join('\n\n');
}
function drawTabCopy() {
  ui.tabCopy.hidden = !tabHas();
  // The check belongs to the tab that was copied: another tab shows its own copy icon at once.
  if (tabCopied && copiedTab === tab) return;
  if (tabCopied) {
    clearTimeout(tabCopied);
    tabCopied = 0;
    ui.tabCopy.querySelector('use')!.setAttribute('href', '#i-copy');
    ui.tabCopy.classList.remove('is-done');
  }
  const label = `Copy ${tab}`;
  ui.tabCopy.setAttribute('aria-label', label);
  tip(ui.tabCopy, label);
}
ui.tabCopy.addEventListener('click', async () => {
  const t = tab;
  const ok = await copy(tabText());
  copiedTab = t;
  if (!ok) toast('Couldn’t copy. Try again.');
  const use = ui.tabCopy.querySelector('use')!;
  clearTimeout(tabCopied);
  use.setAttribute('href', ok ? '#i-check' : '#i-copy');
  const said_ = ok ? 'Copied' : 'Couldn’t copy';
  ui.tabCopy.setAttribute('aria-label', said_);
  tip(ui.tabCopy, said_);
  ui.tabCopy.classList.remove('is-done'); void ui.tabCopy.offsetWidth; ui.tabCopy.classList.toggle('is-done', ok);
  tabCopied = window.setTimeout(() => {
    tabCopied = 0;
    use.setAttribute('href', '#i-copy');
    ui.tabCopy.classList.remove('is-done');
    drawTabCopy();
  }, 1500);
});

// The panel's left edge: dragged, or moved with the arrow keys, it sets the panel's width, kept on this Mac.
const INSP_MIN = 280, INSP_MAX = 640, INSP_KEY = 'standup-room.notes-width';
function setInspWidth(w: number, keep = true) {
  const px = Math.round(Math.min(INSP_MAX, Math.max(INSP_MIN, w)));
  ui.insp.style.setProperty('--insp-w', `${px}px`);
  ui.grip.setAttribute('aria-valuenow', String(px));
  if (keep) { try { localStorage.setItem(INSP_KEY, String(px)); } catch { /* not kept: fine */ } }
}
{
  ui.grip.setAttribute('aria-valuemin', String(INSP_MIN));
  ui.grip.setAttribute('aria-valuemax', String(INSP_MAX));
  let kept = NaN;
  try { kept = Number(localStorage.getItem(INSP_KEY)); } catch { /* none */ }
  setInspWidth(kept >= INSP_MIN ? kept : 340, false);
}
ui.grip.addEventListener('pointerdown', (e) => {
  e.preventDefault();
  const startX = e.clientX, startW = ui.insp.getBoundingClientRect().width;
  ui.grip.setPointerCapture(e.pointerId);
  ui.grip.classList.add('is-dragging');
  document.body.classList.add('is-resizing');
  const move = (m: PointerEvent) => setInspWidth(startW + (startX - m.clientX), false);
  const up = (u: PointerEvent) => {
    ui.grip.removeEventListener('pointermove', move);
    ui.grip.removeEventListener('pointerup', up);
    ui.grip.removeEventListener('pointercancel', up);
    ui.grip.classList.remove('is-dragging');
    document.body.classList.remove('is-resizing');
    setInspWidth(startW + (startX - u.clientX));
  };
  ui.grip.addEventListener('pointermove', move);
  ui.grip.addEventListener('pointerup', up);
  ui.grip.addEventListener('pointercancel', up);
});
ui.grip.addEventListener('keydown', (e) => {
  const w = ui.insp.getBoundingClientRect().width;
  if (e.key === 'ArrowLeft') { e.preventDefault(); setInspWidth(w + 16); }
  if (e.key === 'ArrowRight') { e.preventDefault(); setInspWidth(w - 16); }
});
// A double-click puts it back to 340px.
ui.grip.addEventListener('dblclick', () => setInspWidth(340));

sends.set(ui.raise, () => {
  const text = ui.raiseText.value.trim();
  if (!text || addBusy) return;
  addBusy = true;
  void send({ t: 'item', kind: 'task', text, to: null }).then((ok) => { addBusy = false; if (ok) { ui.raiseText.value = ''; drawAdd(); } });
});
const drawAdd = () => { ui.raise.querySelector<HTMLButtonElement>('.add')!.disabled = !ui.raiseText.value.trim(); };
ui.raiseText.addEventListener('input', drawAdd);
drawAdd();

// --- start ----------------------------------------------------------------------------------------------------

void surfaced.then(draw);
void surfaced.then(() => unseen ? draw() : shared.current().then(onSession, () => draw()));
// Closing the page (its tab) leaves the session, as the red button does, and the host's ends it for everyone. A reload
// does this too, so host.js waits a few seconds for the page to ask for the room again before it lets anyone go.
// Lobby runs a closing tab's unload handlers only when the page has one, so beforeunload says it as well as pagehide;
// it never asks to stay. Saying it twice is harmless.
const bye = () => { if (now) void shared.send({ t: 'bye' } as never).catch(() => undefined); };
addEventListener('beforeunload', bye);
addEventListener('pagehide', bye);
void drawPast();
void drawKeep();
startNext();
draw();

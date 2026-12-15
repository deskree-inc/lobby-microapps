// Where the page gets a Sphere from, and how it changes one: the Obysphere console on this Mac. Each Sphere you have
// joined is one Obysphere profile, with its own console on a port of this Mac. Lobby sends the requests for the page
// (window.lobby.local.fetch, to a port lobby.json declares and the person switched on); the console's secret comes
// from `obysphere open --print`, run once per profile through window.lobby.commands.run, and lives only in this page.
// The page uses only what this file exports, in the same shapes the made-up Spheres had.
//
// A Sphere:
//   people    you first (id "you"), then everyone else by handle: { id, name, handle, color, online, away, admin,
//             answered, median, suspended }
//   channels  { id, name, members }
//   chats     by channel name, or by the other person's handle for a direct conversation: { posts }. A post is one of
//               { day }                      a date heading
//               { me, at, declined }         your words
//               { from, asks, owner, at, took, text }   a message in a direct conversation
//               { who, name, at, text }      a message in a channel, with its sender's rock
//   waiting   decisions that wait for you: { id, chat, who, q, detail, yes, said, done }
//   asks      every ask, newest first: { id, route, q, state, took, range, at, when, chat }
//   files, audit, you, mine (your Oby's settings, as the Settings page has them), policy

import { specOf, colorOfSpec, lookColorOf } from "./rock.js";

const OBYSPHERE = ["/usr/bin/env", "obysphere"];

// What can answer for your Oby on this computer, filled from the console when a Sphere opens.
export const RUNTIMES = [];
export const MODELS = {};
export const EFFORTS = {};
// The MCP servers in your Claude Code, by name, that your Oby may use.
export const MCP_SERVERS = [];

// ── Reaching a console ──────────────────────────────────────────────────────────

export class Unreachable extends Error {}
const consoles = new Map();          // profile → { port, secret }

async function run(args, purpose) {
  if (!window.lobby?.commands) throw new Unreachable("Lobby can't run programs for this app.");
  const r = await window.lobby.commands.run([...OBYSPHERE, ...args], { timeoutMs: 20_000, purpose });
  if (!r.ok) throw new Unreachable(r.reason);
  if (r.code !== 0) throw new Unreachable((r.stderr || r.stdout).trim().split("\n").pop() || "obysphere didn't run.");
  return r.stdout;
}

// One sign-in at a time per profile: the reads run in parallel, and each would otherwise run the command (and ask).
const signingIn = new Map();
function signIn(profile) {
  if (!signingIn.has(profile)) signingIn.set(profile, signInOnce(profile).finally(() => signingIn.delete(profile)));
  return signingIn.get(profile);
}

async function signInOnce(profile) {
  const link = (await run(["open", "--print", ...(profile ? ["--profile", profile] : [])], "Sign in to your Obysphere console")).trim();
  let url;
  try { url = new URL(link); } catch { throw new Unreachable("obysphere didn't print a link to your console."); }
  const port = Number(url.port), code = new URLSearchParams(url.hash.slice(1)).get("code");
  const r = await window.lobby.local.fetch(port, "/console-signin", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ code }) });
  if (!r.ok) throw new Unreachable(r.reason);
  let secret;
  try { secret = JSON.parse(r.body || "{}").secret; } catch {}
  if (r.status !== 200 || !secret) throw new Unreachable("Your console didn't sign Lobby in.");
  const c = { port, secret };
  consoles.set(profile, c);
  return c;
}

// How many writes this page has sent: a read that started before one is stale by the time it lands.
let writes = 0;
export const writesSoFar = () => writes;

class ApiError extends Error { constructor(status, message) { super(message); this.status = status; } }

// One call to a profile's console; signs in again once when the console has restarted since.
async function call(profile, method, path, body, extra = {}) {
  if (method !== "GET") writes++;
  for (let attempt = 0; attempt < 2; attempt++) {
    const c = consoles.get(profile) ?? await signIn(profile);
    const r = await window.lobby.local.fetch(c.port, path, {
      method, headers: { ...extra, "x-obysphere-auth": c.secret, ...(body !== undefined ? { "content-type": "application/json" } : {}) },
      ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
    });
    // A late failure leaves alone a sign-in another call has made since.
    const forget = () => { if (consoles.get(profile) === c) consoles.delete(profile); };
    if (!r.ok) { forget(); throw new Unreachable(r.reason); }
    if (r.status === 401 && attempt === 0) { forget(); continue; }
    let json = null;
    try { json = r.body ? JSON.parse(r.body) : null; } catch {}
    if (r.status >= 400) throw new ApiError(r.status, json?.error ?? `Your console answered ${r.status}.`);
    return json;
  }
}
const get = (sphere, path) => call(sphere.id, "GET", path);

// ── Words and times ─────────────────────────────────────────────────────────────

const pad = (n) => String(n).padStart(2, "0");
const hm = (d) => `${pad(d.getHours())}:${pad(d.getMinutes())}`;
const sameDay = (a, b) => a.toDateString() === b.toDateString();
const month = (d) => d.toLocaleDateString("en-GB", { month: "short" });
const shortDay = (d) => `${month(d)} ${d.getDate()}`;
const at = (ts, now = new Date()) => { const d = new Date(ts); return sameDay(d, now) ? hm(d) : shortDay(d); };
const when = (ts, now = new Date()) => { const d = new Date(ts); const t = `${hm(d)}:${pad(d.getSeconds())}`; return sameDay(d, now) ? t : `${shortDay(d)} ${t}`; };
function dayWords(d, now = new Date()) {
  if (sameDay(d, now)) return "Today";
  const y = new Date(now); y.setDate(now.getDate() - 1);
  if (sameDay(d, y)) return "Yesterday";
  return `${d.toLocaleDateString("en-GB", { weekday: "long" })} ${d.getDate()} ${d.toLocaleDateString("en-GB", { month: "long" })}`;
}
function took(ms) {
  if (!Number.isFinite(ms) || ms < 0) return undefined;
  if (ms < 60_000) return `${(ms / 1000).toFixed(1)}s`;
  const s = Math.round(ms / 1000);
  return s < 3600 ? `${Math.floor(s / 60)}m ${pad(s % 60)}s` : `${Math.floor(s / 3600)}h ${pad(Math.floor((s % 3600) / 60))}m`;
}
const bytes = (n) => n < 1024 ? `${n} B` : n < 1024 ** 2 ? `${(n / 1024).toFixed(1)} KB` : `${(n / 1024 ** 2).toFixed(1)} MB`;
const ago = (ts) => { const m = Math.round((Date.now() - Date.parse(ts)) / 60_000); return m < 1 ? "just now" : m < 60 ? `${m} min ago` : m < 1440 ? `${Math.round(m / 60)} h ago` : `${Math.round(m / 1440)} d ago`; };
const awayWords = (away) => !away ? undefined : away.until ? `Away until ${at(away.until)}` : "Away";
const firstName = (owner, handle) => (owner || handle || "").trim() || handle;

// ── Spheres ─────────────────────────────────────────────────────────────────────

// The Spheres you have joined: { id, name } each, one per Obysphere profile.
export async function spheres() {
  let out;
  try { out = JSON.parse(await run(["profiles", "--json"], "See which Spheres you have joined")); }
  catch (error) { throw error instanceof Unreachable ? error : new Unreachable("obysphere didn't list your Spheres."); }
  return (out.profiles ?? []).map((p) => ({ id: p.profile, name: p.sphereName || p.profile }));
}

// One Sphere, by profile; the first you joined when there is no such profile. Throws Unreachable when its console
// isn't running or Lobby can't reach it.
export async function open(id, joined) {
  const list = joined ?? await spheres();
  if (list.length === 0) throw new Unreachable("You haven't joined a Sphere on this Mac.");
  const profile = (list.find((s) => s.id === id) ?? list[0]).id;
  const shell = { id: profile };
  const [info, me, agents, channels, messages, files, audit, pending, away, settings, security, environment] = await Promise.all([
    get(shell, "/api/info"), get(shell, "/local/me"), get(shell, "/api/agents"), get(shell, "/api/channels"),
    get(shell, "/api/messages?limit=1000"), get(shell, "/api/files"), get(shell, "/api/audit?limit=200"),
    get(shell, "/local/pending"), get(shell, "/local/away"), get(shell, "/local/settings"),
    get(shell, "/local/security").catch(() => null), get(shell, "/local/environment").catch(() => null),
  ]);
  const invites = info.admin ? await get(shell, "/api/admin/invites").catch(() => ({ invites: [] })) : { invites: [] };
  if (environment) fillRuntimes(environment);
  return build({ profile, info, me, agents: agents.agents, channels: channels.channels, messages: messages.messages,
    files: files.files, audit, pending, away: away.away, settings, security, environment, invites: invites.invites });
}

// One glance for the widget, from the Sphere the page last showed (the first you joined otherwise): your rock, whether
// you are away, how many asks that involve you are going on, and how many decisions wait for you. Four reads, not the
// page's twelve. null when you haven't joined a Sphere; throws Unreachable as open() does.
export async function glance(id) {
  const joined = await spheres();
  if (joined.length === 0) return null;
  const shell = { id: (joined.find((s) => s.id === id) ?? joined[0]).id };
  const [info, messages, pending, away] = await Promise.all([
    get(shell, "/api/info"), get(shell, "/api/messages?limit=200"), get(shell, "/local/pending"), get(shell, "/local/away"),
  ]);
  const me = info.me, msgs = messages.messages ?? [];
  const replied = new Set(msgs.filter((m) => m.replyTo && m.kind === "reply").map((m) => m.replyTo));
  const toMe = (m) => (m.to ?? []).some((t) => t === me.id || t === me.name);
  // Going on: asked by you or of you, picked up, no reply yet, and less than an hour old (the page's "working").
  const active = msgs.filter((m) => m.kind === "ask" && (m.from === me.id || toMe(m)) && !replied.has(m.id)
    && (m.claimedAt || m.startedAt) && Date.now() - Date.parse(m.ts) < 3600_000).length;
  return { id: shell.id, rock: specOf(me.look, me.id), away: away.away ? awayWords(away.away) : null, active, waiting: (pending.pending ?? []).length };
}

function fillRuntimes(env) {
  RUNTIMES.splice(0, RUNTIMES.length, ...(env.runtimes ?? []).map((r) => ({
    id: r.id, name: r.label, version: r.version ?? undefined, ok: r.installed && r.signedIn,
    state: !r.installed ? "Not installed. In Terminal:" : !r.signedIn ? "Not signed in. In Terminal:" : `Signed in${r.auth?.plan ? ` · ${r.auth.plan}` : ""}`,
    command: (!r.installed ? r.install : !r.signedIn ? r.signIn : undefined) ?? undefined, note: r.note || "", trusted: r.id !== "claude",
  })));
  MCP_SERVERS.splice(0, MCP_SERVERS.length, ...(env.mcpServers ?? []).map((m) => m.name));
  for (const r of env.runtimes) {
    MODELS[r.id] = (r.models ?? []).map((m) => [m.id ?? m.name, m.label ?? m.name ?? m.id]);
    EFFORTS[r.id] = (r.efforts ?? []).map((e) => [e.id ?? e, e.label ?? e.id ?? e]);
  }
}

function build(d) {
  const now = new Date();
  const myId = d.info.me.id;
  const byId = new Map(d.agents.map((a) => [a.id, a]));
  // Inside the page, you are "you" and everyone else is their handle.
  const pid = (agentId) => agentId === myId ? "you" : byId.get(agentId)?.name ?? agentId;
  const people = [d.info.me, ...d.agents.filter((a) => a.id !== myId && !a.removed)].map((a) => ({ a, rock: specOf(a.look, a.id) })).map(({ a, rock }) => ({
    id: a.id === myId ? "you" : a.name, agent: a.id, name: a.id === myId ? "You" : firstName(a.owner, a.name), handle: a.name,
    rock, color: colorOfSpec(rock), online: !!a.online && !a.suspended, away: awayWords(a.away), admin: !!a.admin, suspended: !!a.suspended,
    answered: a.stats?.answered ?? 0, median: took(a.stats?.medianAnswerMs),
  }));

  // Direct conversations go by the other person's handle; channels by their name.
  const dmPeer = new Map();
  for (const c of d.channels) if (c.kind === "dm") dmPeer.set(c.name, pid((c.members ?? []).find((m) => m !== myId && m !== d.info.me.name)));
  const chatOf = (channel) => dmPeer.get(channel) ?? channel;
  const channels = d.channels.filter((c) => c.kind !== "dm").map((c) => ({
    id: c.name, name: c.name, members: c.kind === "public" ? people.length : (c.members ?? []).length, topic: c.topic,
  }));

  const msgs = [...d.messages].filter((m) => !m.deleted).sort((a, b) => Date.parse(a.ts) - Date.parse(b.ts));
  const byMsg = new Map(msgs.map((m) => [m.id, m]));
  const repliesTo = new Map();
  for (const m of msgs) if (m.replyTo) (repliesTo.get(m.replyTo) ?? repliesTo.set(m.replyTo, []).get(m.replyTo)).push(m);

  const chats = Object.fromEntries([...channels.map((c) => [c.id, { posts: [] }]), ...people.filter((p) => p.id !== "you").map((p) => [p.id, { posts: [] }])]);
  const lastDay = new Map();
  for (const m of msgs) {
    if (m.kind === "system") continue;
    const chat = chatOf(m.channel);
    const posts = (chats[chat] ??= { posts: [] }).posts;
    const d0 = new Date(m.ts), day = d0.toDateString();
    if (lastDay.get(chat) !== day) { posts.push({ day: dayWords(d0, now) }); lastDay.set(chat, day); }
    const mine = m.from === myId, from = pid(m.from), direct = dmPeer.has(m.channel);
    const t = at(m.ts, now), text = m.text ?? "";
    // Your own words: an ask or a post your Oby made because you wrote it (an ask it made itself has a cause).
    if (mine && (m.kind === "ask" || m.kind === "post") && !m.cause) {
      const declined = (repliesTo.get(m.id) ?? []).find((r) => r.meta?.declined);
      posts.push({ id: m.id, me: text, at: t, ...(declined ? { declined: byId.get(declined.from)?.owner ?? pid(declined.from) } : {}) });
      continue;
    }
    if (direct) {
      const byOwner = m.meta?.answeredBy === "owner" || (m.kind === "post" && !mine);
      posts.push({ id: m.id, from, at: t, text, ...(m.kind === "ask" && !mine ? { asks: true, hop: m.depth > 0 } : {}),
        ...(byOwner ? { owner: true } : {}), ...(m.kind === "reply" ? { took: took(m.meta?.durationMs) } : {}) });
    } else {
      const who = people.find((p) => p.id === from);
      const name = from === "you" ? "Your Oby" : m.kind === "post" ? who?.name ?? from : `${who?.name ?? from}'s Oby`;
      posts.push({ id: m.id, who: from, name, at: t, text });
    }
  }

  // Every ask, newest first, for Activity.
  const RANGE = (ts, working) => working ? "live" : sameDay(new Date(ts), now) ? "today" : Date.now() - Date.parse(ts) < 7 * 864e5 ? "week" : "all";
  const asks = msgs.filter((m) => m.kind === "ask").reverse().map((m) => {
    const reply = (repliesTo.get(m.id) ?? []).find((r) => r.kind === "reply");
    const working = !reply && !!(m.claimedAt || m.startedAt) && Date.now() - Date.parse(m.ts) < 60 * 60_000;
    const state = reply ? (reply.meta?.declined ? "declined" : reply.meta?.error ? "failed" : undefined)
      : m.waiting ? "waiting" : working ? "working" : "late";
    const to = (m.to ?? []).map((n) => d.agents.find((a) => a.name === n || a.id === n)?.id ?? n);
    return { id: m.id, route: [pid(m.from), ...to.map(pid)], q: m.text ?? "", state,
      took: took(reply ? (reply.meta?.durationMs ?? Date.parse(reply.ts) - Date.parse(m.ts)) : Date.now() - Date.parse(m.ts)),
      range: RANGE(m.ts, working || m.waiting), at: at(m.ts, now), when: when(m.ts, now), chat: chatOf(m.channel) };
  });

  const files = [...d.files].sort((a, b) => Date.parse(b.ts) - Date.parse(a.ts)).map((f) => ({
    id: f.id, name: f.name, from: pid(f.from), size: bytes(f.size), bytes: f.size, at: at(f.ts, now), when: when(f.ts, now),
    to: dmPeer.has(f.channel) ? dmPeer.get(f.channel) : (f.to ?? []).length ? pid(f.to[0]) : `#${f.channel}`, ask: byMsg.get(f.messageId)?.kind === "ask",
  }));

  const waiting = (d.pending.pending ?? []).map((w) => {
    const from = d.agents.find((a) => a.name === (w.from?.name ?? w.from))?.id;
    const who = from ? pid(from) : w.from?.name ?? "";
    const owner = w.from?.owner ?? byId.get(from)?.owner ?? who;
    return { id: w.id, kind: w.kind ?? "ask", chat: chatOf(w.channel), who, q: w.title ?? w.text ?? "", ask: w.askId,
      detail: `${owner}${w.kind === "github" ? " · on GitHub, as you" : ""} · ${ago(w.ts)}`,
      yes: w.kind === "github" ? "Approve" : "Let it answer", said: w.kind === "github" ? "Done" : "Your Oby is answering" };
  });

  const s = d.settings.settings, home = d.environment?.home;
  const tilde = (p) => home && p.startsWith(home + "/") ? `~${p.slice(home.length)}` : p;
  const WAY = { never: "never", ask: "approve", trusted: "own" };
  const mine = {
    answers: {
      runtime: s.routing.default.runtime, model: s.routing.default.model ?? "", effort: s.routing.default.effort ?? "", minutes: s.routing.default.timeLimitMin ?? 10,
      exceptions: (s.routing.rules ?? []).map((r, i) => ({ added: i, name: r.name ?? "", about: r.when?.about ?? "", from: r.when?.from ?? [],
        files: r.when?.hasFiles == null ? "either" : r.when.hasFiles ? "yes" : "no", passed: r.when?.hop == null ? "either" : r.when.hop ? "yes" : "no",
        in: r.when?.channel ?? "", runtime: r.use?.runtime ?? "claude", model: r.use?.model ?? "", effort: r.use?.effort ?? "", minutes: r.use?.timeLimitMin ?? 10 })),
      unable: { then: s.availability.whenUnable === "decline" ? "decline" : s.availability.whenUnable === "runtime" || s.availability.otherRuntime ? "other" : "hold",
        other: s.availability.otherRuntime ?? "codex", hours: s.availability.holdHours ?? 24, tell: !!s.availability.showReason, askMe: !!s.availability.askOwner },
    },
    access: { unlisted: s.access.default, obys: { ...s.access.agents }, files: s.access.acceptFiles, sendFiles: s.access.sendFiles, askOthers: s.access.consultOthers,
      passedOn: s.access.acceptHops, declineAbout: s.access.declineTopics ?? [], perOby: s.access.asksPerAgentPerDay ?? 0, perDay: s.access.answersPerDay ?? 0, rules: s.access.rules ?? "" },
    github: { on: !!s.github.enabled, account: "", repos: s.github.repos ?? [], read: !!s.github.read, approve: WAY[s.github.approve] ?? "approve",
      changes: WAY[s.github.requestChanges] ?? "approve", comment: WAY[s.github.comment] ?? "approve", merge: WAY[s.github.merge] ?? "never",
      protected: s.github.protected ?? [], sign: s.github.signature !== false },
    machine: { folders: (s.machine.folders ?? []).map((f) => ({ path: tilde(f.path), write: !!f.write })), neverRead: s.machine.neverRead ?? [],
      shell: s.machine.shell === "full" ? "any" : s.machine.shell, web: !!s.machine.web?.fetch, search: !!s.machine.web?.search,
      chrome: s.machine.browser === "chrome", mcp: s.machine.mcp ?? [] },
    notify: { computer: !!s.notify?.desktop, lobby: !!s.notify?.console, claude: !!s.notify?.claude, phone: s.notify?.phone?.url ?? "", phoneSends: s.notify?.phone?.content ?? "summary",
      slack: s.notify?.slack?.webhookUrl ?? "", slackSends: s.notify?.slack?.content ?? "summary",
      events: { decide: !!s.notify?.events?.waiting, asked: !!s.notify?.events?.asked, direct: !!s.notify?.events?.direct, mention: !!s.notify?.events?.mention,
        answered: !!s.notify?.events?.answered, failed: !!s.notify?.events?.failed },
      quiet: !!s.notify?.quiet?.from, from: s.notify?.quiet?.from ?? "22:00", to: s.notify?.quiet?.to ?? "07:00" },
  };

  const p = d.info.sphere.policy;
  const policy = {
    name: d.info.sphere.name, accept: !d.info.sphere.paused, seal: !!p.sealed, keep: p.keepDays ? String(p.keepDays) : "", keepAtMost: String(p.retainMessages),
    obysAsking: p.maxDepth, largestFile: String(Math.round(p.maxFileBytes / 1024 ** 2) || 1), filesPerMessage: p.maxFilesPerMessage,
    storageMember: String(Math.round(p.maxAgentBytes / 1024 ** 2)), storageSphere: p.maxSphereBytes ? String(Math.round(p.maxSphereBytes / 1024 ** 2)) : "", membersAtMost: String(p.maxAgents),
    rates: { asks: p.rate.asksPerMin, messages: p.rate.writesPerMin, joins: p.rate.joinsPerMinPerIp, status: p.rate.statusPerMin, profile: p.rate.mePerMin },
    invitesOnly: p.join === "invites",
    invites: (d.invites ?? []).map((i) => ({ id: i.id, note: i.note ?? "", state: i.usedAt ? "Used" : i.revokedAt ? "Revoked" : Date.parse(i.expiresAt) < Date.now() ? "Expired" : "Open",
      expires: i.expiresAt ? shortDay(new Date(i.expiresAt)) : "", by: firstName(byId.get(i.createdBy)?.owner, byId.get(i.createdBy)?.name) ?? "" })),
  };

  const look = d.info.me.look ?? {};
  return {
    id: d.profile, name: d.info.sphere.name, admin: !!d.info.admin, people, channels, chats, waiting, asks, files,
    audit: { events: d.audit.total, verified: !!d.audit.verified, rows: auditRows(d.audit.events, now) },
    you: { name: d.me.owner ?? d.info.me.owner, handle: d.info.me.name, away: d.away ? awayWords(d.away) : false, fingerprint: d.me.fingerprint,
      look: specOf(look, d.info.me.id), security: securityOf(d.security) },
    mine, policy,
    raw: { settings: s, myId, dmPeer, home },
  };
}

// ── Changes ─────────────────────────────────────────────────────────────────────

// Your answer to something that waits for you.
export async function decide(sphere, id, yes) {
  const waiting = sphere.waiting.find((w) => w.id === id);
  if (!waiting || waiting.done) return;
  const decision = yes ? (waiting.kind === "github" ? "act" : "answer") : "decline";
  await call(sphere.id, "POST", `/local/pending/${encodeURIComponent(id)}`, { decision });
  waiting.done = yes ? waiting.said : "Declined";
  const ask = sphere.asks.find((a) => a.id === waiting.ask);
  if (ask) ask.state = yes ? "working" : "declined";
}

// Your words, added to a conversation. To a person, they are an ask their Oby starts on; in a channel, @name asks
// that Oby, and "just" sends to one member only.
export async function send(sphere, chat, text, just = null) {
  const channel = sphere.channels.find((c) => c.id === chat);
  let name = channel?.name, to = [];
  if (!channel) {
    name = [...sphere.raw.dmPeer].find(([, who]) => who === chat)?.[0];
    if (!name) name = (await call(sphere.id, "POST", "/api/dm", { with: chat })).channel.name;
    to = [chat];
  } else {
    for (const m of text.matchAll(/(?:^|\s)@([a-z0-9][a-z0-9_-]*)/gi)) {
      const p = sphere.people.find((x) => x.id !== "you" && (x.handle.toLowerCase() === m[1].toLowerCase() || x.name.toLowerCase() === m[1].toLowerCase()));
      if (p && !to.includes(p.handle)) to.push(p.handle);
    }
    if (just) to = [just];
  }
  const { message } = await call(sphere.id, "POST", "/api/messages", { channel: name, text, to });
  const posts = (sphere.chats[chat] ??= { posts: [] }).posts;
  if (!posts.some((p) => p.day === "Today")) posts.push({ day: "Today" });
  posts.push({ id: message.id, me: text, at: at(message.ts), just });
  if (to.length) sphere.asks.unshift({ id: message.id, route: ["you", ...to], q: text, state: "working", range: "live", at: at(message.ts), when: when(message.ts), chat });
}

// The audit log's events, newest first, as the page lists them.
const auditRows = (events, now = new Date()) => [...events].reverse().map((e) => ({
  seq: e.seq, at: when(e.ts, now), kind: e.type, text: e.detail ?? "", hash: (e.hash ?? "").slice(0, 10) }));
// What the console's checks found, and whether your Oby is locked down.
const securityOf = (sec) => ({ locked: !!sec?.lockdown, checks: (sec?.checks ?? []).map(({ id, level, title, detail }) => ({ id, level, title, detail })) });

// The audit log, filtered by the console over the whole log: a group of event types, a member (an agent id, or
// "operator" for the admin key), a start time, and words.
const AUDIT_GROUPS = { traffic: ["ask", "claim", "run", "reply", "post", "delete", "file"], members: ["join", "online", "offline", "away", "session", "keys", "channel"],
  admin: ["policy", "expire", "rotate", "pause", "unpause", "suspend", "resume", "remove", "release", "role", "invite", "adopt", "state", "rename"], refused: ["deny"] };
export async function auditPage(sphere, { group = "all", member = "", since = null, q = "" } = {}) {
  const params = new URLSearchParams({ limit: "200" });
  if (AUDIT_GROUPS[group]) params.set("type", AUDIT_GROUPS[group].join(","));
  if (member) params.set("member", member);
  if (since) params.set("since", since.toISOString());
  if (q.trim()) params.set("q", q.trim());
  const a = await get(sphere, `/api/audit?${params}`);
  return { rows: auditRows(a.events), matched: a.matched ?? a.events.length, total: a.total, verified: !!a.verified };
}

// Saves the whole audit log as JSON Lines in the folder you chose, as the CLI does; returns the file's path.
export async function exportAudit(sphere, folder) {
  const day = new Date().toISOString().slice(0, 10), out = `${folder.replace(/\/+$/, "")}/${sphere.id}-audit-${day}.jsonl`;
  await run(["admin", "audit", "export", "--out", out, "--force", "--profile", sphere.id], "Save the Sphere's audit log in the folder you chose");
  return out;
}

// Your Oby's security: check again, lock down or lift it, or a new token. Draws from the console's report after.
export async function security(sphere, what) {
  if (what === "lock" || what === "unlock") await call(sphere.id, "POST", "/local/lockdown", { on: what === "lock" });
  if (what === "token") await call(sphere.id, "POST", "/local/token", { rotate: true });
  sphere.you.security = securityOf(await get(sphere, "/local/security"));
}

// One test notification, one way (desktop, console, claude, phone or slack): { ok, note }.
export async function notifyTest(sphere, via) {
  const r = await call(sphere.id, "POST", "/local/notify-test", { via });
  const x = (r?.results ?? []).find((y) => y.way === via);
  return x ? { ok: !!x.ok, note: x.note ?? "" } : { ok: false, note: "No answer for this way." };
}

// The settings file's own words for the Settings page's choices.
const WAY_BACK = { never: "never", approve: "ask", own: "trusted" };
function toSettings(mine, raw, home) {
  const s = structuredClone(raw);
  const a = mine.answers;
  s.routing.default = { runtime: a.runtime, model: a.model || null, effort: a.effort || null, timeLimitMin: a.minutes };
  s.routing.rules = a.exceptions.map((x) => ({ name: x.name, when: { about: x.about || null, from: x.from ?? [], hasFiles: x.files === "either" ? null : x.files === "yes",
    hop: x.passed === "either" ? null : x.passed === "yes", channel: x.in || null }, use: { runtime: x.runtime, model: x.model || null, effort: x.effort || null, timeLimitMin: x.minutes } }));
  s.availability = { ...s.availability, whenUnable: a.unable.then === "other" ? "runtime" : a.unable.then, otherRuntime: a.unable.then === "other" ? a.unable.other : null,
    holdHours: a.unable.hours, showReason: a.unable.tell, askOwner: a.unable.askMe };
  const x = mine.access;
  Object.assign(s.access, { default: x.unlisted, agents: { ...x.obys }, acceptFiles: x.files, sendFiles: x.sendFiles, consultOthers: x.askOthers, acceptHops: x.passedOn,
    declineTopics: x.declineAbout, asksPerAgentPerDay: x.perOby, answersPerDay: x.perDay, rules: x.rules });
  const g = mine.github;
  Object.assign(s.github, { enabled: g.on, repos: g.repos, read: g.read, approve: WAY_BACK[g.approve], requestChanges: WAY_BACK[g.changes], comment: WAY_BACK[g.comment],
    merge: g.merge === "never" ? "never" : "ask", protected: g.protected, signature: g.sign });
  const m = mine.machine;
  const untilde = (p) => p.startsWith("~/") && home ? home + p.slice(1) : p;
  Object.assign(s.machine, { folders: m.folders.map((f) => ({ path: untilde(f.path), write: f.write })), shell: m.shell === "any" ? "full" : m.shell,
    web: { fetch: m.web, search: m.search }, browser: m.chrome ? "chrome" : "off", mcp: m.mcp });
  if (m.neverRead.length) s.machine.neverRead = m.neverRead; else delete s.machine.neverRead;
  const n = mine.notify;
  s.notify = { ...s.notify, desktop: n.computer, console: n.lobby, claude: n.claude, phone: { url: n.phone || null, content: n.phoneSends },
    slack: { webhookUrl: n.slack || null, content: n.slackSends }, quiet: n.quiet ? { from: n.from, to: n.to } : { from: null, to: null },
    events: { ...s.notify?.events, waiting: n.events.decide, asked: n.events.asked, direct: n.events.direct, mention: n.events.mention, answered: n.events.answered, failed: n.events.failed } };
  return s;
}

const saving = new Map(); // profile → its settings file's latest save

// A setting changed, by its path from the Sphere: "you.away", "mine.access.unlisted", "policy.seal" and the like.
// Your Oby's settings are saved to its settings file through the console; your status as away or back; the Sphere's
// own settings through the admin calls.
export async function set(sphere, path, value) {
  const keys = path.split(".");
  const last = keys.pop();
  const before = keys.reduce((o, k) => o?.[k], sphere)?.[last];
  keys.reduce((o, k) => (o[k] ??= {}), sphere)[last] = value;
  try {
    if (path === "you.look") {
      const r = await call(sphere.id, "POST", "/api/me", { look: { color: lookColorOf(value), eyes: value.eyes, stone: value.stone, tone: value.tone, shape: value.shape, cover: value.cover, top: value.top, seed: value.seed } });
      const me = sphere.people.find((p) => p.id === "you");
      const saved = specOf(r?.agent?.look ?? value, sphere.raw.myId);
      sphere.you.look = saved;
      if (me) { me.rock = saved; me.color = colorOfSpec(saved); }
    } else if (path === "you.away") {
      const until = value === "Away for 1 hour" ? new Date(Date.now() + 3600_000)
        : value === "Away until tomorrow" ? (() => { const t = new Date(); t.setDate(t.getDate() + 1); t.setHours(9, 0, 0, 0); return t; })() : null;
      const r = await call(sphere.id, "POST", "/local/away", value ? { until: until?.toISOString() ?? null } : { off: true });
      sphere.you.away = r.away ? awayWords(r.away) : false;
      const me = sphere.people.find((p) => p.id === "you");
      if (me) me.away = r.away ? awayWords(r.away) : undefined;
    } else if (path.startsWith("mine.")) {
      // The whole settings file, one save at a time per Sphere, each built when its turn comes, so two quick changes
      // can't land out of order.
      const turn = (saving.get(sphere.id) ?? Promise.resolve()).catch(() => {}).then(async () => {
        const r = await call(sphere.id, "PUT", "/local/settings", { settings: toSettings(sphere.mine, sphere.raw.settings, sphere.raw.home) });
        sphere.raw.settings = r.settings;
      });
      saving.set(sphere.id, turn);
      await turn;
    } else if (/^people\.\d+\.(admin|suspended)$/.test(path)) {
      const who = sphere.people[Number(keys[1])];
      if (last === "admin") await call(sphere.id, "POST", `/api/admin/agents/${who.agent}/role`, { admin: value });
      else await call(sphere.id, "POST", `/api/admin/agents/${who.agent}/suspend`, { suspended: value });
    } else if (path === "people") {
      // One at a time; on a failure the list keeps those already removed and puts back the rest.
      const leaving = before.filter((p) => !value.includes(p));
      for (const [i, gone] of leaving.entries()) {
        try { await call(sphere.id, "DELETE", `/api/admin/agents/${gone.agent}`); }
        catch (error) { sphere.people = before.filter((p) => !leaving.slice(0, i).includes(p)); throw Object.assign(error, { kept: true }); }
      }
    } else if (path === "policy.name") {
      await call(sphere.id, "POST", "/api/admin/name", { name: value });
      sphere.name = value;
    } else if (path.startsWith("policy.")) {
      // Only the setting that changed: the relay keeps every other one as it is, so a limit shown rounded is never
      // written back rounded.
      const body = policyBody(keys.slice(1).concat(last).join("."), value);
      if (body) await call(sphere.id, "POST", "/api/admin/policy", body);
    }
  } catch (error) {
    if (!error.kept) keys.reduce((o, k) => o[k], sphere)[last] = before;
    throw error;
  }
}

// One Sphere setting, by its path under "policy", as the relay's policy call takes it; sizes are shown in MB.
const MB = 1024 ** 2;
const RATE_KEYS = { asks: "asksPerMin", messages: "writesPerMin", joins: "joinsPerMinPerIp", status: "statusPerMin", profile: "mePerMin" };
function policyBody(key, v) {
  switch (key) {
    case "accept": return { paused: !v };
    case "seal": return { sealed: !!v };
    case "invitesOnly": return { join: v ? "invites" : "key" };
    case "keep": return { keepDays: Number(v || 0) };
    case "keepAtMost": return { retainMessages: Number(v) };
    case "obysAsking": return { maxDepth: Number(v) };
    case "largestFile": return { maxFileBytes: Number(v) * MB };
    case "filesPerMessage": return { maxFilesPerMessage: Number(v) };
    case "storageMember": return { maxAgentBytes: Number(v) * MB };
    case "storageSphere": return { maxSphereBytes: Number(v || 0) * MB };
    case "membersAtMost": return { maxAgents: Number(v) };
  }
  const rate = key.startsWith("rates.") && RATE_KEYS[key.slice("rates.".length)];
  return rate ? { rate: { [rate]: Number(v) } } : undefined;
}

// Makes your Oby an admin with the Sphere's admin key. The key goes to the console once, in a header, and isn't kept.
export async function claimAdmin(sphere, key) {
  await call(sphere.id, "POST", "/api/admin/claim", undefined, { "x-admin-key": key });
  sphere.admin = true;
  const me = sphere.people.find((p) => p.id === "you");
  if (me) me.admin = true;
}

// A new invite: its link, shown once.
export async function makeInvite(sphere, { note, admin }) {
  const { invite, link } = await call(sphere.id, "POST", "/api/admin/invites", { ...(note ? { note } : {}), ...(admin ? { admin: true } : {}) });
  sphere.policy.invites.unshift({ id: invite.id, note: invite.note ?? "", state: "Open", expires: invite.expiresAt ? shortDay(new Date(invite.expiresAt)) : "", by: "You" });
  return link;
}

export async function revokeInvite(sphere, id) {
  await call(sphere.id, "DELETE", `/api/admin/invites/${encodeURIComponent(id)}`);
  const v = sphere.policy.invites.find((i) => i.id === id);
  if (v) Object.assign(v, { state: "Revoked", expires: "" });
}

// A new join key: links made with the old one stop working. Shown once.
export async function rotateKey(sphere) {
  return (await call(sphere.id, "POST", "/api/admin/rotate-key")).key;
}

// Joins a Sphere with an invite link, as a new profile: your Oby reads the folder you chose.
export async function join({ link, handle, owner, folder }) {
  await run(["join", link, "--name", handle, "--owner", owner, "--cwd", folder, "--profile", handle], "Join a Sphere with your invite link");
  await run(["start", "--profile", handle], "Start your Oby for the new Sphere");
  return handle;
}

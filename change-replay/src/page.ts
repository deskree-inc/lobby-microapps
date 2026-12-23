// Change replay's page: the recent sessions on the left, and for the one picked, a timeline of what it changed (its
// commits with their files, then what is not committed yet), the totals, and a summary the person's agent writes.
// Every piece of text from git, Lobby or the agent goes on the page with textContent.
import { NOT_REPO, diffArgs, diffPurpose, lines, type Commit, type Pending } from "./git";
import {
  ago, asksOf, changesOf, clock, dayOf, folderName, hm, length, live, noteSeen, placeOf, plural, readFolder, readReads, readSeen, readSummaries, readViewed,
  run, saveAsk, saveSummary, sinceAway, spans, title, whatChanged, writeViewed, type Reads, type Seen, type Span, type Summary,
} from "./replay";

// The tool first, before anything waits, so it is registered even when the page is loaded unseen for a call.
document.modelContext.registerTool({ name: "what_changed", execute: (input) => whatChanged(input as { folder?: string; hours?: number }) });

const lobby = window.lobby;
const $ = <T extends HTMLElement>(s: string) => document.querySelector(s) as T;
const notice = $(".notice"), empty = $(".empty"), detail = $(".detail"), list = $(".sessions"), away = $(".away");
const readBtn = $<HTMLButtonElement>(".read"), sumBtn = $<HTMLButtonElement>(".summarize"), readAll = $<HTMLButtonElement>(".read-all");
const summaryBox = $(".summary"), summaryBody = $(".summary-body"), summaryWhen = $(".summary-when"), timeline = $(".timeline"), unread = $(".unread");
const asksBox = $(".asks"), follow = $(".follow"), askField = $<HTMLTextAreaElement>(".ask"), askGo = $<HTMLButtonElement>(".ask-go"), askEnd = $<HTMLButtonElement>(".ask-end");

let records: SessionRecord[] = [];
let projects: Project[] = [];
let sessionsOn = true;
let seen: Seen = {};
let reads: Reads = {};
let sums: Record<string, Summary> = {};
let since = 0;                         // when the person last looked, before this visit
let picked: string | undefined;        // the picked session's key
let reading = new Set<string>();       // folders being read
// The task writing a summary, or answering a question about one (ask).
let summarizing: { key: string; text: string; taskId?: string; ask?: string } | undefined;
// The last summary's session, which Lobby keeps open for questions (keep: true): its session's key, the id of its
// last turn, and when Lobby closes it, 10 minutes after that turn. One at a time.
let talk: { key: string; taskId: string; until: number } | undefined;
const KEPT_FOR = 10 * 60_000;
let watching = false;

function el<K extends keyof HTMLElementTagNameMap>(tag: K, cls = "", text = ""): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text) e.textContent = text;
  return e;
}
function button(text: string, cls: string, go: () => void) {
  const b = el("button", cls, text);
  b.type = "button";
  b.addEventListener("click", go);
  return b;
}

// A notice over the session, with buttons; unsay hides it.
function say(text: string, kind: "info" | "warning" | "danger" = "info", buttons: { text: string; go: () => void; primary?: boolean }[] = []) {
  notice.hidden = false;
  notice.className = `notice c-callout ${kind === "info" ? "" : kind}`;
  notice.replaceChildren(el("span", "grow", text), ...buttons.map((b) => button(b.text, `c-btn${b.primary ? " primary" : ""}`, b.go)));
}
const unsay = () => { notice.hidden = true; notice.replaceChildren(); };

// Asks for a permission the page needs, in Lobby's own dialog, then goes on with `again`.
function allow(text: string, perms: string[], again: () => void) {
  say(text, "warning", [
    { text: "Open settings", go: () => void lobby.openSettings() },
    { text: "Allow", primary: true, go: async () => { if (await lobby.permissions.request(perms).catch(() => false)) { unsay(); again(); } } },
  ]);
}

const all = () => spans(records, seen);
const current = () => all().find((s) => s.rec.key === picked);
const STATUS: Record<SessionStatus, string> = { running: "Running", waiting: "Waiting for you", idle: "Idle", finished: "Finished", stale: "Gone quiet" };
const HARNESS: Record<HarnessId, string> = { "claude-code": "Claude Code", codex: "Codex", cursor: "Cursor" };
const projectName = (cwd: string) => placeOf(cwd, projects)?.name ?? folderName(cwd);

// The sessions list: newest first, each with its project, when, and what it changed once read.
function drawList() {
  const spansNow = all();
  const awayList = sinceAway(spansNow, since);
  away.hidden = !awayList.length;
  away.textContent = awayList.length ? `${plural(awayList.length, "session")} ran while you were away.` : "";
  readAll.hidden = !sessionsOn || !spansNow.length;
  if (!sessionsOn) {
    list.replaceChildren(el("p", "side-empty", "Allow Change replay to see your agent sessions to list them."));
    return;
  }
  if (!spansNow.length) {
    list.replaceChildren(el("p", "side-empty", "No sessions in the last week. They appear here once an agent works with Lobby watching."));
    return;
  }
  let day = "";
  const rows: HTMLElement[] = [];
  for (const s of spansNow) {
    const d = new Date(s.rec.lastEventAt).toDateString();
    if (d !== day) {
      day = d;
      rows.push(el("div", "day", dayOf(s.rec.lastEventAt)));
    }
    const c = changesOf(s, reads);
    const row = el("button", `session${s.rec.key === picked ? " on" : ""}`);
    row.type = "button";
    row.setAttribute("role", "option");
    row.setAttribute("aria-selected", String(s.rec.key === picked));
    row.dataset.key = s.rec.key;
    const dot = el("span", `dot ${s.rec.status}`);
    dot.title = STATUS[s.rec.status];
    const text = el("span", "session-text");
    const top = el("span", "session-title");
    top.append(el("span", "session-name", title(s.rec)));
    if (since && s.rec.lastEventAt > since && !live(s.rec)) top.append(el("span", "c-tag accent", "New"));
    text.append(top, el("span", "session-sub", `${projectName(s.rec.cwd)} · ${hm(s.rec.lastEventAt)}`));
    const changed = reading.has(s.rec.cwd) ? "Reading…" : c.read?.problem === NOT_REPO ? "Not in a git repository" : c.read?.problem && !c.commits.length ? "Couldn't read its changes" : c.read ? (c.commits.length || c.pending.length ? `${plural(c.commits.length, "commit")} · ${plural(c.files, "file")}` : "No changes") : "";
    if (changed) text.append(el("span", "session-changes", changed));
    row.append(dot, text);
    row.addEventListener("click", () => void pick(s.rec.key, true));
    rows.push(row);
  }
  list.replaceChildren(...rows);
}

// The picked session: what it is, when it ran, its totals, its summary and its timeline.
function drawDetail() {
  const s = current();
  detail.hidden = !s;
  empty.hidden = !!s || !sessionsOn;
  if (!s) {
    empty.textContent = records.length ? "Pick a session on the left." : "Nothing to replay yet.";
    return;
  }
  const c = changesOf(s, reads);
  $(".s-title").textContent = title(s.rec);
  $(".s-meta").textContent = [projectName(s.rec.cwd), c.read?.branch, HARNESS[s.rec.harness], STATUS[s.rec.status]].filter(Boolean).join(" · ");
  $(".s-window").textContent = `${s.known ? "From" : "From no later than"} ${clock(s.start)} to ${live(s.rec) ? "now" : clock(s.rec.lastEventAt)} (${length((live(s.rec) ? Date.now() : s.rec.lastEventAt) - s.start)})`
    + (c.read ? ` · read ${ago(c.read.at)}` : "");
  const busy = reading.has(s.rec.cwd);
  readBtn.disabled = busy;
  readBtn.textContent = busy ? "Reading…" : c.read ? "Read again" : "Read changes";
  sumBtn.disabled = busy || !!summarizing || !c.read || (!c.commits.length && !c.pending.length);
  sumBtn.textContent = summarizing?.key === s.rec.key && summarizing.ask === undefined ? "Summarizing…" : sums[s.rec.key] ? "Summarize again" : "Summarize";
  const set = (cls: string, v: string) => { ($(`.tile.t-${cls} .n`)).textContent = c.read ? v : "–"; };
  set("commits", String(c.commits.length));
  set("files", String(c.files));
  set("add", `+${c.add}`);
  set("del", `−${c.del}`);
  drawSummary(s);
  unread.hidden = !!c.read;
  unread.textContent = c.read ? "" : "Press Read changes to read this folder's git history. Lobby asks before git runs.";
  timeline.replaceChildren();
  if (!c.read) return;
  if (c.read.problem) timeline.append(item("problem", undefined, c.read.problem));
  timeline.append(item("edge", s.start, s.known ? "Session started" : "Earliest this session can have started"));
  for (const commit of c.commits) timeline.append(commitItem(commit));
  if (!c.commits.length && !c.read.problem) timeline.append(item("quiet", undefined, "No commits while this session ran."));
  if (c.pending.length) timeline.append(pendingItem(c.pending, c.read.at));
  timeline.append(item("edge", live(s.rec) ? "now" : s.rec.lastEventAt, live(s.rec) ? `${STATUS[s.rec.status]} now` : "Last activity"));
}

// The time beside an event: its day above it when not today, "now" while it runs, or nothing.
function when(t: number | "now" | undefined) {
  const box = el("span", "ev-when");
  if (t === "now") box.append(el("span", "", "now"));
  else if (t !== undefined) {
    const day = dayOf(t);
    if (day !== "Today") box.append(el("span", "ev-day", day));
    box.append(el("span", "", hm(t)));
  }
  return box;
}
function item(kind: string, t: number | "now" | undefined, text: string) {
  const li = el("li", `ev ${kind}`);
  li.append(when(t), el("span", "ev-dot"), el("div", "ev-body", text));
  return li;
}

// A commit: its subject, short hash and line counts, and its files folded under it.
function commitItem(c: Commit) {
  const li = el("li", "ev commit");
  const body = el("div", "ev-body");
  const head = el("div", "ev-head");
  const t = lines(c.files);
  head.append(el("span", "ev-subject", c.subject || "(no message)"), el("code", "hash", c.hash.slice(0, 7)));
  const meta = el("div", "ev-meta");
  meta.append(el("span", "", plural(c.files.length, "file")), el("span", "plus", `+${t.add}`), el("span", "minus", `−${t.del}`));
  body.append(head, meta);
  if (c.files.length) body.append(files(c.files.map((f) => ({ path: f.path, right: f.add === null ? "binary" : `+${f.add} −${f.del}` })), c.files.length > 6));
  li.append(when(c.at), el("span", "ev-dot"), body);
  return li;
}

const PENDING: Record<Pending["state"], string> = { modified: "modified", added: "added", deleted: "deleted", renamed: "renamed", untracked: "new", conflict: "conflict" };
function pendingItem(pending: Pending[], at: number) {
  const li = el("li", "ev pending");
  const body = el("div", "ev-body");
  const head = el("div", "ev-head");
  head.append(el("span", "ev-subject", "Not committed yet"));
  body.append(head, el("div", "ev-meta", `${plural(pending.length, "file")} in the folder as of ${clock(at)}, by this session or after it`));
  body.append(files(pending.map((p) => ({ path: p.from ? `${p.from} → ${p.path}` : p.path, right: PENDING[p.state], cls: p.state })), pending.length > 6));
  li.append(when(undefined), el("span", "ev-dot"), body);
  return li;
}

// A list of files, folded when long.
function files(rows: { path: string; right: string; cls?: string }[], fold: boolean) {
  const wrap = el(fold ? "details" : "div", "files");
  if (fold) wrap.append(el("summary", "", `Show ${plural(rows.length, "file")}`));
  const ul = el("ul", "file-list");
  for (const r of rows.slice(0, 200)) {
    const li = el("li", "file");
    li.append(el("span", "file-path", r.path), el("span", `file-right ${r.cls ?? ""}`, r.right));
    ul.append(li);
  }
  if (rows.length > 200) ul.append(el("li", "file more", `and ${rows.length - 200} more`));
  wrap.append(ul);
  return wrap;
}

// The summary: one line, then "- " points, then "Check:", each drawn as its own line.
function drawSummary(s: Span) {
  drawAsks(s);
  const live = summarizing?.key === s.rec.key && summarizing.ask === undefined ? summarizing.text : undefined;
  const saved = sums[s.rec.key];
  const text = live ?? saved?.text;
  summaryBox.hidden = text === undefined;
  if (text === undefined) return;
  summaryWhen.textContent = live !== undefined ? "writing…" : saved ? `written ${ago(saved.at)}` : "";
  const out: HTMLElement[] = [];
  let ul: HTMLUListElement | undefined;
  for (const raw of text.split("\n")) {
    const line = raw.trim();
    if (!line) { ul = undefined; continue; }
    const m = /^[-*•]\s+(.*)$/.exec(line);
    if (m) {
      if (!ul) { ul = el("ul", "points"); out.push(ul); }
      ul.append(el("li", "", m[1].replace(/\*\*/g, "")));
    } else {
      ul = undefined;
      out.push(el("p", /^check:/i.test(line) ? "check" : "", line.replace(/\*\*/g, "")));
    }
  }
  summaryBody.replaceChildren(...out);
}

// The questions asked about the summary, each with its answer (the one being written last), and the box to ask.
function drawAsks(s: Span) {
  const asking = summarizing?.key === s.rec.key && summarizing.ask !== undefined ? summarizing : undefined;
  const asks = [...asksOf(sums[s.rec.key]), ...(asking ? [{ q: asking.ask!, a: asking.text || "…" }] : [])];
  asksBox.replaceChildren(...asks.flatMap((x) => [el("p", "ask-q", x.q), el("p", "ask-a", x.a)]));
  if (talk && Date.now() > talk.until) talk = undefined;
  follow.hidden = talk?.key !== s.rec.key || !talk.taskId || !!summarizing;
}

function draw() {
  drawList();
  drawDetail();
}

async function pick(key: string, clicked: boolean) {
  picked = key;
  draw();
  const s = current();
  // A click on a session never read reads it: Lobby asks first, so only on the person's click.
  if (clicked && s && !reads[s.rec.cwd]) await read(s.rec.cwd);
}

// Reads one folder; a refusal says why, a command switched off offers Lobby's dialog to allow it.
async function read(folder: string): Promise<boolean> {
  if (reading.has(folder)) return false;
  reading.add(folder);
  unsay();
  draw();
  const out = await readFolder(folder, projectName(folder));
  reading.delete(folder);
  reads = await readReads();
  draw();
  if (out.ok) return true;
  if (out.off) allow("Change replay runs git to read what your sessions changed, and Lobby has commands switched off for it.", ["commands"], () => void read(folder));
  else if (!out.declined) say(out.reason, "danger");
  return false;
}

// Read all: each folder of the listed sessions, one after another, until one is declined or refused.
readAll.addEventListener("click", async () => {
  readAll.disabled = true;
  const folders = [...new Set(all().map((s) => s.rec.cwd))].slice(0, 20);
  for (const f of folders) if (!(await read(f))) break;
  readAll.disabled = false;
});
readBtn.addEventListener("click", () => { const s = current(); if (s) void read(s.rec.cwd); });

// Summarize: the session's diff (Lobby asks first), then a read-only task on the person's agent that reads the
// project. Commit subjects, file names, the diff and the title are other people's words, so they go in data.
sumBtn.addEventListener("click", () => void summarize());
async function summarize() {
  const s = current();
  if (!s || summarizing) return;
  const c = changesOf(s, reads);
  const place = placeOf(s.rec.cwd, projects);
  if (!place) { say("Lobby's project list doesn't have this session's folder, so your agent can't read it. It appears there once an agent works in it with Lobby watching.", "warning"); return; }
  const key = s.rec.key;
  endTalk();
  summarizing = { key, text: "" };
  unsay();
  draw();
  let diff = "";
  const base = c.commits.length ? `${c.commits[0].hash}^` : "HEAD";
  const to = s.latest ? undefined : c.commits.at(-1)?.hash;
  if (c.commits.length || s.latest) {
    const r = await run(diffArgs(s.rec.cwd, base, to), diffPurpose(projectName(s.rec.cwd)));
    if (r.ok && r.code === 0) diff = r.stdout;
    else if (!r.ok && r.off) { summarizing = undefined; draw(); allow("Change replay runs git to read the session's diff, and Lobby has commands switched off for it.", ["commands"], () => void summarize()); return; }
  }
  let message = 0;
  // keep: Lobby keeps the session open after the summary, so the person can ask about it (see Asking about it).
  const started = await lobby.agent.run({ prompt: prompt(s.rec.cwd, place.folder), data: data(s, c.commits, c.pending, diff), project: place.folder, keep: true }, (e) => {
    if (!summarizing || summarizing.key !== key) return;
    if (e.type === "text") {
      // Only the highest-numbered message is the answer; what came before is the agent on its way.
      const n = e.message ?? 0;
      if (n > message) { message = n; summarizing.text = ""; }
      if (n === message) summarizing.text += e.text;
      draw();
    } else {
      const text = summarizing.text.trim(), taskId = summarizing.taskId;
      summarizing = undefined;
      if (e.outcome === "completed" && text) void saveSummary(key, text).then(async () => {
        // (the done event can come before run's answer names the task: then it is named just below, by run)
        talk = { key, taskId: taskId ?? "", until: Date.now() + KEPT_FOR };
        sums = await readSummaries();
        draw();
      }, () => say("Change replay couldn't keep the summary: its saved state is full or unreadable.", "danger"));
      else if (e.outcome === "failed") say(e.reason ?? "Your agent couldn't finish the summary. Try again.", "danger");
      draw();
    }
  });
  if (!started.ok) {
    summarizing = undefined;
    if (/switched off/i.test(started.reason)) allow("Change replay asks your agent to read the project and summarize its changes. Lobby has that switched off for it.", ["agent-read", "agent-projects"], () => void summarize());
    else say(started.reason, "danger");
    draw();
  } else if (summarizing) summarizing.taskId = started.taskId;
  else if (talk?.key === key && !talk.taskId) talk.taskId = started.taskId;
}

// --- Asking about it ---

// Closes the kept session, if there is one: Done, another summary, or leaving the page.
function endTalk() {
  if (talk?.taskId) void lobby.agent.end(talk.taskId);
  talk = undefined;
}

// A follow-up turn on the summary's session: the agent still has the project, the data and the diff. The question is
// the person's own words, so it goes as the prompt. The answer is kept with the summary.
function ask() {
  const q = askField.value.trim(), t = talk;
  if (!q || !t?.taskId || summarizing) return;
  const key = t.key, job: { key: string; text: string; taskId?: string; ask?: string } = { key, text: "", ask: q };
  summarizing = job;
  unsay();
  let message = 0;
  const closed = (why: string) => { talk = undefined; say(why, "danger"); };
  void lobby.agent.followUp(t.taskId, { prompt: q }, (e) => {
    if (summarizing !== job) return;
    if (e.type === "text") {
      const n = e.message ?? 0;
      if (n > message) { message = n; job.text = ""; }
      if (n === message) job.text += e.text;
      draw();
      return;
    }
    summarizing = undefined;
    const a = job.text.trim();
    if (e.outcome === "completed") {
      if (job.taskId) talk = { key, taskId: job.taskId, until: Date.now() + KEPT_FOR };
      if (a) {
        askField.value = "";
        void saveAsk(key, q, a).then(async () => { sums = await readSummaries(); draw(); }, () => say("Change replay couldn't keep the answer: its saved state is full or unreadable.", "danger"));
      }
    } else if (e.outcome === "failed") closed(e.reason ?? "Your agent stopped before it answered. Summarize again to ask more.");
    else talk = undefined;
    draw();
  }).then((r) => {
    if (r.ok) { job.taskId = r.taskId; return; }
    if (summarizing === job) summarizing = undefined;
    closed(`${r.reason} Summarize again to ask about it.`);
    draw();
  });
  draw();
}
askGo.addEventListener("click", ask);
askField.addEventListener("keydown", (e) => {
  if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) { e.preventDefault(); ask(); }
});
askEnd.addEventListener("click", () => { endTalk(); draw(); });
window.addEventListener("pagehide", endTalk);

export function prompt(cwd: string, project: string) {
  return [
    `Summarize what one agent session changed in the project at ${project}${cwd !== project ? ` (the session worked in ${cwd})` : ""}, for the person who was away while it ran.`,
    "The data lists the session's commits with the files each changed, the files not committed yet, and the diff. Read files in the project if you need more context. Change nothing.",
    "Answer in plain words with no headings and under 150 words: first one sentence on what the session achieved, then 2 to 5 lines starting \"- \" on the main changes, then one last line starting \"Check: \" naming anything that looks unfinished or risky, or \"Check: nothing stands out.\"",
  ].join("\n");
}
export function data(s: Span, commits: Commit[], pending: Pending[], diff: string) {
  const out = [`Session title: ${title(s.rec)}`, `Ran from ${new Date(s.start).toISOString()} to ${new Date(s.rec.lastEventAt).toISOString()}`, "", `Commits (${commits.length}):`];
  for (const c of commits) {
    out.push(`- ${c.hash.slice(0, 10)} ${new Date(c.at).toISOString()} ${c.subject}`);
    for (const f of c.files.slice(0, 60)) out.push(`    ${f.add ?? "bin"}+ ${f.del ?? "bin"}- ${f.path}`);
  }
  out.push("", `Not committed yet (${pending.length}):`, ...pending.slice(0, 100).map((p) => `- ${p.state} ${p.path}`));
  const cut = 60_000;
  if (diff) out.push("", diff.length > cut ? `Diff (first ${cut} characters of ${diff.length}):` : "Diff:", diff.slice(0, cut));
  return out.join("\n");
}

async function load() {
  const feed = await lobby.sessions.read().catch(() => ({ granted: false, records: [] as SessionRecord[] }));
  sessionsOn = feed.granted;
  records = feed.records;
  projects = sessionsOn ? await lobby.sessions.projects().catch(() => []) : [];
  seen = sessionsOn ? await noteSeen(records, watching) : await readSeen();
  watching = true;
  [reads, sums] = await Promise.all([readReads(), readSummaries()]);
  if (!sessionsOn) {
    say("Change replay lists your agent sessions, so it needs to see them: their folders, titles and status, never what they do.", "info", [
      { text: "Allow", primary: true, go: async () => { if (await lobby.permissions.request(["sessions"]).catch(() => false)) { unsay(); await load(); } } },
    ]);
    notice.dataset.kind = "sessions";
  } else if (notice.dataset.kind === "sessions") { unsay(); notice.dataset.kind = ""; }
  const list = all();
  if (!picked || !list.some((s) => s.rec.key === picked)) picked = (sinceAway(list, since)[0] ?? list[0])?.rec.key;
  draw();
}

lobby.sessions.onChange(async (feed) => {
  if (feed.granted !== sessionsOn) return void load();
  records = feed.records;
  seen = await noteSeen(records, true);
  draw();
});
// Leaving marks what was seen; coming back keeps the mark of the visit before, so New stays until the next one.
document.addEventListener("visibilitychange", async () => {
  if (document.visibilityState === "hidden") { await writeViewed(Date.now()).catch(() => undefined); return; }
  reads = await readReads();
  sums = await readSummaries();
  draw();
});
// The times on the page move on.
setInterval(() => drawDetail(), 60_000);

since = await readViewed();
await writeViewed(Date.now()).catch(() => undefined);
await load();

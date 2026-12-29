// What the page, the widget and the tool share: which sessions count as today's, the project each belongs to, the
// counts by status, the summaries kept in state, and the standup as plain text. Nothing here touches the page.

export const STATUSES = ["waiting", "running", "idle", "finished", "stale"];
export const STATUS_LABEL = { waiting: "waiting", running: "running", idle: "idle", finished: "finished", stale: "stale" };
const HARNESS_LABEL = { "claude-code": "Claude Code", codex: "Codex", cursor: "Grok Build", opencode: "OpenCode", antigravity: "Antigravity" };

// An agent that a newer Lobby knows and this version doesn't goes by its id.
export const harnessName = (id) => (Object.hasOwn(HARNESS_LABEL, id) ? HARNESS_LABEL[id] : String(id));

/** Local midnight of the day `now` falls in, in ms. */
export function startOfDay(now = Date.now()) {
  const d = new Date(now);
  d.setHours(0, 0, 0, 0);
  return d.getTime();
}

/** The local date as YYYY-MM-DD, for the keys summaries are kept under. */
export function dayKey(now = Date.now()) {
  const d = new Date(now);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

export function dayTitle(now = Date.now()) {
  return new Date(now).toLocaleDateString(undefined, { weekday: "long", day: "numeric", month: "long" });
}

/** The sessions with an event since local midnight. */
export function todays(records, now = Date.now()) {
  const from = startOfDay(now);
  return (Array.isArray(records) ? records : []).filter((r) => r && typeof r.lastEventAt === "number" && r.lastEventAt >= from);
}

export function countByStatus(records) {
  const counts = Object.fromEntries(STATUSES.map((s) => [s, 0]));
  for (const r of records) if (r.status in counts) counts[r.status]++;
  return counts;
}

/** "2 waiting, 1 running": the statuses that have any, in STATUSES order. */
export function countsText(counts) {
  return STATUSES.filter((s) => counts[s] > 0).map((s) => `${counts[s]} ${STATUS_LABEL[s]}`).join(", ");
}

// Folders are compared and named with forward slashes, whichever way Windows wrote them.
const slashes = (p) => (/^[A-Za-z]:|^\\\\/.test(p) ? p.replace(/\\/g, "/") : p);
const trimSlash = (p) => (p.length > 1 && /[\\/]$/.test(p) ? p.slice(0, -1) : p);
const inside = (cwd, folder) => { const c = slashes(cwd), f = slashes(folder); return c === f || c.startsWith(f === "/" ? "/" : f + "/"); };
const baseName = (p) => slashes(trimSlash(p)).split("/").pop() || p;

/**
 * Groups sessions by the project on Lobby's list whose place holds the session's folder (the deepest place wins, so a
 * worktree inside the main folder is its own place). A session in no listed project is grouped by its own folder.
 * Each group: { id, name, folder (the place to read: the main folder when one of its sessions is there, else the
 * place of its latest session), sessions (latest first), counts, last }. Groups come latest first.
 */
export function groupByProject(records, projects) {
  const places = [];
  for (const p of Array.isArray(projects) ? projects : [])
    for (const pl of p.places ?? []) if (typeof pl.folder === "string") places.push({ project: p, folder: trimSlash(pl.folder), worktree: !!pl.worktree });
  places.sort((a, b) => b.folder.length - a.folder.length);

  const groups = new Map();
  for (const r of records) {
    const cwd = trimSlash(String(r.cwd ?? ""));
    const place = places.find((pl) => inside(cwd, pl.folder));
    const id = place ? place.project.id : `folder:${cwd}`;
    let g = groups.get(id);
    if (!g) groups.set(id, (g = { id, name: place ? place.project.name : baseName(cwd) || "Unknown folder", listed: !!place, places: new Map(), sessions: [] }));
    g.sessions.push(r);
    if (place) g.places.set(place.folder, place);
  }

  return [...groups.values()]
    .map((g) => {
      g.sessions.sort((a, b) => b.lastEventAt - a.lastEventAt);
      const main = [...g.places.values()].find((pl) => !pl.worktree);
      const latest = g.places.get(trimSlash(String(g.sessions[0].cwd ?? "")))
        ?? [...g.places.values()].find((pl) => inside(trimSlash(String(g.sessions[0].cwd ?? "")), pl.folder));
      return {
        id: g.id,
        name: g.name,
        folder: g.listed ? (main ?? latest ?? [...g.places.values()][0]).folder : null,
        sessions: g.sessions,
        counts: countByStatus(g.sessions),
        last: g.sessions[0].lastEventAt,
      };
    })
    .sort((a, b) => b.last - a.last);
}

/** A short, stable key for a project id, for state keys (which allow only [A-Za-z0-9_.:-]). */
export function hashOf(s) {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 0x01000193);
  return (h >>> 0).toString(16);
}

export const summaryKey = (projectId, now = Date.now()) => `summary:${dayKey(now)}:${hashOf(projectId)}`;

/** A kept summary, or null: { at, text }, written by this microapp. */
export async function readSummary(lobby, projectId, now = Date.now()) {
  const v = await lobby.state.get(summaryKey(projectId, now)).catch(() => undefined);
  return v && typeof v === "object" && typeof v.text === "string" && typeof v.at === "number" ? v : null;
}

/** Drops summaries kept for days before today, so state does not grow day after day. */
export async function forgetOldSummaries(lobby, now = Date.now()) {
  const today = `summary:${dayKey(now)}:`;
  const keys = await lobby.state.keys().catch(() => []);
  await Promise.all(keys.filter((k) => k.startsWith("summary:") && !k.startsWith(today)).map((k) => lobby.state.remove(k).catch(() => undefined)));
}

/** The lines of an agent's answer that are points: "- " or "* " or "• " at the start, without it. Others are kept as they are. */
export function pointsOf(text) {
  return String(text)
    .split("\n")
    .map((l) => l.trim())
    .filter((l) => l.length > 0)
    .map((l) => l.replace(/^([-*•]|\d+[.)])\s+/, ""));
}

const timeOf = (ms) => new Date(ms).toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" });
// Only Claude's desktop app gives its sessions a title.
export const sessionTitle = (r) => (typeof r.title === "string" && r.title.trim() ? r.title.trim() : `${harnessName(r.harness)} session`);
export const lastAt = timeOf;

/**
 * The standup as plain text, ready to paste: the day, then each project with its counts, its summary's points when
 * there is one, otherwise its sessions' titles.
 */
export function standupText(groups, summaries, now = Date.now()) {
  const lines = [`Agent standup, ${dayTitle(now)}`];
  if (groups.length === 0) {
    lines.push("", "No agent sessions today.");
    return lines.join("\n");
  }
  const all = countByStatus(groups.flatMap((g) => g.sessions));
  const total = groups.reduce((n, g) => n + g.sessions.length, 0);
  lines.push(`${total} ${total === 1 ? "session" : "sessions"} in ${groups.length} ${groups.length === 1 ? "project" : "projects"}: ${countsText(all)}`);
  for (const g of groups) {
    const n = g.sessions.length;
    lines.push("", `${g.name} (${n} ${n === 1 ? "session" : "sessions"}: ${countsText(g.counts)})`);
    const summary = summaries.get(g.id);
    if (summary) for (const p of pointsOf(summary.text)) lines.push(`- ${p}`);
    else for (const r of g.sessions) lines.push(r.title?.trim() ? `- ${sessionTitle(r)} (${harnessName(r.harness)}, ${STATUS_LABEL[r.status] ?? r.status})` : `- ${sessionTitle(r)} (${STATUS_LABEL[r.status] ?? r.status}, ${lastAt(r.lastEventAt)})`);
    const waiting = g.sessions.filter((r) => r.status === "waiting");
    if (summary && waiting.length > 0) lines.push(`- Waiting on you: ${waiting.map(sessionTitle).join("; ")}`);
  }
  return lines.join("\n");
}

/** Reads everything the standup needs, for the page and for the tool. */
export async function readStandup(lobby, now = Date.now()) {
  const feed = await lobby.sessions.read().catch(() => ({ granted: false, records: [], harnesses: [] }));
  const projects = feed.granted ? await lobby.sessions.projects().catch(() => []) : [];
  const groups = groupByProject(todays(feed.records, now), projects);
  const summaries = new Map();
  await Promise.all(groups.map(async (g) => {
    const s = await readSummary(lobby, g.id, now);
    if (s) summaries.set(g.id, s);
  }));
  return { granted: feed.granted, groups, summaries };
}

/**
 * The prompt for one project's summary. The project's folder is the microapp's own words (Lobby's list gave it); the
 * session titles are other people's, so they go in `data`, never here.
 */
export function summaryPrompt(folder, now = Date.now()) {
  const since = Math.floor(startOfDay(now) / 1000);
  return [
    `You write a short standup note on what was done today in the project at ${folder}. You can only read files.`,
    `Today began at Unix time ${since}. Look for today's work like this:`,
    `1. Read ${folder}/.git/logs/HEAD, and each ${folder}/.git/worktrees/*/logs/HEAD there is. Each line ends with a Unix time, a time zone, a tab, then what happened (a commit's message, a checkout, a merge). Keep the lines whose time is ${since} or later. If ${folder}/.git is a file, it names the folder that holds the logs.`,
    "2. Open the files those commits most likely touched, only as far as you need to say what changed.",
    "3. The data below lists today's agent sessions in this project: their titles and statuses. Use them for work not yet committed.",
    "Answer with 2 to 5 lines, each starting with \"- \", each one thing done or under way, in plain words a teammate would understand. Name no person and no email address. No heading, no other text, no Markdown beyond the dashes.",
    "If nothing shows any work today, answer with the single line \"- No commits today.\"",
  ].join("\n");
}

export function summaryData(group) {
  return group.sessions
    .map((r) => `${sessionTitle(r)} | ${harnessName(r.harness)} | ${r.status} | last active ${timeOf(r.lastEventAt)}`)
    .join("\n");
}

// A follow-up on the session that wrote a project's summary: the person's own words on how to change it. Their words
// are theirs, so they go in the prompt; the answer replaces the summary, in the same form.
export const REWRITE_MAX = 300;
export function rewritePrompt(words) {
  return [
    "Rewrite your standup note for this project as the person asks below. Keep its form: 2 to 5 lines, each starting with \"- \", in plain words, no heading, no other text.",
    "Read more files if you need to. You can still only read.",
    `The person asks: ${String(words).slice(0, REWRITE_MAX)}`,
  ].join("\n");
}

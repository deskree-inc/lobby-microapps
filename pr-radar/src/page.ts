// The radar's page: the counts, the open pull requests of the watched repositories (filtered by the tile picked),
// and the projects panel, where the person picks which projects to watch. Every piece of text from GitHub, git or
// Lobby goes on the page with textContent.
import type { Pr } from "./github";
import { ago, autoRefresh, counts, due, failing, findRepo, listPrs, needsReview, onWake, prsOf, readAuto, readSnap, readWatch, refresh, reposOf, writeAuto, writeWatch, type Snapshot, type Watched } from "./radar";

// The tool first, before anything waits, so it is registered even when the page is loaded unseen for a call.
document.modelContext.registerTool({ name: "list_prs", execute: (input) => listPrs(input as { filter?: string; repo?: string }) });

const lobby = window.lobby;
const $ = <T extends HTMLElement>(s: string) => document.querySelector(s) as T;
const when = $(".when"), notice = $(".notice"), empty = $(".empty"), list = $(".prs"), projectsEl = $(".projects");
const refreshBtn = $<HTMLButtonElement>(".refresh"), autoSwitch = $<HTMLButtonElement>(".auto-switch"), watchAll = $<HTMLButtonElement>(".watch-all");

type Filter = "needs-review" | "failing" | "mine" | "all";
let filter: Filter = "needs-review";
let projects: Project[] = [];
let sessionsOn = true;
let watch: Watched[] = [];
let snap: Snapshot = { v: 1, at: 0, viewer: "", repos: {} };
let busy = false;
const finding = new Set<string>();    // projects whose remote is being read

function el<K extends keyof HTMLElementTagNameMap>(tag: K, cls = "", text = ""): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text) e.textContent = text;
  return e;
}

// A notice over the lists, with buttons; none hides it.
function say(text: string, kind: "info" | "warning" | "danger" = "info", buttons: { text: string; go: () => void; primary?: boolean }[] = []) {
  notice.hidden = false;
  notice.className = `notice c-callout ${kind === "info" ? "" : kind}`;
  const p = el("span", "grow", text);
  notice.replaceChildren(p, ...buttons.map((b) => {
    const btn = el("button", `c-btn${b.primary ? " primary" : ""}`, b.text);
    btn.type = "button";
    btn.addEventListener("click", b.go);
    return btn;
  }));
}
const unsay = () => { notice.hidden = true; notice.replaceChildren(); };

// A link that opens in the person's browser (Lobby opens only https, and only on a click).
function link(text: string, url: string | undefined, cls = "") {
  if (!url) return el("span", cls, text);
  const a = el("a", `${cls} link`, text);
  a.href = url;
  a.addEventListener("click", (e) => { e.preventDefault(); void lobby.openLink(url); });
  return a;
}

const CHECKS: Record<Pr["checks"], [string, string]> = { failing: ["danger", "Checks failing"], pending: ["waiting", "Checks running"], passing: ["success", "Checks passing"], none: ["none", "No checks"] };

function prRow(p: Pr) {
  const row = el("li", "pr");
  const [cls, label] = CHECKS[p.checks];
  const dot = el("span", `dot ${cls}`);
  dot.title = label;
  dot.setAttribute("aria-label", label);
  const body = el("div", "pr-body");
  const title = el("div", "pr-title");
  title.append(link(p.title, p.url, "pr-link"));
  if (p.draft) title.append(el("span", "c-tag", "Draft"));
  if (needsReview(p)) title.append(el("span", "c-tag accent", "Your review"));
  if (p.review === "changes") title.append(el("span", "c-tag warn", "Changes requested"));
  if (p.review === "approved") title.append(el("span", "c-tag ok", "Approved"));
  const meta = el("div", "pr-meta", `#${p.number} · ${p.mine ? "you" : p.author || "someone"} · updated ${ago(p.updated)}${p.added !== undefined ? ` · +${p.added.toLocaleString()} −${(p.removed ?? 0).toLocaleString()}` : ""}`);
  body.append(title, meta);
  if (p.failing.length) {
    const f = el("div", "pr-failing");
    f.append(el("span", "", "Failing: "));
    p.failing.slice(0, 8).forEach((c, i) => {
      if (i) f.append(", ");
      f.append(link(c.name, c.url));
    });
    if (p.failing.length > 8) f.append(` and ${p.failing.length - 8} more`);
    body.append(f);
  }
  row.append(dot, body);
  return row;
}

function drawTiles(prs: Pr[]) {
  const c = counts(prs);
  const n: Record<Filter, number> = { "needs-review": c.reviews, failing: c.failing, mine: c.mine, all: c.open };
  for (const tile of document.querySelectorAll<HTMLButtonElement>(".tile")) {
    const f = tile.dataset.filter as Filter;
    tile.classList.toggle("on", f === filter);
    tile.setAttribute("aria-pressed", String(f === filter));
    tile.classList.toggle("alert", (f === "needs-review" || f === "failing") && n[f] > 0);
    (tile.querySelector(".n") as HTMLElement).textContent = snap.at ? String(n[f]) : "–";
  }
}

const EMPTY: Record<Filter, string> = { "needs-review": "Nothing waits for your review.", failing: "No open pull request has failing checks.", mine: "You have no open pull requests here.", all: "No open pull requests." };

function drawList() {
  const prs = prsOf(snap, watch);
  drawTiles(prs);
  const shown = prs.filter(filter === "needs-review" ? needsReview : filter === "failing" ? failing : filter === "mine" ? (p: Pr) => p.mine : () => true);
  const repos = reposOf(watch);
  list.replaceChildren();
  empty.hidden = true;
  if (!sessionsOn) return;
  if (!repos.length) {
    empty.hidden = false;
    empty.textContent = watch.length ? "None of the watched projects is on GitHub." : "Watch a project on the right to see its pull requests.";
    return;
  }
  if (!snap.at) {
    empty.hidden = false;
    empty.textContent = "Press Refresh to read the watched repositories with gh.";
    return;
  }
  // Grouped by repository, in the order of the newest change.
  const groups = new Map<string, Pr[]>();
  for (const p of shown) groups.set(p.repo, [...(groups.get(p.repo) ?? []), p]);
  for (const repo of repos) {
    const problem = snap.repos[repo]?.problem;
    if (problem && !groups.has(repo)) groups.set(repo, []);
  }
  if (!groups.size) {
    empty.hidden = false;
    empty.textContent = EMPTY[filter];
    return;
  }
  for (const [repo, prs] of groups) {
    const sec = el("section", "group");
    const head = el("h2", "group-head");
    head.append(link(repo, `https://github.com/${repo}/pulls`), el("span", "count", String(prs.length)));
    sec.append(head);
    const problem = snap.repos[repo]?.problem;
    if (problem) sec.append(el("p", "group-problem", problem));
    const ul = el("ul", "pr-list");
    ul.append(...prs.map(prRow));
    sec.append(ul);
    list.append(sec);
  }
}

function drawWhen(text?: string) {
  when.textContent = text ?? (snap.at ? `Updated ${ago(snap.at)}` : "");
}

// The projects panel: each project the agents worked in, the repository it is, and its Watch switch.
function placeOf(p: Project) {
  return (p.places.find((x) => !x.worktree) ?? p.places[0])?.folder;
}
function drawProjects() {
  watchAll.hidden = !sessionsOn || projects.length === 0 || projects.every((p) => watch.some((w) => w.project === p.id));
  if (!sessionsOn) {
    projectsEl.replaceChildren(el("p", "side-empty", "Allow PR radar to see your agent sessions to list your projects."));
    return;
  }
  if (!projects.length) {
    projectsEl.replaceChildren(el("p", "side-empty", "No projects yet. Projects appear here once an agent works in them."));
    return;
  }
  const sorted = [...projects].sort((a, b) => Number(watch.some((w) => w.project === b.id)) - Number(watch.some((w) => w.project === a.id)) || a.name.localeCompare(b.name));
  projectsEl.replaceChildren(...sorted.map((p) => {
    const w = watch.find((x) => x.project === p.id);
    const row = el("div", "project");
    const text = el("div", "project-text");
    text.append(el("span", "project-name", p.name));
    const sub = finding.has(p.id) ? "Reading its git remote…" : w ? (w.repo ?? "Not on GitHub") : "";
    if (sub) text.append(el("span", `project-sub${w && !w.repo ? " off" : ""}`, sub));
    const sw = el("button", `c-switch${w ? " on" : ""}${finding.has(p.id) ? " is-disabled" : ""}`);
    sw.type = "button";
    sw.setAttribute("role", "switch");
    sw.setAttribute("aria-checked", String(!!w));
    sw.setAttribute("aria-label", `Watch ${p.name}`);
    sw.addEventListener("click", () => void toggleWatch(p));
    row.append(text, sw);
    return row;
  }));
}

// Commands are switched off: the notice offers Lobby's dialog to turn them on, and then goes on with `again`.
function commandsOff(again: () => void) {
  say("PR radar runs git and gh to read your pull requests, and Lobby has commands switched off for it.", "warning", [
    { text: "Open settings", go: () => void lobby.openSettings() },
    { text: "Allow", primary: true, go: async () => { if (await lobby.permissions.request(["commands"]).catch(() => false)) { unsay(); again(); } } },
  ]);
}

// Watch: the project's remote is read once (Lobby asks first), and kept; Unwatch drops it.
async function toggleWatch(p: Project, thenRefresh = true): Promise<boolean> {
  if (finding.has(p.id) || busy) return false;
  watch = await readWatch();
  if (watch.some((w) => w.project === p.id)) {
    watch = watch.filter((w) => w.project !== p.id);
    await writeWatch(watch);
    drawProjects();
    drawList();
    return true;
  }
  const folder = placeOf(p);
  if (!folder) return false;
  finding.add(p.id);
  drawProjects();
  const got = await findRepo(p.name, folder);
  finding.delete(p.id);
  if ("ran" in got) {
    drawProjects();
    if (got.ran.off) commandsOff(() => void toggleWatch(p));
    else if (!got.ran.declined) say(got.ran.reason, "danger");
    return false;
  }
  watch = [...(await readWatch()).filter((w) => w.project !== p.id), { project: p.id, name: p.name, folder, repo: got.repo }];
  await writeWatch(watch);
  drawProjects();
  drawList();
  if (got.repo && thenRefresh && !snap.repos[got.repo]) void doRefresh();
  return true;
}

// auto: auto refresh's own, which runs only when one is due, notifies what is new, and says nothing when the widget's
// refresh is already under way.
async function doRefresh(auto = false) {
  if (busy) return;
  if (!reposOf(await readWatch()).length) { drawList(); return; }
  busy = true;
  refreshBtn.disabled = true;
  if (!auto) unsay();
  const progress = (p: { repo: string; done: number; of: number }) => drawWhen(`Reading ${p.repo} (${p.done + 1} of ${p.of})…`);
  const out = auto ? await autoRefresh(progress) : await refresh(progress);
  busy = false;
  refreshBtn.disabled = false;
  snap = await readSnap();
  watch = await readWatch();
  drawProjects();
  if (out && !out.ok && out.off) commandsOff(() => void doRefresh());
  else if (out && !out.ok && !out.declined && !(auto && out.busy)) say(out.reason, out.busy ? "info" : "danger");
  drawWhen();
  drawList();
}

async function load() {
  const feed = await lobby.sessions.read().catch(() => ({ granted: false }));
  sessionsOn = feed.granted;
  projects = sessionsOn ? await lobby.sessions.projects().catch(() => []) : [];
  [watch, snap] = await Promise.all([readWatch(), readSnap()]);
  const auto = await readAuto();
  autoSwitch.classList.toggle("on", auto);
  autoSwitch.setAttribute("aria-checked", String(auto));
  if (!sessionsOn) {
    say("PR radar lists the projects your agents work in, so it needs to see your agent sessions: their folders, never what they do.", "info", [
      { text: "Allow", primary: true, go: async () => { if (await lobby.permissions.request(["sessions"]).catch(() => false)) { unsay(); await load(); } } },
    ]);
  } else if (notice.dataset.kind === "sessions") unsay();
  notice.dataset.kind = sessionsOn ? "" : "sessions";
  drawWhen();
  drawProjects();
  drawList();
}

for (const tile of document.querySelectorAll<HTMLButtonElement>(".tile")) {
  tile.addEventListener("click", () => { filter = tile.dataset.filter as Filter; drawList(); });
}
refreshBtn.addEventListener("click", () => void doRefresh());
autoSwitch.addEventListener("click", async () => {
  const on = !autoSwitch.classList.contains("on");
  autoSwitch.classList.toggle("on", on);
  autoSwitch.setAttribute("aria-checked", String(on));
  // Asked straight from the click, as Lobby needs: to read on its own while the page and the widget are closed, and
  // to say what is new in a notification. Either can be refused; auto refresh still runs while one is open.
  const asked = on ? lobby.permissions.request(["background", "notifications"]).catch(() => false) : Promise.resolve(true);
  await writeAuto(on).catch(() => undefined);
  if (!(await asked)) say("Auto refresh runs while the page or the widget is open. To read on its own and notify you, switch on Run on its own and Show notifications in settings.", "info", [
    { text: "Open settings", go: () => void lobby.openSettings() },
  ]);
  if (on && await due()) void doRefresh(true);
});
// Watch all: each project not yet watched, one after another (Lobby asks for each remote), then one refresh.
watchAll.addEventListener("click", async () => {
  watchAll.disabled = true;
  for (const p of projects) {
    if (watch.some((w) => w.project === p.id)) continue;
    if (!(await toggleWatch(p, false))) break;
  }
  watchAll.disabled = false;
  drawProjects();
  void doRefresh();
});

lobby.sessions.onChange((feed) => {
  if (feed.granted !== sessionsOn) void load();
});
document.addEventListener("visibilitychange", async () => {
  if (document.visibilityState !== "visible") return;
  snap = await readSnap();
  watch = await readWatch();
  drawWhen();
  drawList();
});
// Auto refresh while the page is open; the widget does the same on the board.
setInterval(async () => {
  drawWhen(busy ? when.textContent ?? "" : undefined);
  if (!busy && await due()) void doRefresh(true);
}, 60_000);
// Lobby's wake: here when the page is open, or when Lobby loaded it unseen because neither it nor the widget is.
onWake(() => void doRefresh(true));

await load();
if (await due()) void doRefresh(true);

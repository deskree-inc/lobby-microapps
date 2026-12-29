// src/github.ts
var QUERY = "query($r:String!$o:String!$n:String!){viewer{login}r:search(query:$r,type:ISSUE,first:50){nodes{...on PullRequest{number}}}repository(owner:$o,name:$n){nameWithOwner pullRequests(states:OPEN,first:50,orderBy:{field:UPDATED_AT,direction:DESC}){nodes{number title isDraft updatedAt additions deletions reviewDecision author{login}commits(last:1){nodes{commit{statusCheckRollup{state contexts(first:50){nodes{...on CheckRun{name conclusion detailsUrl}...on StatusContext{context state targetUrl}}}}}}}}}}}";
var GIT = "/usr/bin/git";
var ENV = "/usr/bin/env";
var remoteArgs = (folder) => [GIT, "-C", folder, "remote", "get-url", "origin"];
var prArgs = (repo) => [
  ENV,
  "gh",
  "api",
  "graphql",
  "-f",
  `query=${QUERY}`,
  "-f",
  `o=${repo.split("/")[0]}`,
  "-f",
  `n=${repo.split("/")[1]}`,
  "-f",
  `r=repo:${repo} is:pr is:open review-requested:@me`
];
var fits = (text, plain) => text.length <= 120 ? text : plain;
var remotePurpose = (name2) => fits(`Find which GitHub repository ${name2} is, from its git remote`, "Find which GitHub repository a project is, from its git remote");
var prPurpose = (repo) => fits(`Read the open pull requests in ${repo} and their checks from GitHub, with gh`, "Read a repository's pull requests and checks from GitHub, with gh");
function repoOf(url) {
  const m = /^(?:[a-z+]+:\/\/)?(?:[^@/\s]+@)?(?:www\.)?github\.com[:/]+([A-Za-z0-9-]{1,39})\/([A-Za-z0-9._-]{1,100}?)(?:\.git)?\/?$/i.exec(url.trim());
  return m ? `${m[1]}/${m[2]}` : void 0;
}
var isRepo = (s) => /^[A-Za-z0-9-]{1,39}\/[A-Za-z0-9._-]{1,100}$/.test(s);
var FAILED_RUN = /* @__PURE__ */ new Set(["FAILURE", "TIMED_OUT", "STARTUP_FAILURE", "ACTION_REQUIRED"]);
var FAILED_STATUS = /* @__PURE__ */ new Set(["FAILURE", "ERROR"]);
var ROLLUP = { SUCCESS: "passing", FAILURE: "failing", ERROR: "failing", PENDING: "pending", EXPECTED: "pending" };
var REVIEW = { APPROVED: "approved", CHANGES_REQUESTED: "changes", REVIEW_REQUIRED: "required" };
var obj = (v) => v && typeof v === "object" && !Array.isArray(v) ? v : {};
var arr = (v) => Array.isArray(v) ? v : [];
var str = (v, cut2 = 300) => typeof v === "string" ? v.slice(0, cut2) : "";
var lines = (v) => typeof v === "number" && Number.isInteger(v) && v >= 0 ? v : void 0;
var https = (v) => {
  const s = str(v, 2e3);
  return /^https:\/\//.test(s) ? s : void 0;
};
function readPrs(repo, text) {
  let json;
  try {
    json = obj(JSON.parse(text));
  } catch {
    return void 0;
  }
  const data = obj(json.data);
  const viewer = str(obj(data.viewer).login, 39);
  if (data.repository === null && viewer !== "") return { prs: [], viewer, gone: true };
  const found = obj(data.repository);
  if (!found.pullRequests) return void 0;
  const now = str(found.nameWithOwner, 140);
  const moved = now !== "" && now.toLowerCase() !== repo.toLowerCase() && isRepo(now) ? now : void 0;
  const asked = new Set(arr(obj(data.r).nodes).map((n) => obj(n).number).filter((n) => typeof n === "number"));
  const prs = [];
  for (const node of arr(obj(found.pullRequests).nodes)) {
    const n = obj(node);
    if (typeof n.number !== "number" || !Number.isInteger(n.number) || n.number < 1) continue;
    const rollup = obj(obj(obj(arr(obj(n.commits).nodes)[0]).commit).statusCheckRollup);
    const failing2 = [];
    for (const c of arr(obj(rollup.contexts).nodes)) {
      const x = obj(c);
      if (typeof x.name === "string" && FAILED_RUN.has(str(x.conclusion))) failing2.push({ name: str(x.name, 120), url: https(x.detailsUrl) });
      else if (typeof x.context === "string" && FAILED_STATUS.has(str(x.state))) failing2.push({ name: str(x.context, 120), url: https(x.targetUrl) });
    }
    const author = str(obj(n.author).login, 39);
    const added = lines(n.additions), removed = lines(n.deletions);
    prs.push({
      repo,
      number: n.number,
      title: str(n.title) || `#${n.number}`,
      url: `https://github.com/${moved ?? repo}/pull/${n.number}`,
      author,
      draft: n.isDraft === true,
      updated: str(n.updatedAt, 40),
      review: REVIEW[str(n.reviewDecision)] ?? "none",
      asked: asked.has(n.number),
      mine: viewer !== "" && author === viewer,
      checks: ROLLUP[str(rollup.state)] ?? (failing2.length ? "failing" : "none"),
      failing: failing2,
      ...added !== void 0 && removed !== void 0 ? { added, removed } : {}
    });
  }
  return moved ? { prs, viewer, moved } : { prs, viewer };
}
var GONE = "GitHub has no repository by this name for your gh login: it was deleted, or you can't see it. Unwatch it, or watch it again from its folder.";
function ghProblem(code, stderr) {
  const line = stderr.trim().split("\n").find((l) => l.trim() !== "")?.trim() ?? "";
  if (code === 127 || /No such file or directory|command not found/i.test(line)) return "GitHub's gh command isn't installed. Install it (brew install gh), sign in with gh auth login, then refresh.";
  if (/auth login|not logged|authentication|HTTP 401/i.test(stderr)) return "gh isn't signed in to GitHub. Run gh auth login in a terminal, then refresh.";
  if (/Could not resolve to a Repository|NOT_FOUND|HTTP 404/i.test(stderr)) return GONE;
  if (/rate limit/i.test(stderr)) return "GitHub's rate limit is reached. Try again later.";
  return line ? `gh stopped: ${line.slice(0, 200)}` : `gh stopped with code ${code}.`;
}

// src/news.ts
var key = (p) => `${p.repo}#${p.number}`;
function whatsNew(before, after, repos) {
  const reviews = [], failing2 = [];
  for (const repo of repos) {
    const was = before.repos[repo], now = after.repos[repo];
    if (!was || !was.at || !now || now.at <= was.at) continue;
    const old = new Map(was.prs.map((p) => [key(p), p]));
    for (const p of now.prs) {
      const o = old.get(key(p));
      if (p.asked && !p.mine && !p.draft && !o?.asked) reviews.push(p);
      if (p.mine && p.checks === "failing" && o?.checks !== "failing") failing2.push(p);
    }
  }
  return { reviews, failing: failing2 };
}
var cut = (s, n) => s.length <= n ? s : s.slice(0, n - 1) + "\u2026";
var many = (n, one, more) => `${n} ${n === 1 ? one : more}`;
var name = (p) => `${p.repo.split("/")[1]} #${p.number} ${p.title}`;
function message(n) {
  if (n.reviews.length === 0 && n.failing.length === 0) return null;
  const parts = [
    n.reviews.length ? `${many(n.reviews.length, "review", "reviews")} asked of you` : "",
    n.failing.length ? `checks failing on ${many(n.failing.length, "PR", "PRs")} of yours` : ""
  ].filter(Boolean).join(", ");
  const title = cut(parts[0].toUpperCase() + parts.slice(1), 80);
  const body = cut([...n.failing.map((p) => `Failing: ${name(p)}`), ...n.reviews.map((p) => `Review: ${name(p)}`)].join(" \xB7 "), 240);
  return { title, body };
}

// src/radar.ts
var lobby = window.lobby;
var AUTO_EVERY = 10 * 6e4;
var RUNNING_FOR = 3 * 6e4;
var KEYS = { watch: "watch", snap: "snapshot", auto: "auto", running: "running", tried: "tried" };
var empty = () => ({ v: 1, at: 0, viewer: "", repos: {} });
var isObj = (v) => !!v && typeof v === "object" && !Array.isArray(v);
async function readWatch() {
  const v = await lobby.state.get(KEYS.watch).catch(() => void 0);
  return Array.isArray(v) ? v.filter((w) => isObj(w) && typeof w.project === "string" && typeof w.name === "string" && typeof w.folder === "string" && (w.repo === null || typeof w.repo === "string" && isRepo(w.repo))) : [];
}
var writeWatch = (list2) => lobby.state.set(KEYS.watch, list2);
async function readSnap() {
  const v = await lobby.state.get(KEYS.snap).catch(() => void 0);
  return isObj(v) && v.v === 1 && isObj(v.repos) && typeof v.at === "number" ? v : empty();
}
var writeSnap = (s) => lobby.state.set(KEYS.snap, s);
var readAuto = async () => await lobby.state.get(KEYS.auto).catch(() => false) === true;
var writeAuto = (on) => lobby.state.set(KEYS.auto, on);
var reposOf = (watch2) => [...new Set(watch2.flatMap((w) => w.repo ? [w.repo] : []))];
function prsOf(snap2, watch2) {
  return reposOf(watch2).flatMap((r) => snap2.repos[r]?.prs ?? []).sort((a, b) => b.updated.localeCompare(a.updated));
}
var needsReview = (p) => p.asked && !p.mine;
var failing = (p) => p.checks === "failing";
function counts(prs) {
  return { reviews: prs.filter(needsReview).length, failing: prs.filter(failing).length, mineFailing: prs.filter((p) => p.mine && failing(p)).length, mine: prs.filter((p) => p.mine).length, open: prs.length };
}
async function run(argv, purpose) {
  const r = await lobby.commands.run(argv, { purpose, timeoutMs: 6e4 }).catch((e) => ({ ok: false, reason: e.message }));
  if (r.ok) return r;
  return { ok: false, reason: r.reason, declined: /chose not to run/i.test(r.reason), off: /switched off/i.test(r.reason) };
}
async function findRepo(name2, folder) {
  const r = await run(remoteArgs(folder), remotePurpose(name2));
  if (!r.ok) return { ran: r };
  return { repo: r.code === 0 ? repoOf(r.stdout) ?? null : null };
}
async function refresh(onProgress) {
  const lock = await lobby.state.get(KEYS.running).catch(() => void 0);
  if (typeof lock === "number" && Date.now() - lock < RUNNING_FOR) return { ok: false, reason: "A refresh is already running.", busy: true };
  await lobby.state.set(KEYS.running, Date.now()).catch(() => void 0);
  await lobby.state.set(KEYS.tried, Date.now()).catch(() => void 0);
  try {
    const repos = reposOf(await readWatch());
    let snap2 = await readSnap();
    for (const [i, listed] of repos.entries()) {
      let repo = listed;
      onProgress?.({ repo, done: i, of: repos.length });
      let r = await run(prArgs(repo), prPurpose(repo));
      if (!r.ok) return { ok: false, reason: r.reason, declined: r.declined, off: r.off };
      let read = readPrs(repo, r.stdout);
      if (read?.moved && r.code === 0) {
        const now = read.moved;
        await writeWatch((await readWatch()).map((w) => w.repo === repo ? { ...w, repo: now } : w));
        const kept = await readSnap();
        delete kept.repos[repo];
        await writeSnap(kept);
        repo = now;
        r = await run(prArgs(repo), prPurpose(repo));
        if (!r.ok) return { ok: false, reason: r.reason, declined: r.declined, off: r.off };
        read = readPrs(repo, r.stdout);
      }
      snap2 = await readSnap();
      const last = snap2.repos[repo];
      snap2.repos[repo] = read?.gone && r.code === 0 ? { at: Date.now(), prs: [], problem: GONE } : read && !read.moved && r.code === 0 ? { at: Date.now(), prs: read.prs } : { at: last?.at ?? 0, prs: last?.prs ?? [], problem: ghProblem(r.code, r.stderr) };
      if (read?.viewer) snap2.viewer = read.viewer;
      snap2.at = Date.now();
      await writeSnap(snap2);
    }
    const watching = reposOf(await readWatch());
    for (const r of Object.keys(snap2.repos)) if (!watching.includes(r)) delete snap2.repos[r];
    snap2.at = Date.now();
    await writeSnap(snap2);
    return { ok: true, snap: snap2 };
  } finally {
    await lobby.state.remove(KEYS.running).catch(() => void 0);
  }
}
async function due() {
  if (!await readAuto()) return false;
  if (reposOf(await readWatch()).length === 0) return false;
  const tried = await lobby.state.get(KEYS.tried).catch(() => void 0);
  return Date.now() - Math.max((await readSnap()).at, typeof tried === "number" ? tried : 0) >= AUTO_EVERY;
}
async function autoRefresh(onProgress) {
  if (!await due()) return null;
  const before = await readSnap();
  const out = await refresh(onProgress);
  if (out.ok) {
    const told = message(whatsNew(before, out.snap, reposOf(await readWatch())));
    if (told) await lobby.notify?.(told).catch(() => void 0);
  }
  return out;
}
var onWake = (cb) => lobby.onWake?.(cb);
function ago(t, now = Date.now()) {
  const ms = now - (typeof t === "number" ? t : Date.parse(t));
  if (!Number.isFinite(ms)) return "";
  const m = Math.floor(ms / 6e4);
  if (m < 1) return "just now";
  if (m < 60) return `${m} min ago`;
  if (m < 48 * 60) return `${Math.floor(m / 60)} h ago`;
  return `${Math.floor(m / 1440)} d ago`;
}
var FILTERS = ["needs-review", "failing", "mine", "all"];
var MAX_PRS = 150;
async function listPrs(input) {
  const [watch2, snap2] = await Promise.all([readWatch(), readSnap()]);
  const filter2 = FILTERS.includes(input.filter ?? "") ? input.filter : "all";
  let prs = prsOf(snap2, watch2);
  if (input.repo) prs = prs.filter((p) => p.repo.toLowerCase() === input.repo.toLowerCase());
  if (filter2 === "needs-review") prs = prs.filter(needsReview);
  if (filter2 === "failing") prs = prs.filter(failing);
  if (filter2 === "mine") prs = prs.filter((p) => p.mine);
  const repos = reposOf(watch2);
  return {
    readAt: snap2.at ? new Date(snap2.at).toISOString() : null,
    note: snap2.at ? "As of the last refresh in the PR radar microapp; the person refreshes it there." : "Nothing read yet: the person refreshes it in the PR radar microapp.",
    viewer: snap2.viewer || null,
    repos: repos.map((r) => ({ repo: r, readAt: snap2.repos[r]?.at ? new Date(snap2.repos[r].at).toISOString() : null, problem: snap2.repos[r]?.problem ?? null })),
    total: prs.length,
    prs: prs.slice(0, MAX_PRS).map((p) => ({
      repo: p.repo,
      number: p.number,
      title: p.title,
      url: p.url,
      author: p.author,
      draft: p.draft,
      updatedAt: p.updated,
      reviewDecision: p.review,
      reviewRequestedFromYou: p.asked,
      yours: p.mine,
      checks: p.checks,
      failingChecks: p.failing.map((c) => c.name),
      linesAdded: p.added ?? null,
      linesRemoved: p.removed ?? null
    }))
  };
}

// src/page.ts
document.modelContext.registerTool({ name: "list_prs", execute: (input) => listPrs(input) });
var lobby2 = window.lobby;
var $ = (s) => document.querySelector(s);
var when = $(".when");
var notice = $(".notice");
var empty2 = $(".empty");
var list = $(".prs");
var projectsEl = $(".projects");
var refreshBtn = $(".refresh");
var autoSwitch = $(".auto-switch");
var watchAll = $(".watch-all");
var filter = "needs-review";
var projects = [];
var sessionsOn = true;
var watch = [];
var snap = { v: 1, at: 0, viewer: "", repos: {} };
var busy = false;
var finding = /* @__PURE__ */ new Set();
function el(tag, cls = "", text = "") {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text) e.textContent = text;
  return e;
}
function say(text, kind = "info", buttons = []) {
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
var unsay = () => {
  notice.hidden = true;
  notice.replaceChildren();
};
function link(text, url, cls = "") {
  if (!url) return el("span", cls, text);
  const a = el("a", `${cls} link`, text);
  a.href = url;
  a.addEventListener("click", (e) => {
    e.preventDefault();
    void lobby2.openLink(url);
  });
  return a;
}
var CHECKS = { failing: ["danger", "Checks failing"], pending: ["waiting", "Checks running"], passing: ["success", "Checks passing"], none: ["none", "No checks"] };
function prRow(p) {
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
  const meta = el("div", "pr-meta", `#${p.number} \xB7 ${p.mine ? "you" : p.author || "someone"} \xB7 updated ${ago(p.updated)}${p.added !== void 0 ? ` \xB7 +${p.added.toLocaleString()} \u2212${(p.removed ?? 0).toLocaleString()}` : ""}`);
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
function drawTiles(prs) {
  const c = counts(prs);
  const n = { "needs-review": c.reviews, failing: c.failing, mine: c.mine, all: c.open };
  for (const tile of document.querySelectorAll(".tile")) {
    const f = tile.dataset.filter;
    tile.classList.toggle("on", f === filter);
    tile.setAttribute("aria-pressed", String(f === filter));
    tile.classList.toggle("alert", (f === "needs-review" || f === "failing") && n[f] > 0);
    tile.querySelector(".n").textContent = snap.at ? String(n[f]) : "\u2013";
  }
}
var EMPTY = { "needs-review": "Nothing waits for your review.", failing: "No open pull request has failing checks.", mine: "You have no open pull requests here.", all: "No open pull requests." };
function drawList() {
  const prs = prsOf(snap, watch);
  drawTiles(prs);
  const shown = prs.filter(filter === "needs-review" ? needsReview : filter === "failing" ? failing : filter === "mine" ? (p) => p.mine : () => true);
  const repos = reposOf(watch);
  list.replaceChildren();
  empty2.hidden = true;
  if (!sessionsOn) return;
  if (!repos.length) {
    empty2.hidden = false;
    empty2.textContent = watch.length ? "None of the watched projects is on GitHub." : "Watch a project on the right to see its pull requests.";
    return;
  }
  if (!snap.at) {
    empty2.hidden = false;
    empty2.textContent = "Press Refresh to read the watched repositories with gh.";
    return;
  }
  const groups = /* @__PURE__ */ new Map();
  for (const p of shown) groups.set(p.repo, [...groups.get(p.repo) ?? [], p]);
  for (const repo of repos) {
    const problem = snap.repos[repo]?.problem;
    if (problem && !groups.has(repo)) groups.set(repo, []);
  }
  if (!groups.size) {
    empty2.hidden = false;
    empty2.textContent = EMPTY[filter];
    return;
  }
  for (const [repo, prs2] of groups) {
    const sec = el("section", "group");
    const head = el("h2", "group-head");
    head.append(link(repo, `https://github.com/${repo}/pulls`), el("span", "count", String(prs2.length)));
    sec.append(head);
    const problem = snap.repos[repo]?.problem;
    if (problem) sec.append(el("p", "group-problem", problem));
    const ul = el("ul", "pr-list");
    ul.append(...prs2.map(prRow));
    sec.append(ul);
    list.append(sec);
  }
}
function drawWhen(text) {
  when.textContent = text ?? (snap.at ? `Updated ${ago(snap.at)}` : "");
}
function placeOf(p) {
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
    const sub = finding.has(p.id) ? "Reading its git remote\u2026" : w ? w.repo ?? "Not on GitHub" : "";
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
function commandsOff(again) {
  say("PR radar runs git and gh to read your pull requests, and Lobby has commands switched off for it.", "warning", [
    { text: "Open settings", go: () => void lobby2.openSettings() },
    { text: "Allow", primary: true, go: async () => {
      if (await lobby2.permissions.request(["commands"]).catch(() => false)) {
        unsay();
        again();
      }
    } }
  ]);
}
async function toggleWatch(p, thenRefresh = true) {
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
async function doRefresh(auto = false) {
  if (busy) return;
  if (!reposOf(await readWatch()).length) {
    drawList();
    return;
  }
  busy = true;
  refreshBtn.disabled = true;
  if (!auto) unsay();
  const progress = (p) => drawWhen(`Reading ${p.repo} (${p.done + 1} of ${p.of})\u2026`);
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
  const feed = await lobby2.sessions.read().catch(() => ({ granted: false }));
  sessionsOn = feed.granted;
  projects = sessionsOn ? await lobby2.sessions.projects().catch(() => []) : [];
  [watch, snap] = await Promise.all([readWatch(), readSnap()]);
  const auto = await readAuto();
  autoSwitch.classList.toggle("on", auto);
  autoSwitch.setAttribute("aria-checked", String(auto));
  if (!sessionsOn) {
    say("PR radar lists the projects your agents work in, so it needs to see your agent sessions: their folders, never what they do.", "info", [
      { text: "Allow", primary: true, go: async () => {
        if (await lobby2.permissions.request(["sessions"]).catch(() => false)) {
          unsay();
          await load();
        }
      } }
    ]);
  } else if (notice.dataset.kind === "sessions") unsay();
  notice.dataset.kind = sessionsOn ? "" : "sessions";
  drawWhen();
  drawProjects();
  drawList();
}
for (const tile of document.querySelectorAll(".tile")) {
  tile.addEventListener("click", () => {
    filter = tile.dataset.filter;
    drawList();
  });
}
refreshBtn.addEventListener("click", () => void doRefresh());
autoSwitch.addEventListener("click", async () => {
  const on = !autoSwitch.classList.contains("on");
  autoSwitch.classList.toggle("on", on);
  autoSwitch.setAttribute("aria-checked", String(on));
  const asked = on ? lobby2.permissions.request(["background", "notifications"]).catch(() => false) : Promise.resolve(true);
  await writeAuto(on).catch(() => void 0);
  if (!await asked) say("Auto refresh runs while the page or the widget is open. To read on its own and notify you, switch on Run on its own and Show notifications in settings.", "info", [
    { text: "Open settings", go: () => void lobby2.openSettings() }
  ]);
  if (on && await due()) void doRefresh(true);
});
watchAll.addEventListener("click", async () => {
  watchAll.disabled = true;
  for (const p of projects) {
    if (watch.some((w) => w.project === p.id)) continue;
    if (!await toggleWatch(p, false)) break;
  }
  watchAll.disabled = false;
  drawProjects();
  void doRefresh();
});
lobby2.sessions.onChange((feed) => {
  if (feed.granted !== sessionsOn) void load();
});
document.addEventListener("visibilitychange", async () => {
  if (document.visibilityState !== "visible") return;
  snap = await readSnap();
  watch = await readWatch();
  drawWhen();
  drawList();
});
setInterval(async () => {
  drawWhen(busy ? when.textContent ?? "" : void 0);
  if (!busy && await due()) void doRefresh(true);
}, 6e4);
onWake(() => void doRefresh(true));
await load();
if (await due()) void doRefresh(true);

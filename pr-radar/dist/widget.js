// src/github.ts
var QUERY = "query($r:String!$o:String!$n:String!){viewer{login}r:search(query:$r,type:ISSUE,first:50){nodes{...on PullRequest{number}}}repository(owner:$o,name:$n){nameWithOwner pullRequests(states:OPEN,first:50,orderBy:{field:UPDATED_AT,direction:DESC}){nodes{number title isDraft updatedAt additions deletions reviewDecision author{login}commits(last:1){nodes{commit{statusCheckRollup{state contexts(first:50){nodes{...on CheckRun{name conclusion detailsUrl}...on StatusContext{context state targetUrl}}}}}}}}}}}";
var ENV = "/usr/bin/env";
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
var prPurpose = (repo) => fits(`Read the open pull requests in ${repo} and their checks from GitHub, with gh`, "Read a repository's pull requests and checks from GitHub, with gh");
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
  const reviews2 = [], failing2 = [];
  for (const repo of repos) {
    const was = before.repos[repo], now = after.repos[repo];
    if (!was || !was.at || !now || now.at <= was.at) continue;
    const old = new Map(was.prs.map((p) => [key(p), p]));
    for (const p of now.prs) {
      const o = old.get(key(p));
      if (p.asked && !p.mine && !p.draft && !o?.asked) reviews2.push(p);
      if (p.mine && p.checks === "failing" && o?.checks !== "failing") failing2.push(p);
    }
  }
  return { reviews: reviews2, failing: failing2 };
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
var writeWatch = (list) => lobby.state.set(KEYS.watch, list);
async function readSnap() {
  const v = await lobby.state.get(KEYS.snap).catch(() => void 0);
  return isObj(v) && v.v === 1 && isObj(v.repos) && typeof v.at === "number" ? v : empty();
}
var writeSnap = (s) => lobby.state.set(KEYS.snap, s);
var readAuto = async () => await lobby.state.get(KEYS.auto).catch(() => false) === true;
var reposOf = (watch) => [...new Set(watch.flatMap((w) => w.repo ? [w.repo] : []))];
function prsOf(snap, watch) {
  return reposOf(watch).flatMap((r) => snap.repos[r]?.prs ?? []).sort((a, b) => b.updated.localeCompare(a.updated));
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
async function refresh(onProgress) {
  const lock = await lobby.state.get(KEYS.running).catch(() => void 0);
  if (typeof lock === "number" && Date.now() - lock < RUNNING_FOR) return { ok: false, reason: "A refresh is already running.", busy: true };
  await lobby.state.set(KEYS.running, Date.now()).catch(() => void 0);
  await lobby.state.set(KEYS.tried, Date.now()).catch(() => void 0);
  try {
    const repos = reposOf(await readWatch());
    let snap = await readSnap();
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
      snap = await readSnap();
      const last = snap.repos[repo];
      snap.repos[repo] = read?.gone && r.code === 0 ? { at: Date.now(), prs: [], problem: GONE } : read && !read.moved && r.code === 0 ? { at: Date.now(), prs: read.prs } : { at: last?.at ?? 0, prs: last?.prs ?? [], problem: ghProblem(r.code, r.stderr) };
      if (read?.viewer) snap.viewer = read.viewer;
      snap.at = Date.now();
      await writeSnap(snap);
    }
    const watching = reposOf(await readWatch());
    for (const r of Object.keys(snap.repos)) if (!watching.includes(r)) delete snap.repos[r];
    snap.at = Date.now();
    await writeSnap(snap);
    return { ok: true, snap };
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
  const [watch, snap] = await Promise.all([readWatch(), readSnap()]);
  const filter = FILTERS.includes(input.filter ?? "") ? input.filter : "all";
  let prs = prsOf(snap, watch);
  if (input.repo) prs = prs.filter((p) => p.repo.toLowerCase() === input.repo.toLowerCase());
  if (filter === "needs-review") prs = prs.filter(needsReview);
  if (filter === "failing") prs = prs.filter(failing);
  if (filter === "mine") prs = prs.filter((p) => p.mine);
  const repos = reposOf(watch);
  return {
    readAt: snap.at ? new Date(snap.at).toISOString() : null,
    note: snap.at ? "As of the last refresh in the PR radar microapp; the person refreshes it there." : "Nothing read yet: the person refreshes it in the PR radar microapp.",
    viewer: snap.viewer || null,
    repos: repos.map((r) => ({ repo: r, readAt: snap.repos[r]?.at ? new Date(snap.repos[r].at).toISOString() : null, problem: snap.repos[r]?.problem ?? null })),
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

// src/widget.ts
document.modelContext.registerTool({ name: "list_prs", execute: (input) => listPrs(input) });
var $ = (s) => document.querySelector(s);
var reviews = $(".reviews");
var failingEl = $(".failing");
var sub = $(".sub");
var busy = false;
async function draw() {
  const [watch, snap] = await Promise.all([readWatch(), readSnap()]);
  const c = counts(prsOf(snap, watch));
  const set = (box, n) => {
    box.querySelector(".n").textContent = snap.at ? String(n) : "\u2013";
    box.classList.toggle("alert", snap.at > 0 && n > 0);
  };
  set(reviews, c.reviews);
  set(failingEl, c.failing);
  const problems = reposOf(watch).filter((r) => snap.repos[r]?.problem).length;
  sub.textContent = busy ? "Reading\u2026" : !reposOf(watch).length ? "Click to pick projects" : !snap.at ? "Click to refresh" : problems ? `${problems} ${problems === 1 ? "repo" : "repos"} unread \xB7 ${ago(snap.at)}` : `${c.open} open \xB7 ${ago(snap.at)}`;
}
async function tick() {
  await draw().catch(() => void 0);
  if (busy || !await due().catch(() => false)) return;
  busy = true;
  await draw();
  await autoRefresh(() => void draw()).catch(() => void 0);
  busy = false;
  await draw().catch(() => void 0);
}
document.body.addEventListener("click", () => void window.lobby.openPage());
document.addEventListener("visibilitychange", () => {
  if (document.visibilityState === "visible") void tick();
});
setInterval(() => void tick(), 6e4);
onWake(() => void tick());
void tick();

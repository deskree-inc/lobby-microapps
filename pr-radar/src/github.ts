// What the radar asks git and gh, and how it reads their answers. Nothing here touches the page or Lobby: the
// commands are argv lists for window.lobby.commands.run, and the readers take the output as text.

// One repository's open pull requests and the ones that ask for the person's review, in one GraphQL call. The pull
// requests are read from the repository by name, not from a search: GitHub's search does not follow a renamed or moved
// repository (it answers with nothing), but a lookup by name does, and says what the repository is called now.
// Written without spaces so that Lobby's dialog, which shows each argument and refuses a command past 40 rows of 40
// characters, still has room for a long repository name and the work folder's path.
// (kept short, so the whole command fits Lobby's dialog: a pull request's address is made from its repository and number)
export const QUERY = "query($r:String!$o:String!$n:String!){viewer{login}"
  + "r:search(query:$r,type:ISSUE,first:50){nodes{...on PullRequest{number}}}"
  + "repository(owner:$o,name:$n){nameWithOwner pullRequests(states:OPEN,first:50,orderBy:{field:UPDATED_AT,direction:DESC}){"
  + "nodes{number title isDraft updatedAt additions deletions reviewDecision author{login}"
  + "commits(last:1){nodes{commit{statusCheckRollup{state contexts(first:50){nodes{"
  + "...on CheckRun{name conclusion detailsUrl}...on StatusContext{context state targetUrl}}}}}}}}}}}";

// Programs by full path, so Lobby can offer "Always run this command". gh is found through env on the person's PATH,
// wherever Homebrew or another installer put it.
const GIT = "/usr/bin/git";
const ENV = "/usr/bin/env";

export const remoteArgs = (folder: string) => [GIT, "-C", folder, "remote", "get-url", "origin"];
export const prArgs = (repo: string) => [ENV, "gh", "api", "graphql",
  "-f", `query=${QUERY}`,
  "-f", `o=${repo.split("/")[0]}`,
  "-f", `n=${repo.split("/")[1]}`,
  "-f", `r=repo:${repo} is:pr is:open review-requested:@me`];

// Lobby shows a purpose of at most 120 characters; a long name gives the plain sentence.
const fits = (text: string, plain: string) => (text.length <= 120 ? text : plain);
export const remotePurpose = (name: string) => fits(`Find which GitHub repository ${name} is, from its git remote`, "Find which GitHub repository a project is, from its git remote");
export const prPurpose = (repo: string) => fits(`Read the open pull requests in ${repo} and their checks from GitHub, with gh`, "Read a repository's pull requests and checks from GitHub, with gh");

// owner/name from a remote's address on github.com, or undefined for any other host or shape.
// (scp-style "git" + "@github.com:o/r.git", ssh:// with a user, https:// with or without one, .git or not)
export function repoOf(url: string): string | undefined {
  const m = /^(?:[a-z+]+:\/\/)?(?:[^@/\s]+@)?(?:www\.)?github\.com[:/]+([A-Za-z0-9-]{1,39})\/([A-Za-z0-9._-]{1,100}?)(?:\.git)?\/?$/i.exec(url.trim());
  return m ? `${m[1]}/${m[2]}` : undefined;
}
// A repository name as the person may type it to the tool, or as it is kept.
export const isRepo = (s: string) => /^[A-Za-z0-9-]{1,39}\/[A-Za-z0-9._-]{1,100}$/.test(s);

export type Checks = "passing" | "failing" | "pending" | "none";
export type Review = "approved" | "changes" | "required" | "none";
export type Check = { name: string; url?: string };
export type Pr = {
  repo: string; number: number; title: string; url: string; author: string; draft: boolean; updated: string;
  review: Review;          // GitHub's review decision
  asked: boolean;          // the person's review is requested (directly or through a team)
  mine: boolean;           // the person opened it
  checks: Checks;          // the last commit's checks, rolled up
  failing: Check[];        // the checks that failed on it
  added?: number;          // lines added and removed; missing in a read from before 1.3.0
  removed?: number;
};
// moved: the name GitHub knows the repository by now, when it is not the one asked for (it was renamed or moved, and
// the search found nothing under the old name). gone: GitHub has no such repository for this login.
export type RepoRead = { prs: Pr[]; viewer: string; moved?: string; gone?: boolean };

const FAILED_RUN = new Set(["FAILURE", "TIMED_OUT", "STARTUP_FAILURE", "ACTION_REQUIRED"]);
const FAILED_STATUS = new Set(["FAILURE", "ERROR"]);
const ROLLUP: Record<string, Checks> = { SUCCESS: "passing", FAILURE: "failing", ERROR: "failing", PENDING: "pending", EXPECTED: "pending" };
const REVIEW: Record<string, Review> = { APPROVED: "approved", CHANGES_REQUESTED: "changes", REVIEW_REQUIRED: "required" };

type J = Record<string, unknown>;
const obj = (v: unknown): J => (v && typeof v === "object" && !Array.isArray(v) ? v as J : {});
const arr = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);
const str = (v: unknown, cut = 300) => (typeof v === "string" ? v.slice(0, cut) : "");
const lines = (v: unknown) => (typeof v === "number" && Number.isInteger(v) && v >= 0 ? v : undefined);
const https = (v: unknown) => { const s = str(v, 2000); return /^https:\/\//.test(s) ? s : undefined; };

// gh's answer for one repository, read defensively: anything missing is left out, never guessed. Undefined when the
// answer holds no search at all (GitHub answered with errors only).
export function readPrs(repo: string, text: string): RepoRead | undefined {
  let json: J;
  try { json = obj(JSON.parse(text)); } catch { return undefined; }
  const data = obj(json.data);
  const viewer = str(obj(data.viewer).login, 39);
  if (data.repository === null && viewer !== "") return { prs: [], viewer, gone: true };
  const found = obj(data.repository);
  if (!found.pullRequests) return undefined;
  // The pull requests are the repository's, wherever it is called what: `moved` says it is under another name now, so
  // the review requests (searched under the name asked for) are asked again there.
  const now = str(found.nameWithOwner, 140);
  const moved = now !== "" && now.toLowerCase() !== repo.toLowerCase() && isRepo(now) ? now : undefined;
  const asked = new Set(arr(obj(data.r).nodes).map((n) => obj(n).number).filter((n) => typeof n === "number"));
  const prs: Pr[] = [];
  for (const node of arr(obj(found.pullRequests).nodes)) {
    const n = obj(node);
    if (typeof n.number !== "number" || !Number.isInteger(n.number) || n.number < 1) continue;
    const rollup = obj(obj(obj(arr(obj(n.commits).nodes)[0]).commit).statusCheckRollup);
    const failing: Check[] = [];
    for (const c of arr(obj(rollup.contexts).nodes)) {
      const x = obj(c);
      if (typeof x.name === "string" && FAILED_RUN.has(str(x.conclusion))) failing.push({ name: str(x.name, 120), url: https(x.detailsUrl) });
      else if (typeof x.context === "string" && FAILED_STATUS.has(str(x.state))) failing.push({ name: str(x.context, 120), url: https(x.targetUrl) });
    }
    const author = str(obj(n.author).login, 39);
    const added = lines(n.additions), removed = lines(n.deletions);
    prs.push({
      repo, number: n.number, title: str(n.title) || `#${n.number}`, url: `https://github.com/${moved ?? repo}/pull/${n.number}`, author, draft: n.isDraft === true,
      updated: str(n.updatedAt, 40), review: REVIEW[str(n.reviewDecision)] ?? "none", asked: asked.has(n.number),
      mine: viewer !== "" && author === viewer, checks: ROLLUP[str(rollup.state)] ?? (failing.length ? "failing" : "none"), failing,
      ...(added !== undefined && removed !== undefined ? { added, removed } : {}),
    });
  }
  return moved ? { prs, viewer, moved } : { prs, viewer };
}

export const GONE = "GitHub has no repository by this name for your gh login: it was deleted, or you can't see it. Unwatch it, or watch it again from its folder.";

// gh's own error, said for the person: not installed, not signed in, or the first line it wrote.
export function ghProblem(code: number, stderr: string): string {
  const line = stderr.trim().split("\n").find((l) => l.trim() !== "")?.trim() ?? "";
  if (code === 127 || /No such file or directory|command not found/i.test(line)) return "GitHub's gh command isn't installed. Install it (brew install gh), sign in with gh auth login, then refresh.";
  if (/auth login|not logged|authentication|HTTP 401/i.test(stderr)) return "gh isn't signed in to GitHub. Run gh auth login in a terminal, then refresh.";
  if (/Could not resolve to a Repository|NOT_FOUND|HTTP 404/i.test(stderr)) return GONE;
  if (/rate limit/i.test(stderr)) return "GitHub's rate limit is reached. Try again later.";
  return line ? `gh stopped: ${line.slice(0, 200)}` : `gh stopped with code ${code}.`;
}

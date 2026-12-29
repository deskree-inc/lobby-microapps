// The made-up world the check runs Lobby in: a git repository with commits made today whose origin is a repository
// GitHub has since renamed, a folder that is not a repository, a fake `gh` that answers as GitHub does (so no network
// and no sign-in), and the sessions Lobby shows for them. Everything is made inside one temporary folder.
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

const windows = process.platform === "win32";
const git = (cwd, when, ...args) => execFileSync(windows ? "git" : "/usr/bin/git", args, { cwd, env: { ...process.env, ...(when ? { GIT_AUTHOR_DATE: when, GIT_COMMITTER_DATE: when } : {}), GIT_AUTHOR_NAME: "t", GIT_AUTHOR_EMAIL: "t@example.com", GIT_COMMITTER_NAME: "t", GIT_COMMITTER_EMAIL: "t@example.com" }, stdio: "pipe" });

// The repository's name on GitHub now, and the one its remote still says.
export const NOW = "acme/shop", OLD = "acme/shop-old";

function pr(n, title, author, extra = {}) {
  return { number: n, title, url: `https://github.com/${NOW}/pull/${n}`, isDraft: false, updatedAt: new Date(Date.now() - n * 3600_000).toISOString(), additions: n * 10, deletions: n, reviewDecision: null, author: { login: author },
    commits: { nodes: [{ commit: { statusCheckRollup: extra.failing ? { state: "FAILURE", contexts: { nodes: [{ name: "unit", conclusion: "FAILURE", detailsUrl: `https://github.com/${NOW}/actions/runs/1` }] } } : { state: "SUCCESS", contexts: { nodes: [] } } } }] } };
}
const PRS = [pr(1, "Guests can move a booking", "mira"), pr(2, "Bump the payments SDK", "you", { failing: true })];

// The stand-in for gh on Windows, which starts only an .exe: the same answers, compiled with the C# compiler that every
// Windows has.
const GH_EXE = `using System; using System.IO;
class Gh { static int Main(string[] args) {
  if (args.Length > 1 && args[0] == "pr" && args[1] == "list") { Console.Write(File.ReadAllText(Path.Combine(AppDomain.CurrentDomain.BaseDirectory, "answers", "pr-list.json"))); return 0; }
  if (args.Length < 2 || args[0] != "api" || args[1] != "graphql") { Console.Error.WriteLine("gh: not faked"); return 1; }
  string o = "", n = "";
  foreach (string a in args) { if (a.StartsWith("o=")) o = a.Substring(2); if (a.StartsWith("n=")) n = a.Substring(2); }
  string f = Path.Combine(AppDomain.CurrentDomain.BaseDirectory, "answers", o + "--" + n + ".json");
  Console.Write(File.Exists(f) ? File.ReadAllText(f) : "{\\"data\\":{\\"viewer\\":{\\"login\\":\\"you\\"},\\"r\\":{\\"nodes\\":[]},\\"repository\\":null}}");
  return 0;
} }`;

export function makeWorld(root) {
  const home = path.join(root, "home"), bin = path.join(root, "bin"), repo = path.join(root, "work", "shop"), plain = path.join(root, "work", "notes");
  for (const d of [home, path.join(bin, "answers"), repo, plain]) fs.mkdirSync(d, { recursive: true });
  // the repository
  git(repo, null, "init", "-q", "-b", "main");
  git(repo, null, "remote", "add", "origin", `https://github.com/${OLD}.git`);
  const files = { "src/app.ts": "export const a = 1;\n".repeat(40), "src/lib/util.ts": "export const u = 2;\n".repeat(120), "README.md": "# shop\n".repeat(30), "tests/app.test.ts": "test();\n".repeat(20) };
  let i = 0;
  for (const [f, body] of Object.entries(files)) {
    fs.mkdirSync(path.dirname(path.join(repo, f)), { recursive: true });
    fs.writeFileSync(path.join(repo, f), body);
    git(repo, null, "add", "-A");
    git(repo, new Date(Date.now() - (30 - i++ * 5) * 60_000).toISOString(), "commit", "-q", "-m", `Add ${f}`);
  }
  fs.writeFileSync(path.join(plain, "todo.txt"), "not a repository\n");
  // GitHub: asked for the old name, search finds nothing but the lookup by name follows the rename (src/github.ts in pr-radar)
  const answer = (asked) => ({ data: { viewer: { login: "you" }, r: { nodes: asked ? [{ number: 1 }] : [] }, repository: { nameWithOwner: NOW, pullRequests: { nodes: PRS } } } });
  fs.writeFileSync(path.join(bin, "answers", `${OLD.replace("/", "--")}.json`), JSON.stringify(answer(false)));
  fs.writeFileSync(path.join(bin, "answers", `${NOW.replace("/", "--")}.json`), JSON.stringify(answer(true)));
  fs.writeFileSync(path.join(bin, "answers", "pr-list.json"), JSON.stringify([{ number: 7, title: "Fix the tax line", url: `https://github.com/${NOW}/pull/7`, state: "MERGED", mergedAt: new Date().toISOString() }]));
  if (windows) {
    fs.writeFileSync(path.join(root, "gh.cs"), GH_EXE);
    execFileSync(path.join(process.env.SystemRoot, "Microsoft.NET", "Framework64", "v4.0.30319", "csc.exe"), ["/nologo", `/out:${path.join(bin, "gh.exe")}`, path.join(root, "gh.cs")], { stdio: "pipe" });
  } else fs.writeFileSync(path.join(bin, "gh"), `#!/bin/sh
# A stand-in for GitHub's gh: the GraphQL call the radar makes, answered from answers/<owner>--<name>.json.
dir=$(dirname "$0")
case "$*" in
  *"api graphql"*)
    o=; n=
    for a in "$@"; do case "$a" in o=*) o=\${a#o=};; n=*) n=\${a#n=};; esac; done
    f="$dir/answers/$o--$n.json"
    if [ -f "$f" ]; then cat "$f"; else echo '{"data":{"viewer":{"login":"you"},"r":{"nodes":[]},"repository":null}}'; fi ;;
  "pr list"*) cat "$dir/answers/pr-list.json" ;;
  *) echo "gh: not faked: $*" >&2; exit 1 ;;
esac
`, { mode: 0o755 });
  // What the latest session has changed and not committed.
  fs.appendFileSync(path.join(repo, "src", "app.ts"), "export const b = 2;\nexport const c = 3;\n");
  // Lobby's own view of the sessions and the projects
  const now = Date.now();
  const sessions = [
    { key: "claude-code:aaaa", harness: "claude-code", sessionId: "aaaa", cwd: repo, origin: "outside", status: "finished", lastEventAt: now - 10 * 60_000, title: "Add the shop pages" },
    { key: "claude-code:bbbb", harness: "claude-code", sessionId: "bbbb", cwd: plain, origin: "outside", status: "finished", lastEventAt: now - 3 * 3600_000, title: "Write the notes" },
    // One of every other agent Lobby connects, as it has them: no title, and Codex's and OpenCode's finished between turns.
    { key: "codex:cccc", harness: "codex", sessionId: "cccc", cwd: repo, origin: "outside", status: "finished", lastEventAt: now - 4 * 60_000 },
    { key: "cursor:dddd", harness: "cursor", sessionId: "dddd", cwd: repo, origin: "outside", status: "idle", lastEventAt: now - 5 * 60_000 },
    { key: "opencode:eeee", harness: "opencode", sessionId: "eeee", cwd: repo, origin: "outside", status: "finished", lastEventAt: now - 6 * 60_000 },
    { key: "antigravity:ffff", harness: "antigravity", sessionId: "ffff", cwd: repo, origin: "outside", status: "idle", lastEventAt: now - 7 * 60_000 },
  ];
  return { home, bin, repo, plain, sessions, projects: { folders: [plain, repo], agents: { [repo]: ["claude-code", "codex", "cursor", "opencode", "antigravity"], [plain]: ["claude-code"] } } };
}

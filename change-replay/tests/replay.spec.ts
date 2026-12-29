import { expect, test, type Page } from "@playwright/test";
import { diffArgs, diffPurpose, logArgs, logPurpose, readLog, readStatus, statusArgs, statusPurpose } from "../src/git";

// End-to-end: the page and the widget in the preview (dev/preview.mjs), on its made-up sessions and projects. The
// query string sets how the preview's stand-ins behave: ?read, ?here, ?nosessions, ?nocommands, ?decline, ?noagent.

let errors: string[] = [];
test.beforeEach(({ page }) => {
  errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (m) => { if (m.type() === "error") errors.push(m.text()); });
});
test.afterEach(() => expect(errors).toEqual([]));

type W = { ran: string[][]; tasks: { prompt: string; data: string; project: string; mode?: string }[]; callTool: (n: string, i: object) => Promise<any> };
const ran = (page: Page) => page.evaluate(() => (window as unknown as W).ran);
const session = (page: Page, text: string) => page.locator(".session", { hasText: text });
const n = (page: Page, tile: string) => page.locator(`.tile.t-${tile} .n`);

test("the newest session from while you were away is picked, and a click reads its folder with git", async ({ page }) => {
  await page.goto("/");
  await expect(page.locator(".away")).toHaveText("2 sessions ran while you were away.");
  await expect(session(page, "Add waitlist SMS reminders")).toHaveClass(/on/);
  await expect(session(page, "Add waitlist SMS reminders").locator(".c-tag")).toHaveText("New");
  await expect(session(page, "Rate-limit").locator(".c-tag")).toHaveCount(0);   // still running
  await expect(page.locator(".unread")).toBeVisible();
  expect(await ran(page)).toEqual([]);                                           // nothing runs without a click
  await page.locator(".read").click();
  await expect(n(page, "commits")).toHaveText("4");
  await expect(n(page, "files")).toHaveText("12");
  await expect(n(page, "add")).toHaveText("+402");
  await expect(n(page, "del")).toHaveText("−18");
  const argv = await ran(page);
  expect(argv).toEqual([logArgs("/Users/you/Projects/harborbook"), statusArgs("/Users/you/Projects/harborbook")]);
  expect(argv.every((a) => a[0] === "/usr/bin/git")).toBe(true);
  // The timeline: start, the four commits in order, what is not committed yet, the last activity.
  await expect(page.locator(".ev")).toHaveCount(7);
  await expect(page.locator(".ev.commit .ev-subject")).toHaveText(["Add a reminders table and its migration", "Send a text an hour before a waitlist slot opens", "Let guests reply STOP to stop reminders", "Document the reminder settings"]);
  await expect(page.locator(".ev.pending .file-right")).toHaveText(["modified", "new"]);
  await expect(page.locator(".ev.commit").last().locator(".file-right").last()).toHaveText("binary");
  await expect(page.locator(".s-meta")).toHaveText("harborbook · waitlist-sms · Claude Code · Finished");
  await expect(page.locator(".s-window")).toContainText("From ");
  // The other harborbook session, a day earlier, gets only its own commit and nothing uncommitted.
  await session(page, "Fix the flaky checkout test").click();
  await expect(n(page, "commits")).toHaveText("1");
  await expect(page.locator(".ev.pending")).toHaveCount(0);
  expect(await ran(page)).toHaveLength(2);                                       // the same folder is not read again
});

test("every agent's sessions have its name, an unknown one's too, and a Windows folder is found in its project", async () => {
  (globalThis as unknown as { window: object }).window ??= { lobby: {} };
  const { agentName, folderName, placeOf, title } = await import("../src/replay");
  const rec = (harness: string, title?: string) => ({ harness, title }) as SessionRecord;
  expect(["claude-code", "codex", "cursor", "opencode", "antigravity", "made-up-agent"].map(agentName)).toEqual(["Claude Code", "Codex", "Grok Build", "OpenCode", "Antigravity", "made-up-agent"]);
  expect([rec("opencode"), rec("cursor", " "), rec("claude-code", "Fix it")].map(title)).toEqual(["OpenCode session", "Grok Build session", "Fix it"]);
  const shop = { id: "s", name: "shop", harnesses: [], places: [{ folder: "C:\\work\\shop", branch: null, worktree: false }] } as Project;
  expect(placeOf("C:\\work\\shop\\api", [shop])).toEqual({ folder: "C:\\work\\shop", name: "shop" });
  expect(placeOf("C:\\work\\shopping", [shop])).toBeUndefined();
  expect([folderName("C:\\work\\shop\\"), folderName("/a/b/"), folderName("/a/b\\c")]).toEqual(["shop", "b", "b\\c"]);
});

test("a click on a session never read reads it; a folder outside git says so", async ({ page }) => {
  await page.goto("/");
  await session(page, "canvas grain").click();
  await expect(page.locator(".ev.problem")).toHaveText(/^This session ran in a folder that isn't in a git repository, so there are no commits to replay\./);
  await expect(page.locator(".session", { hasText: "sketches" }).locator(".session-changes")).toHaveText("Not in a git repository");
  await expect(n(page, "commits")).toHaveText("0");
  await expect(page.locator(".summarize")).toBeDisabled();
  await session(page, "Rate-limit").click();
  await expect(n(page, "commits")).toHaveText("1");
  await expect(page.locator(".ev.pending .file-path")).toHaveText(["src/middleware/limit.ts", "README.md", "src/routes/export-old.ts → src/routes/export-v1.ts"]);
  await expect(page.locator(".ev.edge").last()).toContainText("Running now");
});

test("Read all reads each folder once; a declined command stops it quietly", async ({ page }) => {
  await page.goto("/");
  await page.locator(".read-all").click();
  await expect(session(page, "Tidy the README").locator(".session-changes")).toHaveText("No changes");
  await expect(session(page, "Rate-limit").locator(".session-changes")).toHaveText("1 commit · 5 files");
  expect((await ran(page)).filter((a) => a[3] === "log").map((a) => a[2]).sort()).toEqual(["clipdeck", "harborbook", "sketches", "tidepool-api"].map((p) => `/Users/you/Projects/${p}`));
  await page.goto("/?decline");
  await page.locator(".read-all").click();
  await expect.poll(() => ran(page)).toHaveLength(1);
  await expect(page.locator(".notice")).toBeHidden();
});

test("Summarize reads the session's diff, then asks a read-only agent task on the project, other people's words in data", async ({ page }) => {
  await page.goto("/?read");
  await expect(n(page, "commits")).toHaveText("4");
  await page.locator(".summarize").click();
  await expect(page.locator(".summary-body .check")).toHaveText(/^Check: quiet-hours\.ts is new/);
  await expect(page.locator(".summary-body li")).toHaveCount(4);
  await expect(page.locator(".summary-body")).not.toContainText("Let me look");   // only the answer, not the agent on its way
  await expect(page.locator(".summarize")).toHaveText("Summarize again");
  const argv = await ran(page);
  const first = (await page.evaluate(() => (window as unknown as W).callTool("what_changed", {}))).sessions.find((s: any) => s.title === "Add waitlist SMS reminders").commits[0].hash;
  expect(argv).toHaveLength(1);
  expect(argv[0].slice(0, 8)).toEqual(diffArgs("/Users/you/Projects/harborbook", "x").slice(0, 8));
  expect(argv[0][8].startsWith(first)).toBe(true);
  expect(argv[0][8].endsWith("^")).toBe(true);
  expect(argv[0]).toHaveLength(9);                                               // the latest session: to the files as they are now
  const tasks = await page.evaluate(() => (window as unknown as W).tasks);
  expect(tasks).toHaveLength(1);
  expect(tasks[0].project).toBe("/Users/you/Projects/harborbook");
  expect(tasks[0].mode).toBeUndefined();
  expect(tasks[0].prompt).not.toContain("waitlist");
  expect(tasks[0].data).toContain("Session title: Add waitlist SMS reminders");
  expect(tasks[0].data).toContain("Let guests reply STOP to stop reminders");
  expect(tasks[0].data).toContain("untracked src/waitlist/quiet-hours.ts");
  expect(tasks[0].data).toContain("diff --git");
  // Kept: back on the page later, the summary is there.
  await page.reload();
  await session(page, "Add waitlist SMS reminders").click();
  await expect(page.locator(".summary-when")).toHaveText("written just now");
});

test("an older session's diff ends at its last commit", async ({ page }) => {
  await page.goto("/?read");
  await session(page, "Fix the flaky checkout test").click();
  await page.locator(".summarize").click();
  await expect(page.locator(".summary")).toBeVisible();
  const argv = await ran(page);
  expect(argv[0]).toHaveLength(10);
  expect(argv[0][8]).toBe(`${argv[0][9]}^`);
});

test("switched-off permissions are asked for in Lobby's dialog", async ({ page }) => {
  await page.goto("/?nosessions");
  await expect(page.locator(".notice")).toContainText("needs to see them");
  await page.locator(".notice .c-btn.primary").click();
  await expect(page.locator(".session")).toHaveCount(5);
  await page.goto("/?nocommands");
  await page.locator(".read").click();
  await expect(page.locator(".notice")).toContainText("commands switched off");
  await page.locator(".notice .c-btn.primary").click();
  await expect(n(page, "commits")).toHaveText("4");
  await page.goto("/?noagent&read");
  await page.locator(".summarize").click();
  await expect(page.locator(".notice")).toContainText("summarize its changes");
  await page.locator(".notice .c-btn.primary").click();
  await expect(page.locator(".summary")).toBeVisible();
});

test("what_changed gives the last read, by hours and folder", async ({ page }) => {
  await page.goto("/?read");
  const call = (input: object) => page.evaluate((i) => (window as unknown as W).callTool("what_changed", i), input);
  const day = await call({});
  expect(day.hours).toBe(24);
  expect(day.sessions.map((s: any) => s.title)).toEqual(["Rate-limit the export endpoint", "Add waitlist SMS reminders", "Tidy the README", "Try a canvas grain shader"]);
  const sms = day.sessions[1];
  expect(sms.totals).toEqual({ commits: 4, files: 12, linesAdded: 402, linesRemoved: 18 });
  expect(sms.notCommitted).toEqual(["modified: src/waitlist/remind.ts", "untracked: src/waitlist/quiet-hours.ts"]);
  expect(sms.startKnown).toBe(true);
  expect(day.sessions[3].problem).toMatch(/isn't in a git repository/);
  const week = await call({ hours: 72, folder: "/Users/you/Projects/harborbook/" });
  expect(week.sessions.map((s: any) => s.title)).toEqual(["Add waitlist SMS reminders", "Fix the flaky checkout test"]);
  expect(week.sessions[1].notCommitted).toBeNull();
  expect(week.sessions[1].commits.map((c: any) => c.subject)).toEqual(["Wait for the payment frame before clicking Pay"]);
});

test("the widget shows the sessions from while you were away and their commits", async ({ page }) => {
  await page.goto("/widget.html");
  await expect(page.locator(".sessions .n")).toHaveText("2");
  await expect(page.locator(".commits .n")).toHaveText("–");
  await expect(page.locator(".sub")).toHaveText("1 session running now");
  await page.goto("/widget.html?read");
  await expect(page.locator(".commits .n")).toHaveText("4");
  await page.goto("/widget.html?here");
  await expect(page.locator(".sessions .n")).toHaveText("0");
});

test("git's output is read as it comes", () => {
  const log = "\x1eaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa\x1f1700000000\x1fFix: a\x1fb\n\n3\t1\tsrc/a.ts\n-\t-\tlogo.png\n2\t0\tsrc/{old => new}/c.ts\n"
    + "\x1ebbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb\x1f1700000100\x1fEmpty\n";
  const commits = readLog(log);
  expect(commits).toEqual([
    { hash: "a".repeat(40), at: 1700000000000, subject: "Fix: a\x1fb", files: [{ path: "src/a.ts", add: 3, del: 1 }, { path: "logo.png", add: null, del: null }, { path: "src/{old => new}/c.ts", add: 2, del: 0 }] },
    { hash: "b".repeat(40), at: 1700000100000, subject: "Empty", files: [] },
  ]);
  expect(readLog("")).toEqual([]);
  const st = readStatus("## feature/x...origin/feature/x [ahead 1]\0 M a.ts\0A  b.ts\0R  new.ts\0old.ts\0?? n/c.ts\0 D gone.ts\0UU both.ts\0");
  expect(st).toEqual({ branch: "feature/x", files: [
    { path: "a.ts", state: "modified" }, { path: "b.ts", state: "added" }, { path: "new.ts", state: "renamed", from: "old.ts" },
    { path: "n/c.ts", state: "untracked" }, { path: "gone.ts", state: "deleted" }, { path: "both.ts", state: "conflict" },
  ] });
  expect(readStatus("## No commits yet on main\0?? x\0").branch).toBe("main");
  expect(readStatus("## HEAD (no branch)\0").branch).toBeNull();
});

test("each command fits Lobby's dialog, with a long folder and name", () => {
  const folder = "/Users/someone-with-a-long-name/Projects/clients/an-agency/a-very-long-project-name-indeed";
  const name = "a-very-long-project-name-indeed-and-then-some-more-words-on-the-end-of-it-so-it-goes-past-the-limit";
  for (const [argv, purpose] of [[logArgs(folder), logPurpose(name)], [statusArgs(folder), statusPurpose(name)], [diffArgs(folder, "a".repeat(40) + "^", "b".repeat(40)), diffPurpose(name)]] as const) {
    expect(purpose.length).toBeLessThanOrEqual(120);
    const rows = ["Change replay wants to run a command.", `It says: ${purpose}.`, ...argv.map((a, i) => (i ? "Argument: " : "Program: ") + JSON.stringify(a)), "Folder: /Users/someone/Library/Application Support/Lobby/microapp-data/change-replay/work", "", "Always runs this exact command without asking again. Stop it in Settings."]
      .reduce((n, line) => n + Math.max(1, Math.ceil(line.length / 40)), 0);
    expect(rows).toBeLessThanOrEqual(40);
  }
});

// Follow-ups (ADR 0068): the summary's session is kept; a question goes to the same agent and its answer is kept.
test("after a summary the person asks about the changes on the same session; the answer is kept, Done ends it", async ({ page }) => {
  type X = { tasks: { keep?: boolean; prompt: string; followUpOf?: string }[]; ended: string[] };
  await page.goto("/?read");
  await page.locator(".summarize").click();
  await expect(page.locator(".summarize")).toHaveText("Summarize again");
  expect((await page.evaluate(() => (window as unknown as X).tasks))[0].keep).toBe(true);
  await expect(page.locator(".follow")).toBeVisible();

  await page.locator(".ask").fill("Why quiet hours?");
  await page.locator(".ask-go").click();
  await expect(page.locator(".ask-q")).toHaveText(["Why quiet hours?"]);
  await expect(page.locator(".ask-a")).toHaveText(["Quiet hours stop texts at night."]);
  const tasks = await page.evaluate(() => (window as unknown as X).tasks);
  expect(tasks[1]).toMatchObject({ prompt: "Why quiet hours?", followUpOf: "t1" });
  await expect(page.locator(".ask")).toHaveValue("");

  // Kept with the summary.
  await page.reload();
  await session(page, "Add waitlist SMS reminders").click();
  await expect(page.locator(".ask-q")).toHaveText(["Why quiet hours?"]);
  await expect(page.locator(".follow")).toBeHidden();   // a new page has no session open

  await page.locator(".summarize").click();
  await expect(page.locator(".follow")).toBeVisible();
  await page.locator(".ask-end").click();
  await expect(page.locator(".follow")).toBeHidden();
  expect(await page.evaluate(() => (window as unknown as X).ended)).toEqual(["t1"]);
});

test("a question on a closed session says so", async ({ page }) => {
  await page.goto("/?read&closed");
  await page.locator(".summarize").click();
  await page.locator(".ask").fill("Why?");
  await page.locator(".ask-go").click();
  await expect(page.locator(".notice")).toContainText("The agent's session has closed. Summarize again to ask about it.");
  await expect(page.locator(".follow")).toBeHidden();
});

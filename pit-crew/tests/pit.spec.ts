import { expect, test, type Page } from "@playwright/test";
import { branchOf, diffArgs, logArgs, prArgs, readDiff, readLog, readPrs, repoOf } from "../src/git";
import { dayStats, emptyBook, grade, guessPoints, pitPoints, settle, step, workOf, type Bet } from "../src/rules";

// End-to-end: the page and the widget in the preview (dev/preview.mjs), on its made-up sessions and projects; and the
// rules and readers on their own. The query string sets how the preview's stand-ins behave: ?seed, ?decline, ?nospend.

let errors: string[] = [];
test.beforeEach(({ page }) => {
  errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (m) => { if (m.type() === "error") errors.push(m.text()); });
});
test.afterEach(() => expect(errors).toEqual([]));

type W = { ran: string[][]; published: { event: string; data: any }[]; links: string[]; spend: any; setStatus: (k: string, s: string, tool?: string) => void; addSession: (id: string, project: string, title: string) => void; callTool: (n: string, i: object) => Promise<any> };
const ran = (page: Page) => page.evaluate(() => (window as unknown as W).ran);
const published = (page: Page) => page.evaluate(() => (window as unknown as W).published.map((p) => p.event));
const setStatus = (page: Page, key: string, status: string, tool?: string) => page.evaluate(([k, s, t]) => (window as unknown as W).setStatus(k!, s!, t), [key, status, tool]);
const car = (page: Page, text: string) => page.locator(".car", { hasText: text });
const ROOT = "/Users/you/Projects/";

test("the sessions at work line up as cars, and Read the track moves them on their git work", async ({ page }) => {
  await page.goto("/");
  await expect(page.locator(".car")).toHaveCount(3);
  await expect(page.locator(".track-empty")).toBeHidden();
  await expect(car(page, "Add waitlist SMS reminders").locator(".work")).toHaveText("On the grid: its folder isn't read yet");
  expect(await ran(page)).toEqual([]);                                   // nothing runs without a click or live timing
  await page.locator(".read-track").click();
  await expect(car(page, "Move the map tiles").locator(".work")).toHaveText("Lap 3.7 · 0 commits · 681 lines · 3 files");
  const argv = await ran(page);
  expect(argv).toContainEqual(logArgs(ROOT + "tidepool"));
  expect(argv).toContainEqual(diffArgs(ROOT + "ledgerline"));
  expect(argv.every((a) => a[0] === "/usr/bin/git")).toBe(true);
  // The car with the most work leads.
  await expect(page.locator(".car .pos").first()).toHaveText("1");
  await expect(page.locator(".car .name").first()).toHaveText("Move the map tiles to a worker");
});

test("another agent's car goes by its agent and folder, and has no resume command and no cost to bet on", async ({ page }) => {
  await page.goto("/");
  await page.evaluate(() => {
    const w = window as unknown as W & { addSession(id: string, project: string, title: string, harness: string): void };
    w.addSession("oc", "tidepool", "", "opencode");
    w.setStatus("claude-code:oc", "waiting", "bash");
  });
  await expect(car(page, "OpenCode in tidepool")).toBeVisible();
  await expect(page.locator(".watch", { hasText: "OpenCode in tidepool" })).toBeVisible();
  await expect(page.locator(".watch", { hasText: "OpenCode in tidepool" }).locator(".resume")).toHaveCount(0);
  await car(page, "OpenCode in tidepool").getByRole("button", { name: /bet/i }).click();
  await expect(page.locator(".g-cost")).toBeDisabled();
  await expect(page.locator(".why")).toContainText("the cost of a Claude Code run only");
});

test("a session that waits on you pits with a stopwatch, and answering it scores the stop", async ({ page }) => {
  await page.goto("/");
  await expect(page.locator(".pit-empty")).toBeVisible();
  await setStatus(page, "claude-code:s2", "waiting", "Bash");
  await expect(page.locator(".watch")).toHaveCount(1);
  await expect(page.locator(".watch .sub")).toHaveText("ledgerline · waits to use Bash");
  await expect(car(page, "Rate-limit").locator(".state")).toContainText("In the pit 0:0");
  await expect(page.locator(".radio")).toHaveText(/is in the pit/);
  await page.waitForTimeout(1200);
  await setStatus(page, "claude-code:s2", "running");
  await expect(page.locator(".watch")).toHaveCount(0);
  await expect(page.locator(".stop")).toHaveCount(1);
  await expect(page.locator(".stop .medal")).toHaveText(/^Lightning \+\d+$/);
  await expect(page.locator(".s-stops .n")).toHaveText("1");
  await expect(page.locator(".s-points .n")).not.toHaveText("0");
  expect(await published(page)).toEqual(["pit-in", "pit-out"]);
  const out = await page.evaluate(() => (window as unknown as W).published[1].data);
  expect(out).toMatchObject({ session: "claude-code:s2", clocked: true, title: "Rate-limit the export API" });
  expect(out.seconds).toBeGreaterThanOrEqual(1);
  // The widget shows the same race.
  await page.goto("/widget.html");
  await expect(page.locator(".points .n")).not.toHaveText("0");
  await expect(page.locator(".sub")).toHaveText(/^1 pit stop today · best \d+ s$/);
});

test("a bet on a run settles from git and Spend meter once the run finishes", async ({ page }) => {
  await page.goto("/");
  await page.evaluate(() => (window as unknown as W).addSession("s9", "harborbook", "Add the reminder settings page"));
  await expect(car(page, "reminder settings")).toHaveCount(1);
  await car(page, "reminder settings").locator(".bet-open").click();
  await expect(page.locator(".betbox")).toBeVisible();
  await expect(page.locator(".g-min")).toBeEnabled();                     // Pit crew saw this run start
  await page.locator(".g-min").fill("1");
  await page.locator(".g-files").fill("2");
  await page.locator(".g-cost").fill("0.50");
  await page.locator(".bet-go").click();
  await expect(page.locator(".betbox")).toBeHidden();
  await expect(car(page, "reminder settings").locator(".mybet")).toHaveText("Your bet: 1 min · 2 files · $0.50");
  await expect(page.locator(".bet .work")).toHaveText("Still racing");
  await setStatus(page, "claude-code:s9", "idle");
  await expect(page.locator(".fin", { hasText: "reminder settings" })).toHaveCount(1);
  await expect(page.locator(".radio")).toHaveText(/chequered flag/);
  await expect(page.locator(".bet .work")).toHaveText("Finished. Read the track to count its files.");
  // Spend meter reads again: the project spent 40 cents more since the bet.
  await page.evaluate(() => { const w = window as unknown as W; w.spend = { asOf: new Date(Date.now() + 1000).toISOString(), today: { ...w.spend.today, costUsd: 4.6 } }; });
  await page.locator(".read-track").click();
  await expect(page.locator(".bet .pts")).toHaveText(/^\+\d+$/);
  await expect(page.locator(".bet .work").filter({ hasText: "Cost" })).toHaveText("Cost $0.40 (you said $0.50) +60");
  await expect(page.locator(".bet .work").filter({ hasText: "Touched" })).toHaveText(/^Touched \d+ files? \(you said 2 files\) \+\d+$/);
  await expect(page.locator(".bet-total")).toHaveText(/points from 1 bet$/);
  expect(await published(page)).toEqual(["race-finished"]);
});

test("Return in a field places the bet too, and a guess outside a field's limits places none", async ({ page }) => {
  await page.goto("/");
  await car(page, "Rate-limit the export API").locator(".bet-open").click();
  await page.locator(".g-files").fill("-3");
  await page.locator(".bet-go").click();
  await page.locator(".g-files").press("Enter");
  await expect(page.locator(".betbox")).toBeVisible();
  await expect(page.locator(".bet")).toHaveCount(0);
  await page.locator(".g-files").fill("4");
  await page.locator(".g-files").press("Enter");
  await expect(page.locator(".betbox")).toBeHidden();
  await expect(car(page, "Rate-limit the export API").locator(".mybet")).toHaveText("Your bet: 4 files");
  await expect(page.locator(".bet")).toHaveCount(1);
});

test("a finished run's branch finds its merged pull request: the chequered flag", async ({ page }) => {
  await page.goto("/");
  await page.locator(".read-track").click();
  await expect(car(page, "Add waitlist SMS reminders").locator(".work")).toContainText("Lap");
  await setStatus(page, "claude-code:s1", "finished");
  const fin = page.locator(".fin", { hasText: "Add waitlist SMS reminders" });
  await fin.locator(".look-pr").click();
  await expect(fin.locator(".flag")).toHaveText("Chequered flag. Merged: #77 Waitlist SMS reminders");
  await fin.locator(".prlink").click();
  expect(await page.evaluate(() => (window as unknown as W).links)).toEqual(["https://github.com/harborbook/app/pull/77"]);
  expect((await ran(page)).slice(-1)[0]).toEqual(prArgs("harborbook/app", "waitlist-sms"));
});

test("saying Don't run to git leaves the cars where they are and says so", async ({ page }) => {
  await page.goto("/?decline");
  await page.locator(".read-track").click();
  await expect(page.locator(".notice-text")).toHaveText("You chose not to run git, so the cars stay where they are.");
  await expect(car(page, "Move the map tiles").locator(".work")).toHaveText("On the grid: its folder isn't read yet");
});

test("without Spend meter a bet can't guess cost; a run seen already under way can't be bet on for length", async ({ page }) => {
  await page.goto("/?nospend");
  await car(page, "Move the map tiles").locator(".bet-open").click();
  await expect(page.locator(".g-cost")).toBeDisabled();
  await expect(page.locator(".g-min")).toBeDisabled();
  await expect(page.locator(".why")).toContainText("add Spend meter");
  await page.locator(".bet-go").click();
  await expect(page.locator(".why")).toHaveText("Guess at least one: run length, files or cost.");
});

test("the pit_board tool reports the race without running anything", async ({ page }) => {
  await page.goto("/?seed");
  await setStatus(page, "claude-code:s2", "waiting", "Bash");
  const board = await page.evaluate(() => (window as unknown as W).callTool("pit_board", {}));
  expect(board.cars).toHaveLength(3);
  expect(board.cars.find((c: any) => c.title === "Rate-limit the export API")).toMatchObject({ waitingOn: "Bash", status: "waiting" });
  expect(board.today.pitStops).toBe(5);
  expect(board.finished[0].pr).toEqual({ url: "https://github.com/harborbook/app/pull/88", merged: false });
  const only = await page.evaluate(() => (window as unknown as W).callTool("pit_board", { project: "ledgerline" }));
  expect(only.cars.map((c: any) => c.title)).toEqual(["Rate-limit the export API"]);
  expect(await ran(page)).toEqual([]);
});

test("the widget shows the longest pit stopwatch, or the cars racing", async ({ page }) => {
  await page.goto("/widget.html");
  await expect(page.locator(".face")).toHaveText("3");
  await expect(page.locator(".what")).toHaveText("cars racing, none waits on you");
  await setStatus(page, "claude-code:s3", "waiting");
  await expect(page.locator(".face")).toHaveClass(/pit/);
  await expect(page.locator(".face")).toHaveText(/^0:0\d$/);
  await expect(page.locator(".what")).toHaveText("In the pit: Move the map tiles to a worker");
});

// ---------------------------------------------------------------------------------------------------------------
// The rules and readers on their own

const rec = (key: string, status: SessionRecord["status"], at: number, extra: Partial<SessionRecord> = {}): SessionRecord =>
  ({ key, harness: "claude-code", sessionId: key, cwd: "/p", title: "T", origin: "outside", status, lastEventAt: at, ...extra });

test("rules: a run opens on work, pits on waiting, scores the stop on resuming and ends on idle", () => {
  const t0 = 1_000_000_000_000;
  let b = emptyBook();
  b = step(b, [rec("a", "idle", t0 - 5000)], t0, false).book;
  expect(Object.keys(b.runs)).toEqual([]);
  let r = step(b, [rec("a", "running", t0 + 1000)], t0 + 1500, true);
  expect(r.happened.map((h) => h.type)).toEqual(["start"]);
  expect(r.book.runs.a).toMatchObject({ start: t0 + 1000, known: true });
  r = step(r.book, [rec("a", "waiting", t0 + 60_000, { waitingTool: "Bash" })], t0 + 61_000, true);
  expect(r.book.runs.a.pit).toEqual({ from: t0 + 60_000, clocked: true, tool: "Bash" });
  r = step(r.book, [rec("a", "running", t0 + 80_000)], t0 + 80_500, true);
  expect(r.book.pits).toHaveLength(1);
  expect(r.book.pits[0]).toMatchObject({ from: t0 + 60_000, to: t0 + 80_000, clocked: true });
  // The same feed again changes nothing: the page and the widget can both step.
  expect(step(r.book, [rec("a", "running", t0 + 80_000)], t0 + 81_000, true).happened).toEqual([]);
  r = step(r.book, [rec("a", "idle", t0 + 300_000)], t0 + 300_100, true);
  expect(r.happened.map((h) => h.type)).toEqual(["finish"]);
  expect(r.book.done[0]).toMatchObject({ end: t0 + 300_000, pits: 1, pitMs: 20_000 });
  // A resume first seen in a feed after a gap is not clocked.
  let g = step(emptyBook(), [rec("b", "waiting", t0)], t0 + 1000, false).book;
  g = step(g, [rec("b", "running", t0 + 3_600_000)], t0 + 3_600_000, false).book;
  expect(g.pits[0].clocked).toBe(false);
  expect(dayStats(g.pits, t0 + 3_600_000).stops).toBe(0);
});

test("rules: points for pit stops and guesses, and a bet settles only when its reads are in", () => {
  expect(pitPoints(0)).toBe(100);
  expect(pitPoints(30_000)).toBe(50);
  expect(grade(10_000).tier).toBe("gold");
  expect(grade(400_000).name).toBe("Asleep at the wall");
  expect([guessPoints(10, 10.5), guessPoints(10, 12), guessPoints(10, 14), guessPoints(10, 30), guessPoints(0, 0)]).toEqual([100, 60, 25, 0, 100]);
  const run = { id: "r", key: "k", title: "T", cwd: "/p", harness: "claude-code", start: 0, known: true, end: 20 * 60_000, pit: null, pits: 0, pitMs: 0 };
  const bet: Bet = { id: "b", runId: "r", key: "k", title: "T", cwd: "/p", placedAt: 0, minutes: 16, files: 3, cost: 1, costBase: 2, costDay: "d" };
  const read = { at: 21 * 60_000, branch: "x", commits: [{ hash: "abcdef1", at: 60_000, subject: "s", files: [{ path: "a", add: 5, del: 1 }, { path: "b", add: 1, del: 0 }] }], diff: [{ path: "c", add: 2, del: 0 }] };
  expect(settle(bet, run, undefined, null, 21 * 60_000).settled).toBeUndefined();     // still waiting on git
  const s = settle(bet, run, read, { asOf: 22 * 60_000, day: "d", costUsd: 3.1 }, 22 * 60_000).settled!;
  expect(s.minutes).toEqual({ guess: 16, actual: 20, points: 60 });
  expect(s.files).toEqual({ guess: 3, actual: 3, points: 100 });
  expect(s.cost).toEqual({ guess: 1, actual: 1.1, points: 100 });
  expect(s.points).toBe(260);
  expect(workOf(run, read, 0)).toMatchObject({ commits: 1, lines: 9, files: 3, distance: 34 });
  const late = settle({ ...bet, cost: undefined }, run, undefined, null, 26 * 3600_000).settled!;
  expect(late.files).toBeNull();
  expect(late.notes[0]).toContain("wasn't read");
});

test("readers: git's log, diff and branch, the remote, and gh's pull requests", () => {
  const log = readLog("\x1eabc1234\x1f1700000000\x1fHEAD -> feat/x, origin/feat/x\x1fAdd x\n\n3\t1\tsrc/x.ts\n-\t-\timg.png\n\x1edef5678\x1f1699990000\x1f\x1fOlder\n\n1\t0\tREADME.md\n");
  expect(log.branch).toBe("feat/x");
  expect(log.commits).toHaveLength(2);
  expect(log.commits[0].files).toEqual([{ path: "src/x.ts", add: 3, del: 1 }, { path: "img.png", add: 0, del: 0 }]);
  expect(branchOf("HEAD, origin/main")).toBeNull();
  expect(readDiff("2\t0\ta.ts\n-\t-\tb.bin\n")).toEqual([{ path: "a.ts", add: 2, del: 0 }, { path: "b.bin", add: 0, del: 0 }]);
  expect(repoOf("https://github.com/acme/app.git\n")).toBe("acme/app");
  expect(repoOf("ssh://git" + "@github.com/acme/app")).toBe("acme/app");
  expect(repoOf("https://gitlab.com/acme/app")).toBeUndefined();
  expect(readPrs('[{"number":2,"title":"b","url":"https://github.com/a/b/pull/2","state":"OPEN","mergedAt":null},{"number":1,"title":"a","url":"https://github.com/a/b/pull/1","state":"MERGED","mergedAt":"2026-12-17T10:00:00Z"}]').map((p) => p.number)).toEqual([1, 2]);
  expect(readPrs("not json")).toEqual([]);
});

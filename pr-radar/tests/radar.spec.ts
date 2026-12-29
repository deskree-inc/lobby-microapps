import { expect, test, type Page } from "@playwright/test";
import { ghProblem, prArgs, prPurpose, readPrs, remotePurpose, repoOf, type Pr } from "../src/github";
import { message, whatsNew } from "../src/news";

// End-to-end: the page and the widget in the preview (dev/preview.mjs), on its made-up projects. The query string
// sets how the preview's stand-ins behave: ?watched, ?nosessions, ?nocommands, ?decline, ?nogh, ?noauth.

let errors: string[] = [];
test.beforeEach(({ page }) => {
  errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (m) => { if (m.type() === "error") errors.push(m.text()); });
});
test.afterEach(() => expect(errors).toEqual([]));

const tile = (page: Page, filter: string) => page.locator(`.tile[data-filter="${filter}"]`);
const ran = (page: Page) => page.evaluate(() => (window as unknown as { ran: string[][] }).ran);

test("Watch all reads each remote, then each GitHub repository once", async ({ page }) => {
  await page.goto("/");
  await expect(page.locator(".empty")).toHaveText("Watch a project on the right to see its pull requests.");
  await page.locator(".watch-all").click();
  await expect(tile(page, "needs-review").locator(".n")).toHaveText("4");
  await expect(tile(page, "failing").locator(".n")).toHaveText("3");
  await expect(tile(page, "mine").locator(".n")).toHaveText("4");
  await expect(tile(page, "all").locator(".n")).toHaveText("10");
  const argv = await ran(page);
  expect(argv.filter((a) => a[0] === "/usr/bin/git")).toHaveLength(5);
  expect(argv.filter((a) => a[1] === "gh").map((a) => a.find((x) => x.startsWith("r="))).sort())
    .toEqual(["r=repo:clipdeck/clipdeck is:pr is:open review-requested:@me", "r=repo:harbor-labs/harborbook is:pr is:open review-requested:@me", "r=repo:harbor-labs/tidepool-api is:pr is:open review-requested:@me"]);
  // Projects not on GitHub say so.
  await expect(page.locator(".project", { hasText: "sketches" }).locator(".project-sub")).toHaveText("Not on GitHub");
  await expect(page.locator(".project", { hasText: "ledger-cli" }).locator(".project-sub")).toHaveText("Not on GitHub");
  // Reviews waiting is the list shown first: never one of the person's own.
  await expect(page.locator(".pr")).toHaveCount(4);
  await expect(page.locator(".pr", { hasText: "Waitlist texts" })).toHaveCount(0);
});

test("the tiles filter the list, and failing checks are named with their links", async ({ page }) => {
  await page.goto("/?watched");
  await page.locator(".refresh").click();
  await expect(tile(page, "all").locator(".n")).toHaveText("10");
  await tile(page, "failing").click();
  await expect(page.locator(".pr")).toHaveCount(3);
  const row = page.locator(".pr", { hasText: "Bump the payments SDK" });
  await expect(row.locator(".pr-failing")).toHaveText("Failing: unit, ci/circleci: build");
  await row.locator(".pr-failing .link", { hasText: "unit" }).click();
  await row.locator(".pr-link").click();
  expect(await page.evaluate(() => (window as unknown as { opened: string[] }).opened)).toEqual(["https://github.com/harbor-labs/harborbook/actions/runs/2", "https://github.com/harbor-labs/harborbook/pull/398"]);
  await tile(page, "mine").click();
  await expect(page.locator(".pr")).toHaveCount(4);
  await expect(page.locator(".pr", { hasText: "Draft: nightly report" }).locator(".c-tag")).toHaveText("Draft");
});

test("Unwatch drops a repository from the counts", async ({ page }) => {
  await page.goto("/?watched");
  await page.locator(".refresh").click();
  await expect(tile(page, "all").locator(".n")).toHaveText("10");
  await page.locator(".project", { hasText: "harborbook" }).locator(".c-switch").click();
  await expect(tile(page, "all").locator(".n")).toHaveText("5");
  await expect(tile(page, "needs-review").locator(".n")).toHaveText("2");
});

test("the tool gives the last read, filtered", async ({ page }) => {
  await page.goto("/?watched");
  const before = await page.evaluate(() => (window as unknown as { callTool: (n: string, i: object) => Promise<{ readAt: string | null; prs: unknown[] }> }).callTool("list_prs", {}));
  expect(before.readAt).toBeNull();
  await page.locator(".refresh").click();
  await expect(tile(page, "all").locator(".n")).toHaveText("10");
  const call = (input: object) => page.evaluate((i) => (window as unknown as { callTool: (n: string, i: object) => Promise<{ total: number; prs: { number: number; yours: boolean; failingChecks: string[] }[] }> }).callTool("list_prs", i), input);
  expect((await call({ filter: "needs-review" })).prs.map((p) => p.number).sort()).toEqual([1199, 405, 412, 85].sort());
  expect((await call({ filter: "failing", repo: "harbor-labs/harborbook" })).prs.map((p) => [p.number, p.failingChecks])).toEqual([[409, ["e2e (webkit)", "lint"]], [398, ["unit", "ci/circleci: build"]]]);
  expect((await call({ filter: "mine" })).prs.every((p) => p.yours)).toBe(true);
  expect((await call({})).total).toBe(10);
});

test("the widget shows the counts the page read", async ({ page }) => {
  await page.goto("/?watched");
  await page.locator(".refresh").click();
  await expect(tile(page, "all").locator(".n")).toHaveText("10");
  await page.setViewportSize({ width: 316, height: 150 });
  await page.goto("/widget.html");
  await expect(page.locator(".reviews .n")).toHaveText("4");
  await expect(page.locator(".failing .n")).toHaveText("3");
  await expect(page.locator(".sub")).toHaveText("10 open · just now");
});

test("sessions off: the page asks, and lists the projects once allowed", async ({ page }) => {
  await page.goto("/?nosessions");
  await expect(page.locator(".notice")).toContainText("needs to see your agent sessions");
  await page.locator(".notice .c-btn", { hasText: "Allow" }).click();
  await expect(page.locator(".notice")).toBeHidden();
  await expect(page.locator(".project")).toHaveCount(5);
});

test("commands off: the page asks, and goes on once allowed", async ({ page }) => {
  await page.goto("/?nocommands");
  await page.locator(".project", { hasText: "clipdeck" }).locator(".c-switch").click();
  await expect(page.locator(".notice")).toContainText("commands switched off");
  await page.locator(".notice .c-btn", { hasText: "Allow" }).click();
  await expect(page.locator(".project", { hasText: "clipdeck" }).locator(".project-sub")).toHaveText("clipdeck/clipdeck");
  await expect(tile(page, "all").locator(".n")).toHaveText("3");
});

test("Don't run stops quietly", async ({ page }) => {
  await page.goto("/?decline");
  await page.locator(".project", { hasText: "clipdeck" }).locator(".c-switch").click();
  await expect(page.locator(".project", { hasText: "clipdeck" }).locator(".c-switch")).toHaveAttribute("aria-checked", "false");
  await expect(page.locator(".notice")).toBeHidden();
});

test("gh missing or signed out is said beside the repository", async ({ page }) => {
  await page.goto("/?watched&nogh");
  await page.locator(".refresh").click();
  await expect(page.locator(".group-problem").first()).toContainText("isn't installed");
  await page.goto("/?watched&noauth");
  await page.locator(".refresh").click();
  await expect(page.locator(".group-problem").first()).toContainText("gh auth login");
});

// Lobby refuses a command its dialog can't show in 40 rows of 40 columns, or a purpose over 120 characters
// (run-command.ts there): the longest names GitHub allows still fit.
test("the longest repository's command fits Lobby's dialog", () => {
  const repo = `${"o".repeat(39)}/${"n".repeat(100)}`;
  const lines = ["PR radar wants to run a command.", `It says: ${prPurpose(repo)}.`, ...prArgs(repo).map((a, i) => (i ? "Argument: " : "Program: ") + JSON.stringify(a)),
    "Folder: /Users/someone-with-a-long-name/Library/Application Support/Lobby/microapp-data/pr-radar/work", "", "Always runs this exact command without asking again. Stop it in Settings."];
  expect(lines.reduce((n, l) => n + Math.max(1, Math.ceil(l.length / 40)), 0)).toBeLessThanOrEqual(40);
  expect(prPurpose(repo).length).toBeLessThanOrEqual(120);
  expect(remotePurpose("x".repeat(200)).length).toBeLessThanOrEqual(120);
});

test("readers", () => {
  // (the user's part split off, so no address-like text sits in the repository)
  const at = (user: string, rest: string) => `${user}@${rest}`;
  expect(repoOf(at("git", "github.com:a-b/c.d.git"))).toBe("a-b/c.d");
  expect(repoOf("https://github.com/a/b\n")).toBe("a/b");
  expect(repoOf(`ssh://${at("git", "github.com/a/b.git")}`)).toBe("a/b");
  expect(repoOf(at("git", "gitlab.com:a/b.git"))).toBeUndefined();
  expect(repoOf("https://github.com.evil.example/a/b")).toBeUndefined();
  expect(readPrs("a/b", "not json")).toBeUndefined();
  expect(readPrs("a/b", JSON.stringify({ errors: [{ message: "x" }] }))).toBeUndefined();
  expect(readPrs("a/b", JSON.stringify({ data: { viewer: { login: "me" }, repository: null } }))?.gone).toBe(true);
  expect(readPrs("a/b", JSON.stringify({ data: { viewer: { login: "me" }, r: { nodes: [] }, repository: { nameWithOwner: "A/Renamed", pullRequests: { nodes: [] } } } }))?.moved).toBe("A/Renamed");
  const one = readPrs("a/b", JSON.stringify({ data: { viewer: { login: "me" }, r: { nodes: [{ number: 2 }] }, repository: { nameWithOwner: "A/B", pullRequests: { nodes: [
    { number: 2, title: "T", url: "javascript:alert(1)", isDraft: false, updatedAt: "2026-01-01T00:00:00Z", additions: 3, deletions: 0, reviewDecision: null, author: { login: "me" }, commits: { nodes: [{ commit: { statusCheckRollup: null } }] } },
    { number: 3.5, title: "T" },
  ] } } } }));
  expect(one?.prs).toEqual([{ repo: "a/b", number: 2, title: "T", url: "https://github.com/a/b/pull/2", author: "me", draft: false, updated: "2026-01-01T00:00:00Z", review: "none", asked: true, mine: true, checks: "none", failing: [], added: 3, removed: 0 }]);
  expect(ghProblem(1, "gh: Could not resolve to a Repository with the name 'a/b'.")).toContain("no repository by this name");
});

// Auto refresh, from a wake: what changed since the last read comes as one notification. The stored read is made
// older, with a review request and a failing check taken out of it, so the next read finds both new.
test("a wake reads again when due and notifies new reviews and newly failing checks", async ({ page }) => {
  await page.goto("/?watched");
  await page.locator(".refresh").click();
  await expect(tile(page, "all").locator(".n")).toHaveText("10");
  const notified = () => page.evaluate(() => (window as unknown as { notified: { title: string; body: string }[] }).notified);
  expect(await notified()).toEqual([]);   // a read the person started, and a first read, tell nothing

  await page.locator(".auto-switch").click();
  expect(await page.evaluate(() => (window as unknown as { asked: string[] }).asked)).toEqual(["background", "notifications"]);
  await page.evaluate(() => {
    const all = JSON.parse(sessionStorage.getItem("pr-radar-preview")!);
    const snap = all.snapshot, old = Date.now() - 11 * 60_000;
    snap.at = old;
    all.tried = old;
    for (const r of Object.values(snap.repos) as { at: number; prs: { number: number; checks: string }[] }[]) r.at = old;
    const hb = snap.repos["harbor-labs/harborbook"];
    hb.prs = hb.prs.filter((p: { number: number }) => p.number !== 412);
    hb.prs.find((p: { number: number }) => p.number === 409).checks = "passing";
    sessionStorage.setItem("pr-radar-preview", JSON.stringify(all));
  });
  await page.evaluate(() => (window as unknown as { wake: () => void }).wake());
  await expect.poll(notified).toEqual([{
    title: "1 review asked of you, checks failing on 1 PR of yours",
    body: "Failing: harborbook #409 Waitlist texts go out in the guest's language · Review: harborbook #412 Guests can move a booking to another table",
  }]);
  // Not due again for 10 minutes: another wake reads nothing.
  const before = (await ran(page)).length;
  await page.evaluate(() => (window as unknown as { wake: () => void }).wake());
  await page.waitForTimeout(400);
  expect((await ran(page)).length).toBe(before);
});

test("refusing Run on its own and notifications keeps auto refresh, and says where to switch them on", async ({ page }) => {
  await page.goto("/?watched&noperm");
  await page.locator(".auto-switch").click();
  await expect(page.locator(".auto-switch")).toHaveAttribute("aria-checked", "true");
  await expect(page.locator(".notice")).toContainText("Run on its own and Show notifications");
});

test("news: only what is new since a read of the same repository", () => {
  const pr = (number: number, more: Partial<Pr> = {}): Pr => ({ repo: "a/shop", number, title: `PR ${number}`, url: "", author: "x", draft: false, updated: "", review: "none", asked: false, mine: false, checks: "passing", failing: [], ...more });
  const before = { repos: { "a/shop": { at: 1, prs: [pr(1, { asked: true }), pr(2, { mine: true, checks: "failing" }), pr(3, { mine: true })] } } };
  const after = { repos: {
    "a/shop": { at: 2, prs: [pr(1, { asked: true }), pr(2, { mine: true, checks: "failing" }), pr(3, { mine: true, checks: "failing" }), pr(4, { asked: true }), pr(5, { asked: true, draft: true }), pr(6, { asked: true, mine: true })] },
    "a/new": { at: 2, prs: [pr(9, { repo: "a/new", asked: true })] },
  } };
  const n = whatsNew(before, after, ["a/shop", "a/new"]);
  expect(n.reviews.map((p) => p.number)).toEqual([4]);
  expect(n.failing.map((p) => p.number)).toEqual([3]);
  expect(message(n)).toEqual({ title: "1 review asked of you, checks failing on 1 PR of yours", body: "Failing: shop #3 PR 3 · Review: shop #4 PR 4" });
  expect(whatsNew(before, before, ["a/shop"])).toEqual({ reviews: [], failing: [] });   // the same read again
  expect(message({ reviews: [], failing: [] })).toBeNull();
  const long = message({ reviews: Array.from({ length: 30 }, (_, i) => pr(i, { title: "x".repeat(100) })), failing: [] })!;
  expect(long.title).toBe("30 reviews asked of you");
  expect(long.body.length).toBeLessThanOrEqual(240);
});

test("a repository renamed since it was watched is followed to its new name", async ({ page }) => {
  // GitHub's search finds nothing under the old name; the radar looks the repository up, saves the name it has now,
  // and reads it there. The project's own git remote still says the old name.
  await page.goto("/?renamed");
  await page.locator(".project", { hasText: "relay" }).locator(".c-switch").click();
  await expect(page.locator(".pr", { hasText: "Retry the queue on a lost lease" })).toHaveCount(1);
  await expect(page.locator(".project", { hasText: "relay" }).locator(".project-sub")).toHaveText("harbor-labs/relay");
  const asked = (await ran(page)).filter((a) => a[1] === "gh").map((a) => a.find((x) => x.startsWith("r=")));
  expect(asked).toEqual(["r=repo:harbor-labs/relay-old is:pr is:open review-requested:@me", "r=repo:harbor-labs/relay is:pr is:open review-requested:@me"]);
});

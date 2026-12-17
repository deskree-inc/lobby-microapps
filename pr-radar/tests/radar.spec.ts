import { expect, test, type Page } from "@playwright/test";
import { ghProblem, prArgs, prPurpose, readPrs, remotePurpose, repoOf } from "../src/github";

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
  expect(argv.filter((a) => a[1] === "gh").map((a) => a.find((x) => x.startsWith("q="))).sort())
    .toEqual(["q=repo:clipdeck/clipdeck is:pr is:open sort:updated-desc", "q=repo:harbor-labs/harborbook is:pr is:open sort:updated-desc", "q=repo:harbor-labs/tidepool-api is:pr is:open sort:updated-desc"]);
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
  const one = readPrs("a/b", JSON.stringify({ data: { viewer: { login: "me" }, r: { nodes: [{ number: 2 }] }, s: { nodes: [
    { number: 2, title: "T", url: "https://github.com/a/b/pull/2", isDraft: false, updatedAt: "2026-01-01T00:00:00Z", reviewDecision: null, author: { login: "me" }, commits: { nodes: [{ commit: { statusCheckRollup: null } }] } },
    { number: 3, url: "javascript:alert(1)" },
  ] } } }));
  expect(one?.prs).toEqual([{ repo: "a/b", number: 2, title: "T", url: "https://github.com/a/b/pull/2", author: "me", draft: false, updated: "2026-01-01T00:00:00Z", review: "none", asked: true, mine: true, checks: "none", failing: [] }]);
  expect(ghProblem(1, "gh: Could not resolve to a Repository with the name 'a/b'.")).toContain("no such repository");
});

import { spawn, type ChildProcess } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { chromium, expect, test, type Browser, type BrowserContext, type Page } from "@playwright/test";

// The page and widget in a plain browser, through dev/preview.mjs: dist/ with a stand-in for window.lobby, made-up
// sessions and made-up answers from the other microapps, and dist/host.js beside the page for a race. Lobby itself
// runs only on macOS, and its shared sessions need a relay, so this is where the game is played. The clock is fixed at
// 15:30 UTC on 2026-12-17, so the day deals the same card every run. CHROMIUM names another browser to launch.
const here = path.dirname(fileURLToPath(import.meta.url));
const PORT = 4399;
const base = `http://localhost:${PORT}`;
const NOW = new Date("2026-12-17T15:30:00Z");
let server: ChildProcess;
let browser: Browser;
let ctx: BrowserContext;
let page: Page;
let errors: string[];

test.beforeAll(async () => {
  server = spawn(process.execPath, [path.join(here, "../dev/preview.mjs"), String(PORT)], { stdio: ["ignore", "pipe", "inherit"] });
  await new Promise<void>((resolve) => server.stdout!.once("data", () => resolve()));
  browser = await chromium.launch(process.env.CHROMIUM ? { executablePath: process.env.CHROMIUM } : {});
});
test.afterAll(async () => { await browser?.close(); server?.kill(); });
test.beforeEach(async () => {
  ctx = await browser.newContext({ viewport: { width: 1200, height: 900 }, timezoneId: "UTC" });
  page = await ctx.newPage();
  await page.clock.setFixedTime(NOW);
  errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
});
test.afterEach(async () => {
  expect(errors).toEqual([]);
  await ctx.close();
});

const card = (p: Page) => p.evaluate(() => (window as any).__preview.tools.get_card());
const kept = (p: Page, key: string) => p.evaluate((k) => (window as any).__preview.kept.get(k), key);

test("a day under way: a full card from every microapp that answers, ticked from real work", async () => {
  await page.goto(`${base}/page.html`);
  await expect(page.locator(".cell")).toHaveCount(25);
  await expect(page.locator(".score-title")).toHaveText("1 square to bingo");
  await expect(page.locator(".score-sub")).toContainText("9 of 24 squares ticked today");
  // Squares on the card that the made-up day earned.
  for (const name of ["Early bird", "Full house", "Globetrotter", "Note left", "Unblocked", "All green", "Lean start", "Heads up", "Estimated"]) {
    await expect(page.locator(".cell.is-on", { hasText: name })).toHaveCount(1);
  }
  await expect(page.locator(".cell.is-wanted")).toHaveText(/Shipped/);
  await expect(page.locator(".src.is-off")).toHaveText(/Standup room/);
  const got = await kept(page, "day");
  expect(got.got["fast-answer"].note).toBe("A question answered in 3 min");
  const tool = await card(page);
  expect(tool.size).toBe("5 by 5");
  expect(tool.wouldFinishALine).toEqual(["Shipped"]);
});

test("picking a square says what it takes and how it was ticked", async () => {
  await page.goto(`${base}/page.html`);
  await page.locator(".cell", { hasText: "Early bird" }).click();
  await expect(page.locator(".detail-title")).toHaveText("Early bird");
  await expect(page.locator(".detail-how")).toHaveText("Done at 8:40 AM: An agent was at work at 8:40 AM.");
  await expect(page.locator(".detail-from")).toHaveText("From your agent sessions.");
  await page.locator(".cell", { hasText: "Shipped" }).click();
  await expect(page.locator(".detail-how")).toHaveText("Not yet.");
});

test("a waiting agent answered within a minute ticks Quick draw from the session feed", async () => {
  await page.goto(`${base}/page.html`);
  await expect(page.locator(".cell")).toHaveCount(25);
  await page.evaluate(() => {
    const p = (window as any).__preview;
    const t = Date.now();
    p.sessions([{ key: "codex:d", harness: "codex", sessionId: "d", cwd: "/work/shop", status: "running", lastEventAt: t, origin: "outside" }]);
  });
  await expect.poll(async () => (await kept(page, "day")).got["quick-draw"]?.note).toBe("Answered a permission in 60 s");
  await expect(page.locator(".cell.is-on", { hasText: "Quick draw" })).toHaveCount(1);
  const events = await page.evaluate(() => (window as any).__preview.published);
  expect(events).toContainEqual(expect.objectContaining({ event: "square-ticked", data: expect.objectContaining({ square: "quick-draw" }) }));
});

test("a pull request that leaves PR radar finishes the line: bingo, said once with an event and a notification", async () => {
  await page.goto(`${base}/page.html`);
  await expect(page.locator(".score-title")).toHaveText("1 square to bingo");
  await page.evaluate(() => {
    const p = (window as any).__preview;
    const read = new Date(Date.now() - 60_000).toISOString();
    p.answers["pr-radar"] = () => ({ readAt: read, repos: [{ repo: "acme/shop", problem: null }], prs: [] });
    p.wake();
  });
  await expect(page.locator(".score-title")).toHaveText("Bingo! Row 3");
  await expect(page.locator(".banner")).toHaveText("Bingo! Row 3 is done.");
  await expect(page.locator(".cell.is-line")).toHaveCount(5);
  const said = await page.evaluate(() => (window as any).__preview);
  expect(said.notified).toEqual([{ title: "Bingo! Row 3 is done", body: "11 of 24 squares ticked today." }]);
  expect(said.published.filter((e: any) => e.event === "bingo")).toHaveLength(1);
  // The review asked of you went too, so Reviewed ticked as well. Code city's event ticks another square; bingo is not said again.
  await page.evaluate(() => (window as any).__preview.publish("code-city", "file-focused", { project: "shop", path: "src/a.ts", by: "agent" }));
  await expect(page.locator(".cell.is-on", { hasText: "City tour" })).toHaveCount(1);
  expect((await page.evaluate(() => (window as any).__preview.notified)).length).toBe(1);
});

test("racing a crew: everyone plays the host's card, and the first line wins", async () => {
  await page.goto(`${base}/page.html?as=host`);
  await expect(page.locator(".net-text")).toHaveText("Racing with Maya, Theo");
  await expect(page.locator(".race-sub")).toHaveText("Maya got bingo first, at 3:30 PM.");
  await expect(page.locator(".player-name")).toHaveText(["Maya", "Alex (you)", "Theo"]);
  await expect(page.locator(".player").nth(1)).toContainText("9 ticked · 1 to go");
  await expect(page.locator(".copy")).toBeVisible();
  await expect(page.locator(".leave")).toHaveText("End race");
  const tool = await card(page);
  expect(tool.race.winner).toBe("Maya");
});

test("with no sessions and no other microapp, it explains and asks to see sessions", async () => {
  await page.goto(`${base}/page.html?as=empty`);
  await expect(page.locator(".empty h2")).toHaveText("Your day is the game");
  await expect(page.locator(".allow-sessions")).toBeVisible();
  await expect(page.locator(".board")).toBeHidden();
  expect((await card(page)).card).toBeNull();
});

test("the widget at each size", async () => {
  const w = await ctx.newPage();
  await w.clock.setFixedTime(NOW);
  for (const [width, height, check] of [[150, 150, "small"], [314, 150, "medium"], [314, 314, "large"]] as const) {
    await w.setViewportSize({ width, height });
    await w.goto(`${base}/widget.html`);
    await expect(w.locator(".dot")).toHaveCount(25);
    await expect(w.locator(".dot.is-on")).toHaveCount(10);
    if (check === "small") await expect(w.locator(".big")).toHaveText("1 to go");
    if (check === "medium") await expect(w.locator(".next")).toHaveText("Next: Shipped");
    if (check === "large") await expect(w.locator(".dot").nth(12)).toHaveText("Free");
  }
});

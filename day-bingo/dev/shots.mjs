// The pictures of the Community page's carousel, taken from the preview's made-up day (nothing of a real session):
// 1600 by 1000, as the carousel shows them. Run the preview first (node dev/preview.mjs 4398), then:
// node dev/shots.mjs. CHROMIUM names another browser to launch.
import { execFileSync } from "node:child_process";
import path from "node:path";
import { chromium } from "@playwright/test";

const here = path.dirname(new URL(import.meta.url).pathname);
const out = path.join(here, "../screens");
const base = process.env.PREVIEW ?? "http://localhost:4398";
const browser = await chromium.launch(process.env.CHROMIUM ? { executablePath: process.env.CHROMIUM } : {});
const ctx = await browser.newContext({ viewport: { width: 1120, height: 700 }, deviceScaleFactor: 1600 / 1120, colorScheme: "dark", timezoneId: "UTC" });
const page = await ctx.newPage();
await page.clock.setFixedTime(new Date("2026-12-17T15:30:00Z"));
const shoot = async (n) => {
  await page.mouse.move(0, 0);
  await page.waitForTimeout(800);
  const png = path.join(out, `${n}.png`);
  await page.screenshot({ path: png });
  const jpg = path.join(out, `${n}.jpg`);
  try { execFileSync("sips", ["-s", "format", "jpeg", "-s", "formatOptions", "85", png, "--out", jpg], { stdio: "ignore" }); }
  catch { execFileSync("convert", [png, "-quality", "85", jpg]); }
  execFileSync("rm", [png]);
};

// 1: a day under way, one square from bingo, with a square picked.
await page.goto(`${base}/page.html`);
await page.locator(".cell.is-on").first().waitFor();
await page.locator(".cell", { hasText: "Early bird" }).click();
await shoot(1);

// 2: bingo, after a pull request leaves PR radar.
await page.evaluate(() => {
  const p = window.__preview;
  const read = new Date(Date.now() - 60_000).toISOString();
  p.answers["pr-radar"] = () => ({ readAt: read, repos: [{ repo: "acme/shop", problem: null }], prs: [] });
  p.wake();
});
await page.locator(".banner").waitFor();
await shoot(2);

// 3: racing a made-up crew.
await page.goto(`${base}/page.html?as=host`);
await page.locator(".player.is-bingo").waitFor();
await shoot(3);
await browser.close();

// The pictures of the Community page's carousel, taken from the preview's made-up sessions (nothing of a real one):
// 16:10 and 1600 wide, as JPEG, as the carousel shows them. Run the preview first (node dev/preview.mjs 4392), then:
// node dev/shots.mjs (CHROMIUM=<path> to use that browser rather than the Mac's Chrome).
import path from "node:path";
import { chromium } from "@playwright/test";

const here = path.dirname(new URL(import.meta.url).pathname);
const out = path.join(here, "../screens");
const base = process.env.PREVIEW ?? "http://localhost:4392/";
const browser = await chromium.launch(process.env.CHROMIUM ? { executablePath: process.env.CHROMIUM } : { channel: "chrome" });
// (dark, as Lobby opens)
const page = await browser.newPage({ viewport: { width: 1120, height: 700 }, deviceScaleFactor: 1600 / 1120, colorScheme: process.env.SCHEME ?? "dark" });
const shot = async (n) => {
  await page.mouse.move(1119, 699);
  await page.waitForTimeout(400);
  const file = path.join(out, `${n}.jpg`);
  await page.screenshot({ path: file, type: "jpeg", quality: 85 });
  console.log(file);
};

await page.goto(base + "?read");
await page.locator(".tile.t-commits .n", { hasText: "4" }).waitFor();
// 1. What a session did while you were away, commit by commit.
await shot(1);
// 2. Its summary, written by your agent.
await page.locator(".summarize").click();
await page.locator(".summary-body .check").waitFor();
await shot(2);
// 3. A running session, with what is not committed yet.
await page.locator(".session", { hasText: "Rate-limit" }).click();
await page.locator(".ev.pending").waitFor();
await shot(3);
await browser.close();

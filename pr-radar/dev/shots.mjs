// The pictures of the Community page's carousel, taken from the preview's made-up projects (nothing of a real one):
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

await page.goto(base + "?watched");
await page.locator(".refresh").click();
await page.locator('.tile[data-filter="all"] .n', { hasText: "10" }).waitFor();
// 1. What waits for your review.
await shot(1);
// 2. Failing checks, each named.
await page.locator('.tile[data-filter="failing"]').click();
await shot(2);
// 3. Every open pull request, by repository.
await page.locator('.tile[data-filter="all"]').click();
await shot(3);
await browser.close();

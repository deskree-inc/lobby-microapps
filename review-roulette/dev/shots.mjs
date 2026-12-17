// The pictures of the Community page's carousel, taken from the preview's throwaway repository (nothing of a real
// project): 16:10 and 1600 wide, as JPEG, as the carousel shows them. Run the preview first
// (node dev/preview.mjs 4405), then: node dev/shots.mjs (CHROMIUM=<path> to use that browser rather than the Mac's Chrome).
import path from "node:path";
import { chromium } from "@playwright/test";

const here = path.dirname(new URL(import.meta.url).pathname);
const out = path.join(here, "../screens");
const base = process.env.PREVIEW ?? "http://localhost:4405/";
const browser = await chromium.launch(process.env.CHROMIUM ? { executablePath: process.env.CHROMIUM } : { channel: "chrome" });
const page = await browser.newPage({ viewport: { width: 1120, height: 700 }, deviceScaleFactor: 1600 / 1120, colorScheme: process.env.SCHEME ?? "dark" });
const shot = async (n) => {
  await page.mouse.move(1119, 699);
  await page.waitForTimeout(500);
  const file = path.join(out, `${n}.jpg`);
  await page.screenshot({ path: file, type: "jpeg", quality: 85 });
  console.log(file);
};
const todo = () => page.locator(".hunk").evaluate((e) => /TODO/.test(e.textContent ?? ""));
const dealt = async () => { await page.locator(".card").waitFor(); await page.locator(".call.ship:not([disabled])").waitFor(); };

await page.goto(base + "page.html?think=200");
await page.locator(".deal").click();
await dealt();
// 1. A hunk on the table, the clock running.
await page.waitForTimeout(6000);
await shot(1);
// 3. Agreeing with the agent twice in a row builds a streak.
for (;;) {
  await page.keyboard.press((await todo()) ? "n" : "s");
  await page.locator(".outcome", { hasText: "agree" }).waitFor();
  if ((await page.locator(".s-streak .score-n").textContent()) === "2") break;
  await page.keyboard.press("Space");
  await dealt();
}
await shot(3);
// 2. Calling against the agent: a disagreement, left as a note for the project's next session.
await page.keyboard.press("Space");
await dealt();
await page.keyboard.press((await todo()) ? "s" : "n");
await page.locator(".noted", { hasText: "Left a note" }).waitFor();
await shot(2);
await browser.close();

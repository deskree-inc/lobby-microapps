// The pictures of the Community page's carousel, taken from the preview's made-up project (nothing of a real one):
// 16:10 and 1600 wide, as JPEG, as the carousel shows them. Run the preview first (node dev/preview.mjs 4398), then:
// node dev/shots.mjs (CHROMIUM=<path> to use that browser rather than the Mac's Chrome).
import path from "node:path";
import { chromium } from "@playwright/test";

const here = path.dirname(new URL(import.meta.url).pathname);
const out = path.join(here, "../screens");
const base = process.env.PREVIEW ?? "http://localhost:4398/";
const browser = await chromium.launch(process.env.CHROMIUM ? { executablePath: process.env.CHROMIUM } : { channel: "chrome" });
// (dark, as Lobby opens)
const page = await browser.newPage({ viewport: { width: 1120, height: 700 }, deviceScaleFactor: 1600 / 1120, colorScheme: process.env.SCHEME ?? "dark" });
const shot = async (n) => {
  await page.mouse.move(1119, 699);
  await page.waitForTimeout(1600);
  const file = path.join(out, `${n}.jpg`);
  await page.screenshot({ path: file, type: "jpeg", quality: 85 });
  console.log(file);
};
const answers = async () => (await page.evaluate(() => window.tasks.at(-1).data)).split("\n").slice(1).map((l) => l.replace(/^\d+\. /, ""));

await page.goto(base + "?read");
await page.locator(".play").click();
await page.locator(".choice:not([disabled])").first().waitFor();
// 1. The camera has flown to a building with no name; the agent's clue and four names to pick from.
await shot(1);
// 2. A right guess, after the hint: the district outlined, the file named, what it is for.
const paths = await answers();
await page.locator(".hint").click();
await page.locator(`.choice[data-path="${paths[0]}"]`).click();
await shot(2);
// 3. A miss on the next one: the right building and the wrong one, and the file goes on the list to learn.
await page.locator(".next").click();
await page.locator(".choice:not([disabled])").first().waitFor();
await page.waitForTimeout(1400);
const wrong = await page.locator(".choice").evaluateAll((bs, p) => bs.map((b) => b.dataset.path).find((x) => x !== p), paths[1]);
await page.locator(`.choice[data-path="${wrong}"]`).click();
await shot(3);
await browser.close();

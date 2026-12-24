// The pictures of the Community page's carousel, taken from the preview: 1600 by 1000. Run the preview first
// (node dev/preview.mjs), then: node dev/shots.mjs. PW_CHROMIUM names another browser to launch.
import { chromium } from "@playwright/test";

const out = new URL("../screens/", import.meta.url).pathname, base = process.env.PREVIEW ?? "http://localhost:4430";
const browser = await chromium.launch(process.env.PW_CHROMIUM ? { executablePath: process.env.PW_CHROMIUM } : {});
const page = await browser.newPage({ viewport: { width: 1120, height: 700 }, deviceScaleFactor: 1600 / 1120, colorScheme: "light" });
const shoot = async (n) => { await page.waitForTimeout(800); await page.screenshot({ path: `${out}${n}.jpg`, quality: 88 }); };
await page.goto(`${base}/page.html?case=two`);
await page.evaluate(() => window.desk.each("a", { active: true }));
await shoot(1);
await page.goto(`${base}/page.html?case=three`);
await page.waitForTimeout(500);
const box = await page.locator('.screen[data-id="a"]').boundingBox();
await page.mouse.move(box.x + 60, box.y + 60);
await page.mouse.down();
await page.mouse.move(box.x + 70, box.y + 150, { steps: 6 });
await shoot(2);
await page.mouse.up();
await page.goto(`${base}/page.html?case=new`);
await shoot(3);
await browser.close();

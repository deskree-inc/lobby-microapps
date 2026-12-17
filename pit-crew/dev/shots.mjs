// The Community page's pictures, from the preview: `node dev/preview.mjs 4399` in one terminal, then this. It uses
// the Mac's Chrome; CHROMIUM=<path> uses that browser instead.
import { chromium } from "@playwright/test";

const base = process.env.BASE ?? "http://localhost:4399";
const browser = await chromium.launch(process.env.CHROMIUM ? { executablePath: process.env.CHROMIUM } : { channel: "chrome" });
const page = await browser.newPage({ viewport: { width: 1280, height: 800 }, deviceScaleFactor: 2 });
await page.goto(`${base}/?seed`);
await page.waitForTimeout(800);
await page.evaluate(() => window.setStatus("claude-code:s2", "waiting", "Bash"));
await page.waitForTimeout(4200);
await page.screenshot({ path: "screens/1.jpg", type: "jpeg", quality: 86 });
await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
await page.waitForTimeout(300);
await page.screenshot({ path: "screens/2.jpg", type: "jpeg", quality: 86 });
await browser.close();

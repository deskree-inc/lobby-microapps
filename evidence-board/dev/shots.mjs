// The pictures of the Community page's carousel, taken from the preview's made-up case: 1600 by 1000. Run the preview
// first (node dev/preview.mjs), then: node dev/shots.mjs. PW_CHROMIUM names another browser to launch.
import { chromium } from "@playwright/test";

const out = new URL("../screens/", import.meta.url).pathname, base = process.env.PREVIEW ?? "http://localhost:4412";
const browser = await chromium.launch(process.env.PW_CHROMIUM ? { executablePath: process.env.PW_CHROMIUM } : {});
const page = await browser.newPage({ viewport: { width: 1200, height: 750 }, deviceScaleFactor: 1600 / 1200, colorScheme: "light", locale: "en-GB" });
const shoot = async (n) => { await page.waitForTimeout(700); await page.screenshot({ path: `${out}${n}.jpg`, quality: 88 }); };
await page.goto(`${base}/page.html?store=shots${Date.now()}`);
await page.locator(".fact").first().waitFor();
await shoot(1);
await page.locator('.tag.red[aria-label*="leak before"]').click();
await shoot(2);
await page.click("#compareNo");
await page.locator("#fit").click();
await page.getByRole("button", { name: "Was the landlord late?" }).click();
await shoot(3);
await browser.close();

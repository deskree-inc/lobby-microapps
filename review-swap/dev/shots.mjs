// The pictures of the Community page, taken from the preview's made-up teammates (nothing of a real one): 16:10 and
// 1600 wide, as JPEG, dark as Lobby opens. Run the preview first (npm run preview), then: node dev/shots.mjs
// (PW_CHROMIUM=<path> to use that browser rather than the installed Chrome).
import fs from "node:fs";
import path from "node:path";
import { chromium } from "@playwright/test";

const here = path.dirname(new URL(import.meta.url).pathname), out = path.join(here, "../screens"), base = process.env.PREVIEW ?? "http://localhost:4424";
const browser = await chromium.launch(process.env.PW_CHROMIUM ? { executablePath: process.env.PW_CHROMIUM, args: process.env.NO_SANDBOX ? ["--no-sandbox"] : [] } : { channel: "chrome" });
const page = await browser.newPage({ viewport: { width: 1120, height: 700 }, deviceScaleFactor: 1600 / 1120, colorScheme: "dark" });
fs.mkdirSync(out, { recursive: true });
const shot = async (n) => { await page.mouse.move(1119, 699); await page.waitForTimeout(500); await page.screenshot({ path: path.join(out, `${n}.jpg`), type: "jpeg", quality: 85 }); };

await page.goto(`${base}/?as=host&still=1&store=shots`);
await page.locator("#others li").nth(1).waitFor();
await page.getByRole("checkbox", { name: /Keep the basket/ }).check();
// 1. The question.
await page.getByRole("button", { name: "Swap", exact: true }).waitFor();
await shot(1);
// 2. Both said yes.
await page.evaluate(() => window.as(1, { t: "yes", id: 1 }));
await page.getByRole("button", { name: "Swap", exact: true }).click();
await page.getByRole("button", { name: "Open their change" }).waitFor();
await shot(2);
// 3. How it starts.
await page.goto(`${base}/`);
await shot(3);
await browser.close();

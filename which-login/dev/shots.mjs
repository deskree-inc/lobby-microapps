// The pictures of the Community page, taken from the preview's made-up project (nothing of a real one): 16:10 and
// 1600 wide, as JPEG, dark as Lobby opens. Run the preview first (npm run preview), then: node dev/shots.mjs
// (PW_CHROMIUM=<path> to use that browser rather than the installed Chrome).
import fs from "node:fs";
import path from "node:path";
import { chromium } from "@playwright/test";

const here = path.dirname(new URL(import.meta.url).pathname), out = path.join(here, "../screens"), base = process.env.PREVIEW ?? "http://localhost:4422";
const browser = await chromium.launch(process.env.PW_CHROMIUM ? { executablePath: process.env.PW_CHROMIUM, args: process.env.NO_SANDBOX ? ["--no-sandbox"] : [] } : { channel: "chrome" });
const page = await browser.newPage({ viewport: { width: 1120, height: 700 }, deviceScaleFactor: 1600 / 1120, colorScheme: "dark" });
fs.mkdirSync(out, { recursive: true });
const shot = async (n) => { await page.mouse.move(1119, 699); await page.waitForTimeout(500); await page.screenshot({ path: path.join(out, `${n}.jpg`), type: "jpeg", quality: 85 }); };

await page.goto(`${base}/?store=shots`);
await page.getByRole("button", { name: "Read this project" }).click();
await page.locator("#want").waitFor();
// 1. What fits, as you type.
await page.locator("#want").fill("trial expired");
await shot(1);
// 2. The agent's pick, and what is missing.
await page.locator("#want").fill("expired trial with two shops");
await page.getByRole("button", { name: "Ask your agent to pick" }).click();
await page.locator(".account.best").first().waitFor();
await shot(2);
// 3. How to add the one that isn't there.
await page.getByRole("button", { name: "Show how to add one" }).click();
await page.locator(".made pre").first().waitFor();
await page.locator(".made").scrollIntoViewIfNeeded();
await shot(3);
await browser.close();

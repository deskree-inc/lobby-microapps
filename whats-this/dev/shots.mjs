// The pictures of the Community page, taken from the preview's made-up project (nothing of a real one): 16:10 and
// 1600 wide, as JPEG, dark as Lobby opens. Run the preview first (npm run preview), then: node dev/shots.mjs
// (PW_CHROMIUM=<path> to use that browser rather than the installed Chrome).
import fs from "node:fs";
import path from "node:path";
import { chromium } from "@playwright/test";

const here = path.dirname(new URL(import.meta.url).pathname), out = path.join(here, "../screens"), base = process.env.PREVIEW ?? "http://localhost:4420";
const browser = await chromium.launch(process.env.PW_CHROMIUM ? { executablePath: process.env.PW_CHROMIUM, args: process.env.NO_SANDBOX ? ["--no-sandbox"] : [] } : { channel: "chrome" });
const page = await browser.newPage({ viewport: { width: 1120, height: 700 }, deviceScaleFactor: 1600 / 1120, colorScheme: "dark" });
fs.mkdirSync(out, { recursive: true });
const shot = async (n) => { await page.mouse.move(1119, 699); await page.waitForTimeout(500); await page.screenshot({ path: path.join(out, `${n}.jpg`), type: "jpeg", quality: 85 }); };

await page.goto(`${base}/?store=shots`);
await page.getByRole("button", { name: "Read this project" }).click();
// 1. A whole log, every id in it named.
await page.locator("#paste").fill(fs.readFileSync(path.join(here, "log.txt"), "utf8"));
await page.locator(".card").first().waitFor();
await shot(1);
// 2. One id.
const order = fs.readFileSync(path.join(here, "log.txt"), "utf8").match(/ord_\w+/)[0];
await page.locator("#paste").fill(order);
await shot(2);
// 3. An error code.
await page.locator("#paste").fill("PAY_042");
await shot(3);
await browser.close();

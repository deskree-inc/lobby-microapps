// The pictures for the Community tab's carousel (screens/), from the preview: 16:10 JPEGs in Lobby's dark colours.
// Run `npm run build`, then `node dev/shots.mjs`. It needs Playwright with Chromium on the machine.
import { spawn } from "node:child_process";
import { createRequire } from "node:module";
import path from "node:path";

const require = createRequire(import.meta.url);
const { chromium } = require("playwright");
const here = path.dirname(new URL(import.meta.url).pathname);
const port = 4393;
const server = spawn(process.execPath, [path.join(here, "preview.mjs"), String(port)], { stdio: ["ignore", "pipe", "inherit"] });
await new Promise((r) => server.stdout.once("data", r));
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 960, height: 600 }, deviceScaleFactor: 2, colorScheme: "dark" });
const out = (n) => path.join(here, "../screens", `${n}.jpg`);
await page.goto(`http://localhost:${port}/page.html`);
await page.waitForSelector(".project");
for (const i of [0, 1]) {
  await page.locator(".project").nth(i).getByRole("button", { name: "Summarize" }).click();
  await page.waitForFunction((n) => document.querySelectorAll(".project")[n].querySelector(".points") && !document.querySelector(".working"), i);
}
await page.screenshot({ path: out(1), type: "jpeg", quality: 85 });
await page.locator(".paste").scrollIntoViewIfNeeded();
await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
await page.screenshot({ path: out(2), type: "jpeg", quality: 85 });
await browser.close();
server.kill();
console.log("saved screens/1.jpg and screens/2.jpg");

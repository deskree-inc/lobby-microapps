// The pictures of the Community page's carousel, taken from the preview's made-up crew (nothing of a real session):
// 1600 by 1000, as the carousel shows them. Run the preview first (node dev/preview.mjs 4395), then:
// node dev/shots.mjs. CHROMIUM names another browser to launch.
import { execFileSync } from "node:child_process";
import path from "node:path";
import { chromium } from "@playwright/test";

const here = path.dirname(new URL(import.meta.url).pathname);
const out = path.join(here, "../screens");
const base = process.env.PREVIEW ?? "http://localhost:4395";
const browser = await chromium.launch(process.env.CHROMIUM ? { executablePath: process.env.CHROMIUM } : {});
const page = await browser.newPage({ viewport: { width: 1120, height: 700 }, deviceScaleFactor: 1600 / 1120, colorScheme: "dark" });
const shoot = async (n) => {
  await page.mouse.move(0, 0);
  await page.waitForTimeout(400);
  const png = path.join(out, `${n}.png`);
  await page.screenshot({ path: png });
  const jpg = path.join(out, `${n}.jpg`);
  try { execFileSync("sips", ["-s", "format", "jpeg", "-s", "formatOptions", "85", png, "--out", jpg], { stdio: "ignore" }); }
  catch { execFileSync("convert", [png, "-quality", "85", jpg]); }
  execFileSync("rm", [png]);
};

// 1: the host's crew, with one collision and what PR radar and Code city say about it.
await page.goto(`${base}/page.html`);
await page.locator(".hit").waitFor();
await shoot(1);

// 2: two collisions, after announcing an edit by hand.
await page.getByLabel("Files or folders").fill("src/ui/nav/, src/ui/theme.css");
await page.getByLabel("Project").fill("shop");
await page.getByRole("button", { name: "Announce for 90 min" }).click();
await page.locator(".hits-title", { hasText: "2 collisions" }).waitFor();
await shoot(2);

// 3: before a crew, with only this Mac's agents on air.
await page.goto(`${base}/page.html?as=none`);
await page.locator(".agent").waitFor();
await shoot(3);
await browser.close();

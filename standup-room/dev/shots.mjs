// The pictures of the Community page's carousel, taken from the preview's made-up people (nothing of a real
// standup): 1600 by 1000, as the carousel shows them. Run the preview first (node dev/preview.mjs 4397), then:
// node dev/shots.mjs. CHROMIUM names another browser to launch.
import { execFileSync } from "node:child_process";
import path from "node:path";
import { chromium } from "@playwright/test";

const here = path.dirname(new URL(import.meta.url).pathname);
const out = path.join(here, "../screens");
const base = process.env.PREVIEW ?? "http://localhost:4397/page.html";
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
const share = async () => {
  await page.getByRole("button", { name: "Bring from Agent standup" }).click();
  await page.getByLabel("Your update").fill("lobby\n- Moved the session bar into the page\n- Fixed the reconnect notice\n\nbilling-api\n- Invoice export: waiting on a question about rounding");
  await page.getByRole("button", { name: "Share", exact: true }).click();
  await page.locator(".mine-note", { hasText: "Shared with everyone here." }).waitFor();
  await page.getByLabel("Your update").evaluate((e) => { e.scrollTop = 0; e.blur(); });
};

// 1: a teammate's turn, their update on screen, the timer running.
await page.goto(`${base}?hold=600000`);
await page.locator(".thing").nth(1).waitFor();
await share();
await page.getByRole("button", { name: "Start standup" }).click();
await page.waitForTimeout(48000);
await page.getByRole("button", { name: "I’m done" }).click();
await page.locator(".speaker", { hasText: "Theo" }).waitFor();
await page.waitForTimeout(7000);
await shoot(1);

// 2: getting ready: everyone's update in, a blocker and a question raised, the question on its way to Ask-me desk.
await page.goto(base);
await page.locator(".thing").nth(1).waitFor();
await share();
await page.getByLabel("Project for notes and questions").fill("billing-api");
await page.locator(".thing.is-blocker").getByRole("button", { name: "Save to Handoff notes" }).click();
await page.locator(".thing.is-question").getByRole("button", { name: "Send to my Ask-me desk" }).click();
await page.locator(".mine").evaluate((e) => e.scrollIntoView());
await shoot(2);

// 3: done, with the standup kept.
await page.goto(`${base}?hold=11000`);
await page.locator(".thing").nth(1).waitFor();
await share();
await page.getByRole("button", { name: "Start standup" }).click();
await page.waitForTimeout(9000);
await page.getByRole("button", { name: "I’m done" }).click();
await page.locator(".speaker", { hasText: "Standup done" }).waitFor({ timeout: 90000 });
await page.locator(".was").waitFor();
await shoot(3);
await browser.close();

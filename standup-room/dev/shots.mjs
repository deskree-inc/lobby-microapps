// The pictures of the Community page's carousel, taken from the preview's made-up people (nothing of a real
// standup): 1600 by 1000, as the carousel shows them. Run the preview first (node dev/preview.mjs 4397), then:
// node dev/shots.mjs. CHROMIUM names another browser to launch.
import { execFileSync } from "node:child_process";
import path from "node:path";
import { chromium } from "@playwright/test";

const here = path.dirname(new URL(import.meta.url).pathname);
const out = path.join(here, "../screens");
const base = process.env.PREVIEW ?? "http://localhost:4397/page.html";
// A made-up microphone, since everyone in a standup is in its call.
const browser = await chromium.launch({ ...(process.env.CHROMIUM ? { executablePath: process.env.CHROMIUM } : {}), args: ["--use-fake-device-for-media-stream", "--use-fake-ui-for-media-stream"] });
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
  await page.locator(".seat.is-me").click();
  await page.getByRole("button", { name: "Bring from Agent standup" }).click();
  await page.getByLabel("Your update").fill("lobby\n- Moved the session bar into the page\n- Fixed the reconnect notice\n\nbilling-api\n- Invoice export: waiting on a question about rounding");
  await page.locator(".share").click();
  await page.locator('.share[aria-checked="true"]').waitFor();
  await page.getByLabel("Your update").evaluate((e) => { e.scrollTop = 0; e.blur(); });
};
// The question the made-up Theo asks aloud opens over the dock; the pictures wait for it to go.
const settled = async () => {
  await page.locator(".thing").nth(1).waitFor({ state: "attached" });
  await page.locator(".pop-a", { hasText: "email code screen." }).waitFor();
  await page.locator(".pop-close").click();
  await page.locator(".toast").waitFor({ state: "hidden" });
};

// 1: a teammate's turn: the queue on the left, their update in the middle, their time running around them.
await page.goto(`${base}?hold=600000`);
await settled();
await share();
await page.getByRole("button", { name: "Start standup" }).click();
await page.waitForTimeout(20000);
await page.getByRole("button", { name: "Finish my standup" }).click();
await page.locator(".who-name", { hasText: "Theo" }).waitFor();
await page.waitForTimeout(32000);
await shoot(1);

// 2: everyone as squares, with the tasks open: a blocker saved to Handoff notes, a question on its way to Ask-me desk.
await page.goto(base);
await settled();
await share();
await page.getByRole("button", { name: "Everyone" }).click();
await page.locator(".open-notes").click();
await page.locator('.seg [data-tab="tasks"]').click();
await page.getByLabel("Project", { exact: true }).fill("billing-api");
await page.locator(".thing.is-blocker").getByRole("button", { name: "Save to Handoff notes" }).click();
await page.locator(".thing.is-question").getByRole("button", { name: "Send to my Ask-me desk" }).click();
await page.locator(".thing.is-question .thing-note", { hasText: "On your Ask-me desk." }).waitFor();
await shoot(2);

// 3: the note taker answering a question asked aloud, over the dock, with what was said on the right.
await page.goto(`${base}?hold=600000`);
await page.locator(".pop-a", { hasText: "email code screen." }).waitFor();
await page.locator(".open-notes").click();
await page.locator(".toast").waitFor({ state: "hidden" });
await shoot(3);
await browser.close();

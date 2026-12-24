// The pictures of the Community page's carousel, taken from the preview's made-up people (nothing of a real
// standup): 1600 by 1000, as the carousel shows them. Run the preview first (node dev/preview.mjs 4397), then:
// node dev/shots.mjs. PREVIEW names the page of a preview on another port; CHROMIUM names another browser to launch.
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
// The made-up microphone's beeps are not written down, so the transcript holds only what the made-up people say.
const quiet = () => page.evaluate(() => { window.previewSpeech.deaf = true; });
const notes = async (tab) => {
  if (await page.locator(".open-notes").isVisible()) await page.locator(".open-notes").click();
  await page.locator(`.seg [data-tab="${tab}"]`).click();
};

// 1: a standup under way with transcription on: Theo shows his screen, your turn runs on its timer, the transcript
// fills in on the right, and the agent answers a question Theo asked aloud.
await page.goto(`${base}?hold=600000&screens=1`);
await quiet();
await page.getByRole("button", { name: "Turn on transcription" }).click();
await notes("transcript");
await page.getByRole("button", { name: "Start standup" }).click();
await page.locator(".feed", { hasText: "what is blocking us right now?" }).waitFor();
await page.waitForTimeout(4000);
await shoot(1);

// 2: everyone as squares with the tasks open: a blocker saved to Handoff notes, a question sent to Ask-me desk.
await page.goto(`${base}?hold=600000`);
await quiet();
await page.getByRole("button", { name: "Turn on transcription" }).click();
await notes("tasks");
await page.locator(".thing.is-question").waitFor();
await page.locator(".thing.is-blocker").getByRole("button", { name: "Save to Handoff notes" }).click();
await page.locator(".thing.is-question").getByRole("button", { name: "Send to my Ask-me desk" }).click();
await page.locator(".thing.is-question .thing-note", { hasText: "On your Ask-me desk." }).waitFor();
await page.locator(".toast").waitFor({ state: "hidden" });
await shoot(2);

// 3: a past standup opened from the list, read from the files in the folder the person picked.
await page.goto(`${base}?as=none&folder=picked`);
await page.evaluate(() => {
  const dir = "2026-11-03 09.30 Daily meeting", when = "Tuesday, November 3, 2026, 9:30 AM (12:40)";
  window.previewFiles.set(`${dir}/summary.md`, [`# Daily meeting`, when, "",
    "## Action items", "- **Theo:** Ask Maya whether the recovery flow can reuse the email code screen.", "- **Priya:** Rerun the invoice suite once staging is back.", "- **Sam:** Send the rounding question to finance today.", "",
    "## Passkey sign-in", "- In review. The recovery flow is next; Theo started it this morning.", "",
    "## Invoice export", "- The flaky test is fixed, but it cannot run: staging has been down since yesterday.", "- Rounding follows the ledger: half to even.", "",
    "## Updates", "", "**Theo** (2:10)", "Passkey sign-in is in review. Recovery flow next.", "", "**Priya** (1:45)", "Fixed the flaky invoice test. Blocked on staging.", "", "**Sam** (1:30)", "Invoice export is waiting on a rounding answer from finance."].join("\n"));
});
await page.locator(".was-list .was").last().click();
await page.locator(".view-body", { hasText: "Action items" }).waitFor();
await shoot(3);
await browser.close();

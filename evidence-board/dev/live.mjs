// The whole app against your own `claude`: it reads the made-up documents, answers a question, tests a string, and reads
// the folder with its scan. Prints what came out, for a person to judge, and fails when the plain facts are wrong. It
// uses your plan (five short tasks). Run `npm run build` first. PW_CHROMIUM names a Chromium; else your Chrome is used.
// SHOTS names a folder for pictures.
import { spawn } from "node:child_process";
import fs from "node:fs";
import { chromium } from "@playwright/test";

const here = new URL(".", import.meta.url).pathname, folder = `${here}sample-folder`, port = 4414;
const server = spawn("node", [`${here}preview.mjs`, String(port)], { env: { ...process.env, LIVE: "1", LIVE_FOLDER: folder }, stdio: "inherit" });
const browser = await chromium.launch(process.env.PW_CHROMIUM ? { executablePath: process.env.PW_CHROMIUM } : { channel: "chrome" });
let bad = 0;
const check = (name, ok, more = "") => { if (!ok) bad++; console.log(`${ok ? "ok  " : "FAIL"} ${name}${more ? `: ${more}` : ""}`); };
const show = async (page) => console.log(JSON.stringify(await page.evaluate(() => window.tools.get_board({})), null, 1));
// (it starts a moment after the click, so wait for it to begin before waiting for it to end)
const done = async (page) => {
  await page.waitForFunction(() => !document.querySelector("#working").hidden, null, { timeout: 30_000 });
  await page.waitForFunction(() => document.querySelector("#working").hidden, null, { timeout: 280_000 });
};
const shot = async (page, name) => { if (process.env.SHOTS) { await page.waitForTimeout(700); await page.screenshot({ path: `${process.env.SHOTS}/${name}.png` }); } };
const time = async (name, f) => { const t = Date.now(); await f(); console.log(`     ${name} took ${Math.round((Date.now() - t) / 1000)} s`); };

async function files() {
  const page = await browser.newPage({ viewport: { width: 1280, height: 820 } });
  await page.goto(`http://localhost:${port}/page.html?live&store=files`);
  await page.locator(".fact").first().waitFor();
  await page.click("#new");
  await page.setInputFiles("#pick", fs.readdirSync(folder).filter((f) => !f.endsWith(".png")).map((f) => `${folder}/${f}`));
  await page.fill("#focus", "Who has to pay for the damage?");
  await page.click("#addGo");
  await time("reading six files", () => done(page));
  await shot(page, "live-files");
  await show(page);
  const b = await page.evaluate(() => window.tools.get_board({}));
  check("facts were pinned", b.facts.length >= 6, `${b.facts.length}`);
  check("every quote is in its document", b.facts.every((f) => f.quote_checked === "found"), b.facts.filter((f) => f.quote_checked !== "found").map((f) => f.quote).join(" | "));
  check("the log and the plumber are said to disagree", b.disagreements.length >= 1, b.disagreements.map((d) => d.question).join(" | "));
  await page.fill("#question", "Was the landlord late?");
  await page.click("#ask button");
  await time("the question", () => done(page));
  console.log(await page.textContent("#say"));
  check("the answer lights cards", (await page.locator(".fact.lit").count()) > 0);
  await shot(page, "live-question");
  const link = await page.evaluate(() => { const s = [...document.querySelectorAll(".hit")].map((h) => h.dataset.link); const red = [...document.querySelectorAll(".tag.clash")].map((t) => t.dataset.link); return s.find((l) => !red.includes(l)); });
  if (link) {
    await page.locator(`.hit[data-link="${link}"]`).dispatchEvent("click");
    await page.click("#tieTest");
    await time("testing a string", () => page.waitForFunction(() => !document.querySelector("#tieTest").disabled, null, { timeout: 120_000 }));
    console.log(await page.textContent((await page.locator("#tie").isVisible()) ? "#tieSay" : "#say"));
  }
}
async function scan() {
  const page = await browser.newPage({ viewport: { width: 1280, height: 820 } });
  await page.goto(`http://localhost:${port}/page.html?live&store=folder`);
  await page.locator(".fact").first().waitFor();
  await page.click("#new");
  await page.click("#folder summary");
  await page.click("#readFolder");
  await time("reading the folder and checking its quotes", () => done(page));
  await shot(page, "live-folder");
  await show(page);
  console.log(await page.textContent("#say"));
  const b = await page.evaluate(() => window.tools.get_board({}));
  check("the scan was read", b.facts.some((f) => /Claim form/.test(f.source)));
  check("the scan and the email are said to disagree", b.disagreements.length >= 1, b.disagreements.map((d) => d.question).join(" | "));
  check("the folder's quotes were checked", b.facts.filter((f) => f.quote_checked === "found").length >= b.facts.length - 1);
  await page.click("#docs");
  console.log(await page.innerText("#docList"));
}
try {
  await new Promise((r) => setTimeout(r, 800));
  await Promise.all([files(), scan()]);
} catch (e) { bad++; console.error(e); }
await browser.close();
server.kill();
console.log(bad ? `${bad} failed` : "all good");
process.exit(bad ? 1 : 0);

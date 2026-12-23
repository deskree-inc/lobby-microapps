// Plays one whole table in a real Lobby with the agent you are signed in to, and prints what each adviser said. The
// preview's agent is made up, so this is what tells whether real answers come back in the form the app reads. It asks
// your agent about 22 times. Lobby is the checkout in LOBBY_DIR (its apps/lobby, built), on a profile of its own in a
// temporary folder that is removed at the end; the files that connect a harness point there too, so nothing of
// yours is changed. Run: LOBBY_DIR=... node dev/live.mjs [<folder for screenshots>]
import { spawn } from "node:child_process";
import fs from "node:fs";
import { createRequire } from "node:module";
import os from "node:os";
import path from "node:path";
import { chromium } from "@playwright/test";
import { load } from "../unit/load.mjs";

const { strays } = await load("language.ts");

const here = path.dirname(new URL(import.meta.url).pathname), shots = process.argv[2];
const lobby = path.resolve(process.env.LOBBY_DIR ?? path.join(here, "../../../lobby/apps/lobby"));
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "round-table-live-")), at = (f) => path.join(tmp, f);
fs.cpSync(path.join(here, "../dist"), at("microapps/round-table"), { recursive: true });
fs.writeFileSync(at("grants.json"), JSON.stringify({ "round-table": { "agent-read": true } }));
fs.writeFileSync(at("claude-settings.json"), "{}");
const port = 9333 + Math.floor(Math.random() * 500), said = [];
const child = spawn(createRequire(path.join(lobby, "package.json"))("electron"), [".", `--remote-debugging-port=${port}`, ...(process.env.ELECTRON_DISABLE_SANDBOX ? ["--no-sandbox"] : [])], {
  cwd: lobby, stdio: ["ignore", "pipe", "pipe"],
  // (without what a Claude Code session around this one sets, so the agent starts as it does from Lobby)
  env: { ...Object.fromEntries(Object.entries(process.env).filter(([k]) => !/^CLAUDE(?!_CONFIG_DIR$)/.test(k))), LOBBY_USER_DATA: tmp, LOBBY_MICROAPPS_DIR: at("microapps"), LOBBY_CLAUDE_SETTINGS: at("claude-settings.json"), LOBBY_CODEX_HOOKS: at("codex.json"),
    LOBBY_CURSOR_HOOKS: at("cursor.json"), LOBBY_OPENCODE_CONFIG: at("opencode"), LOBBY_ANTIGRAVITY_HOOKS: at("antigravity.json"), LOBBY_ANTIGRAVITY_MCP: at("antigravity-mcp.json") },
});
for (const s of [child.stdout, child.stderr]) s.on("data", (d) => said.push(String(d)));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const until = async (what, f, ms = 30_000) => {
  for (const end = Date.now() + ms; Date.now() < end; await sleep(250)) { const v = await Promise.resolve().then(f).catch(() => undefined); if (v) return v; }
  throw new Error(`Waited too long for ${what}`);
};
let failed = false;
try {
  const browser = await until("Lobby to start", () => chromium.connectOverCDP(`http://127.0.0.1:${port}`));
  const pages = () => browser.contexts()[0].pages();
  const board = await until("the board", () => pages().find((p) => p.url().startsWith("lobby-app://board")));
  await board.waitForFunction(() => !!window.lobbyBoard?.run);
  const opened = await board.evaluate(() => window.lobbyBoard.run("open_microapp", { id: "round-table" }));
  if (!opened?.ok) throw new Error(`Lobby did not open it: ${opened?.reason}`);
  const page = await until("the page", () => pages().find((p) => p.url().startsWith("lobby-app://m-round-table/page.html")));
  const errors = [];
  // (the question is in English, so every answer should be)
  const inEnglish = (what) => { if (strays(what, "English")) { failed = true; console.log(`  NOT IN ENGLISH: ${what}`); } };
  page.on("console", (m) => { if (m.type() === "error") errors.push(m.text()); });
  page.on("pageerror", (e) => errors.push(String(e)));
  await page.waitForFunction(() => document.querySelectorAll(".per").length === 5);

  let n = 0;
  const shot = async (name) => { if (shots) { fs.mkdirSync(shots, { recursive: true }); await sleep(1500); await page.screenshot({ path: path.join(shots, `${++n}-${name}.png`) }); } };
  const read = () => page.evaluate(() => window.lobby.state.get("current").then((id) => window.lobby.state.get(`t.${id}`)));
  const lean = (t, s) => Math.max(-100, Math.min(100, s.base + s.talk.reduce((a, x) => a + x.shift, 0) + t.facts.reduce((a, f) => a + (f.on ? f.moves[s.id]?.shift ?? 0 : 0), 0)));
  // One thing the person does, then the wait for every answer, and what came back.
  const step = async (name, act, words) => {
    const from = Date.now();
    await act();
    await page.waitForFunction(() => document.querySelector(".status-act").textContent !== "Stop", null, { timeout: 180_000, polling: 200 });
    await sleep(600);
    const status = await page.textContent(".status"), t = await read();
    console.log(`\n== ${name}: ${((Date.now() - from) / 1000).toFixed(1)} s${status ? ` [${status}]` : ""}`);
    if (await page.locator(".status.is-bad").count()) failed = true;
    for (const s of t.seats) console.log(`  ${s.name} ${lean(t, s)}: ${words(t, s) ?? "-"}`);
    for (const s of t.seats) { inEnglish(`${s.name}. ${s.cares}`); inEnglish(words(t, s) ?? ""); }
    for (const f of t.facts) inEnglish(f.text);
    await shot(name.replace(/\W+/g, "-"));
    if (failed) throw new Error(`${name} did not finish`);
    return t;
  };

  await page.getByRole("button", { name: "New decision" }).click();
  await page.getByLabel("Your decision").fill("Should our dental clinic open on Saturdays?");
  await page.getByLabel("What should they know?").fill("Six people work here. A Saturday would bring about 25 patients and cost $900 in wages. Two assistants have small children. A chain nearby is open on weekends.");
  const from = Date.now();
  await page.getByRole("button", { name: "Pick five for this decision" }).click();
  await page.waitForFunction(() => document.querySelector(".fit").textContent.startsWith("Pick"), null, { timeout: 90_000 });
  console.log(`Seats in ${((Date.now() - from) / 1000).toFixed(1)} s: ${(await page.locator(".seat").allTextContents()).join(", ")} ${await page.textContent(".new-problem")}`);
  await shot("seats");
  let t = await step("Opening", async () => { await page.getByRole("button", { name: "Hear what they think" }).click(); await page.locator(".per.is-thinking").first().waitFor(); }, (_, s) => `${s.say} / ${s.why}`);
  for (const f of t.facts) console.log(`  asks: ${f.text} (${t.seats.find((s) => s.id === f.by)?.name}, ${f.forecast?.shift}: ${f.forecast?.say})`);
  const put = (text) => async () => { await page.getByLabel("A new fact").fill(text); await page.getByLabel("A new fact").press("Enter"); };
  await step("New fact", put("The chain nearby is closing its weekend shift"), (x, s) => x.facts.at(-1).moves[s.id]?.say);
  t = await read();
  const low = t.seats.reduce((a, b) => (lean(t, a) < lean(t, b) ? a : b));
  t = await step(`Drag ${low.name} to for`, async () => {
    const b = await page.locator(".per", { hasText: low.name }).first().boundingBox(), y = b.y + b.height / 2, w = await page.evaluate(() => innerWidth);
    await page.mouse.move(b.x + b.width / 2, y);
    await page.mouse.down();
    await page.mouse.move(w * 0.85, y, { steps: 3 });
    await page.mouse.up();
    await page.locator(".per.is-thinking").first().waitFor();
  }, () => null);
  const wish = t.facts.at(-1);
  console.log(`  asks: ${wish.text} (${wish.forecast?.shift}: ${wish.forecast?.say})`);
  await step("Put that on the table", () => page.locator(`.card[data-id="${wish.id}"] .card-in`).click(), (x, s) => x.facts.find((f) => f.id === wish.id).moves[s.id]?.say);
  await step("Hear each other", () => page.getByRole("button", { name: "Let them hear each other" }).click(), (x, s) => x.facts.at(-1).moves[s.id]?.say);
  await step("Argue with one", async () => { await page.locator("#say").fill("What if we only try one Saturday a month?"); await page.locator("#say").press("Enter"); }, (_, s) => s.talk.at(-1)?.say);
  await page.getByRole("button", { name: "Decide", exact: true }).click();
  await page.getByRole("button", { name: "Go ahead" }).click();
  console.log(`\n== Write-up\n${await page.locator("#wu").inputValue()}`);
  await page.getByRole("button", { name: "Copy" }).click();
  console.log(`\nCopy says: ${await page.textContent(".copied")}`);
  await shot("decided");
  if (errors.length) { failed = true; console.log(`\nConsole errors:\n${errors.join("\n")}`); }
} catch (e) {
  failed = true;
  console.error(String(e?.stack ?? e), "\n", said.join("").slice(-3000));
} finally {
  child.kill("SIGTERM");
  await sleep(800);
  fs.rmSync(tmp, { recursive: true, force: true });
}
console.log(failed ? "\nFAILED" : "\nPASSED");
process.exit(failed ? 1 : 0);

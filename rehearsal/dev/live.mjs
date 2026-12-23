// Plays a rehearsal in a real Lobby with the person's own agent, and times each answer: node dev/live.mjs [shots folder].
// It costs a handful of agent tasks. LOBBY_DIR is Lobby's app folder, built (default ../../lobby/apps/lobby). Lobby runs
// on a profile, a microapps folder and a stand-in Claude Code settings file of its own in a temporary folder, removed at
// the end (NO_SANDBOX=1 for Linux as root, under xvfb-run); the home folder is the real one, because that is where the agent's sign-in is.
import { spawn } from "node:child_process";
import fs from "node:fs";
import net from "node:net";
import { createRequire } from "node:module";
import os from "node:os";
import path from "node:path";

const here = path.dirname(new URL(import.meta.url).pathname);
const lobby = path.resolve(process.env.LOBBY_DIR ?? path.join(here, "../../../lobby/apps/lobby"));
const shots = process.argv[2] && path.resolve(process.argv[2]);
const { chromium } = createRequire(import.meta.url)("@playwright/test");
const electron = createRequire(path.join(lobby, "package.json"))("electron");
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "rehearsal-live-")), profile = path.join(tmp, "profile"), apps = path.join(tmp, "microapps");
fs.mkdirSync(profile);
fs.cpSync(path.join(here, "../dist"), path.join(apps, "rehearsal"), { recursive: true });
fs.writeFileSync(path.join(profile, "grants.json"), JSON.stringify({ rehearsal: { "agent-read": true, "outside-tools": false } }));
fs.writeFileSync(path.join(profile, "claude-settings.json"), "{}");
const port = await new Promise((ok) => { const s = net.createServer().listen(0, "127.0.0.1", () => { const p = s.address().port; s.close(() => ok(p)); }); });
const out = [];
const child = spawn(electron, [".", `--remote-debugging-port=${port}`, ...(process.env.NO_SANDBOX ? ["--no-sandbox"] : [])], {
  cwd: lobby, stdio: ["ignore", "pipe", "pipe"],
  env: { HOME: os.homedir(), USER: os.userInfo().username, LANG: "en_US.UTF-8", SHELL: process.env.SHELL ?? "/bin/zsh", PATH: process.env.NO_SANDBOX ? process.env.PATH : "/usr/bin:/bin:/usr/sbin:/sbin", ...(process.env.NO_SANDBOX && process.env),
    LOBBY_USER_DATA: profile, LOBBY_CLAUDE_SETTINGS: path.join(profile, "claude-settings.json"), LOBBY_MICROAPPS_DIR: apps },
});
for (const s of [child.stdout, child.stderr]) s.on("data", (d) => out.push(String(d)));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const until = async (what, f, ms = 30_000) => {
  for (const end = Date.now() + ms; Date.now() < end; await sleep(200)) {
    const v = await Promise.resolve().then(f).catch(() => undefined);
    if (v) return v;
  }
  throw new Error(`waited too long for ${what}`);
};
let failed = false;
try {
  const browser = await until("Lobby to start", () => chromium.connectOverCDP(`http://127.0.0.1:${port}`)), pages = () => browser.contexts()[0].pages();
  const board = await until("the board", () => pages().find((p) => p.url().startsWith("lobby-app://board")));
  await until("the board's commands", () => board.evaluate("!!window.lobbyBoard?.run"));
  console.log("opened", JSON.stringify(await board.evaluate(`window.lobbyBoard.run("open_microapp", { id: "rehearsal" })`)));
  const page = await until("the page", () => pages().find((p) => p.url().startsWith("lobby-app://m-rehearsal/page.html")));
  const errors = [];
  page.on("console", (m) => m.type() === "error" && errors.push(m.text()));
  page.on("pageerror", (e) => errors.push(String(e)));
  await page.locator("#say").getByText("You did. I noticed").waitFor();
  const picture = async (name) => { if (shots) { fs.mkdirSync(shots, { recursive: true }); await sleep(900); await page.screenshot({ path: path.join(shots, `${name}.png`), timeout: 8000 }).catch((e) => console.log("no picture:", String(e).split("\n")[0])); } };
  const text = (id) => page.locator(`#${id}`).innerText();
  await sleep(1500);
  console.log("voices", await page.evaluate("speechSynthesis.getVoices().length"), "read aloud offered:", await page.locator("#voice").isVisible());
  console.log("page", await page.evaluate("innerWidth + ' x ' + innerHeight"));
  await picture("1-example");
  /** Says a line and gives how long the face, the first words and the whole answer took. */
  const say = async (line) => {
    const n = await page.locator("#tree g[role=button]").count(), t = Date.now();
    await page.locator("#line").fill(line);
    await page.locator("#line").press("Enter");
    const first = await until("the first words", async () => !(await page.locator("#say .dots").count()) && Date.now() - t, 120_000);
    await until("the answer", async () => (await page.locator("#tree g[role=button]").count()) > n || (await page.locator("#problem").isVisible()), 120_000);
    if (await page.locator("#problem").isVisible()) throw new Error(`the app says: ${await text("problemText")}`);
    console.log(`\nYOU   ${line}\nTHEM  ${await text("say")}\nCOACH ${await text("coach")}\nMOOD  ${await text("moodText")}\nNEXT  ${(await page.locator("#opts button").allInnerTexts()).map((o) => o.replace("\n", ": ")).join(" | ")}\nfits: ${await page.evaluate("(() => { const t = document.querySelector('#talk'); return t.scrollHeight <= t.clientHeight + 1; })()")}, first words ${(first / 1000).toFixed(1)} s, all ${((Date.now() - t) / 1000).toFixed(1)} s`);
  };
  await say("I'd like 10% more, and I'm happy to wait until February if that makes it easier for you.");
  await page.locator("#mind").click();
  await picture("2-own-words");
  await page.locator("#new").click();
  await page.locator("#about").fill("I have to tell my best client that their launch will be three weeks late because we made a mistake in planning. They already told the press.");
  await page.locator("#with").fill("Renata, head of marketing. Very polite until she isn't.");
  await page.getByRole("button", { name: "Tough", exact: true }).click();
  const t = Date.now();
  await page.locator("#start").click();
  await until("the scene", async () => !(await page.locator("#casting").isVisible()), 120_000);
  if (await page.locator("#problem").isVisible()) throw new Error(`the app says: ${await text("problemText")}`);
  console.log(`\nSCENE in ${((Date.now() - t) / 1000).toFixed(1)} s: ${await page.locator("#scenes [aria-current]").innerText()} / ${await text("goal")}\nTHEM  ${await text("say")}`);
  await picture("3-own-scene");
  await say("Renata, the launch will be three weeks late. We made a planning mistake and it's ours to fix.");
  await say("What did you tell the press exactly? I'd like to draft the correction for you today.");
  await picture("4-second-line");
  await page.locator("#tree g[role=button]").first().click();
  await say("It's not really our fault, these things happen in every project.");
  await picture("5-went-back");
  let extra = 0;
  // Lines that ask and offer at once, or lean on something said before: the ones an agent misreads most.
  for (const line of ["Who at the paper did you talk to? I can call them myself this afternoon.", "How did your CEO take it? I'm glad to join that conversation if it helps.", "Would a smaller launch on the old date work for you, with the rest three weeks later?"]) {
    await page.locator("#tree g[role=button]").nth(1).click();
    await say(line);
    await picture(`extra-${++extra}`);
  }
  const r = Date.now();
  await page.locator("#score").click();
  await until("the review", async () => (await page.locator("#review .lines").count()) || (await page.locator("#problem").isVisible()), 120_000);
  if (await page.locator("#problem").isVisible()) throw new Error(`the app says: ${await text("problemText")}`);
  console.log(`\nREVIEW in ${((Date.now() - r) / 1000).toFixed(1)} s\n${await text("review")}`);
  await picture("6-review");
  const own = errors.filter((e) => !/allow-scripts and allow-same-origin/.test(e));
  if (own.length) throw new Error(`errors in the console: ${own.join(" | ")}`);
  console.log("\nPASS");
} catch (e) {
  failed = true;
  console.log(`\nFAIL ${e.message}\n${out.join("").slice(-1500)}`);
}
child.kill("SIGTERM");
await sleep(1500);
fs.rmSync(tmp, { recursive: true, force: true, maxRetries: 5, retryDelay: 300 });
process.exit(failed ? 1 : 0);

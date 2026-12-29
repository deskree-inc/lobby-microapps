// Runs every community microapp in a real Lobby (its Electron app, built from a checkout of Lobby) and checks that
// each opens, shows something, and raises no error; the apps that read git or gh are also driven through what the
// person does with them. Lobby runs on a profile and a home folder of its own inside one temporary folder, with
// the environment a Finder launch gives (a short PATH with a fake `gh` on it), and answers its "run this command?"
// dialog itself, as its end-to-end tests do (LOBBY_TEST_COMMAND_ANSWER, which a packaged Lobby ignores). Nothing of
// the person's is read or changed.
//
//   npm install && node run.mjs [--lobby <Lobby's apps/lobby folder>] [--root <a checkout of this repository>] [--only id,id]
//                                [--shots <folder>] [--keep] [--software-3d] [--always]
//
// LOBBY_DIR is the same as --lobby (default ../../lobby/apps/lobby). Lobby has to be built (`pnpm exec electron-vite
// build` there); --build does that. The apps are the ones in catalog.json, as committed in dist/. Exit status 1 when any fails.
//
// Run it only on a checkout you trust (the apps are code that gets every permission it asks for and every command
// it asks to run answered Run once: that is the point, so a command can be seen to work). The commands run on this
// Mac as you, with the home folder and PATH of the temporary world, and only the fixture is theirs to read.
import { execFileSync, spawn } from "node:child_process";
import fs from "node:fs";
import net from "node:net";
import os from "node:os";
import path from "node:path";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import { makeWorld, NOW } from "./fixture.mjs";
import { SCENARIOS } from "./scenarios.mjs";

const here = path.dirname(fileURLToPath(import.meta.url));
const windows = process.platform === "win32";
const root = path.resolve(arg0("root") ?? path.join(here, ".."));
function arg0(name) { const i = process.argv.indexOf(`--${name}`); return i < 0 ? undefined : process.argv[i + 1]; }
const arg = (name) => { const i = process.argv.indexOf(`--${name}`); return i < 0 ? undefined : process.argv[i + 1] ?? ""; };
const flag = (name) => process.argv.includes(`--${name}`);
const lobbyApp = path.resolve(arg("lobby") ?? process.env.LOBBY_DIR ?? path.join(root, "../lobby/apps/lobby"));
const only = arg("only")?.split(",");
const shots = arg("shots");
const { chromium } = createRequire(import.meta.url)("playwright-core");

if (!fs.existsSync(path.join(lobbyApp, "package.json"))) { console.error(`No Lobby at ${lobbyApp}: pass --lobby <its apps/lobby folder>.`); process.exit(2); }
if (flag("build") || !fs.existsSync(path.join(lobbyApp, "out/main"))) execFileSync("pnpm", ["exec", "electron-vite", "build", "--logLevel", "error"], { cwd: lobbyApp, stdio: "inherit", shell: windows });
// (the binary itself: `.bin/electron` is a script that needs node on the PATH, which a Finder launch does not have)
const electron = createRequire(path.join(lobbyApp, "package.json"))("electron");

// The apps: every microapp in catalog.json, from its committed dist/.
const catalog = JSON.parse(fs.readFileSync(path.join(root, "catalog.json"), "utf8")).microapps;
// (an app's folder stays inside the checkout, and its id is a plain name, since both become paths)
const inside = (dir, parent) => dir === parent || dir.startsWith(parent + path.sep);
const apps = catalog.map((e) => {
  const dir = path.resolve(root, e.path);
  if (!inside(dir, root)) throw new Error(`catalog.json names a folder outside the checkout: ${e.path}`);
  const manifest = JSON.parse(fs.readFileSync(path.join(dir, "lobby.json"), "utf8"));
  if (!/^[a-z0-9][a-z0-9-]*$/.test(manifest.id ?? "")) throw new Error(`${e.path}/lobby.json has an id that is not a plain name: ${manifest.id}`);
  return { dir, manifest };
}).filter((a) => !only || only.includes(a.manifest.id));

// (by its real name: on Windows the temporary folder is often given by a short one, "C:/Users/SOMEON~1")
const tmp = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), "microapps-verify-")));
const world = makeWorld(tmp);
const profile = path.join(tmp, "profile"), appsDir = path.join(tmp, "microapps"), askedFile = path.join(tmp, "asked.log");
fs.mkdirSync(profile, { recursive: true });
fs.mkdirSync(appsDir, { recursive: true });
const grants = {};
for (const a of apps) {
  fs.cpSync(a.dir, path.join(appsDir, a.manifest.id), { recursive: true });
  grants[a.manifest.id] = Object.fromEntries([...(a.manifest.permissions ?? []), ...(a.manifest.uses ?? []).map((u) => `uses:${u.microapp}`)].map((p) => [p, true]));
}
fs.writeFileSync(path.join(profile, "grants.json"), JSON.stringify(grants));
fs.writeFileSync(path.join(profile, "projects.json"), JSON.stringify(world.projects));
fs.writeFileSync(path.join(profile, "snapshot.json"), JSON.stringify(world.sessions));
fs.writeFileSync(path.join(profile, "claude-settings.json"), "{}");

const port = await new Promise((ok) => { const s = net.createServer().listen(0, "127.0.0.1", () => { const p = s.address().port; s.close(() => ok(p)); }); });
const lobbyOut = [];
// What a Finder launch gives a packaged Lobby, but for the fake gh: no shell profile, a short PATH.
// On Windows that is the system's own names, the temporary world's home folder in place of the person's, and git's folder.
const windowsEnv = () => ({ ...process.env, USERPROFILE: world.home, APPDATA: path.join(world.home, "AppData", "Roaming"), LOCALAPPDATA: path.join(world.home, "AppData", "Local"),
  PATH: [world.bin, path.join(process.env.ProgramFiles, "Git", "cmd"), path.join(process.env.SystemRoot, "System32"), process.env.SystemRoot].join(";") });
// --software-3d: a computer with no graphics card, such as a build machine, draws the 3D apps in software.
const child = spawn(electron, [".", `--remote-debugging-port=${port}`, ...(flag("software-3d") ? ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader"] : [])], {
  cwd: lobbyApp, stdio: ["ignore", "pipe", "pipe"],
  env: { ...(windows ? windowsEnv() : { HOME: world.home, USER: os.userInfo().username, LANG: "en_US.UTF-8", PATH: `${world.bin}:/usr/bin:/bin:/usr/sbin:/sbin` }),
    LOBBY_USER_DATA: profile, LOBBY_CLAUDE_SETTINGS: path.join(profile, "claude-settings.json"), LOBBY_MICROAPPS_DIR: appsDir,
    ...Object.fromEntries(["DISPLAY", "XAUTHORITY"].flatMap((k) => (process.env[k] ? [[k, process.env[k]]] : []))), // (Linux: the screen to draw on)
    LOBBY_TEST_COMMAND_ANSWER: flag("always") ? "always" : "run-once", LOBBY_TEST_COMMAND_ASKED: askedFile },
});
for (const s of [child.stdout, child.stderr]) s.on("data", (d) => lobbyOut.push(String(d)));
const stop = () => { try { child.kill("SIGTERM"); } catch { /* gone */ } };
process.on("exit", stop);

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let browser;
for (let i = 0; i < 60 && !browser; i++) {
  try { browser = await chromium.connectOverCDP(`http://127.0.0.1:${port}`); } catch { await sleep(500); }
}
if (!browser) { console.error("Lobby did not start:\n" + lobbyOut.join("")); stop(); process.exit(2); }
const ctx = browser.contexts()[0];
const all = () => ctx.pages();
let board;
for (let i = 0; i < 60 && !board; i++) { board = all().find((p) => p.url().startsWith("lobby-app://board")); if (!board) await sleep(250); }
if (!board) { console.error("Lobby opened no board:\n" + lobbyOut.join("")); stop(); process.exit(2); }
await board.waitForFunction(() => !!window.lobbyBoard?.run, null, { timeout: 20000 });

// What each page says while it loads and runs.
const seen = new Map();
const hook = (p) => {
  const m = /^lobby-app:\/\/m-([^/]+)\//.exec(p.url());
  const log = { errors: [], warnings: [] };
  const into = () => { const id = /^lobby-app:\/\/m-([^/]+)\//.exec(p.url())?.[1] ?? m?.[1]; if (id) seen.set(id, seen.get(id) ?? log); return id; };
  p.on("console", (msg) => { if (!into()) return; if (msg.type() === "error") log.errors.push(msg.text().slice(0, 300)); if (msg.type() === "warning") log.warnings.push(msg.text().slice(0, 300)); });
  p.on("pageerror", (e) => { if (into()) log.errors.push(`uncaught: ${String(e).slice(0, 300)}`); });
};
all().forEach(hook);
ctx.on("page", hook);

// Messages that are Lobby's own, not the app's: reported, never failing.
const NOT_THE_APP = [
  [/data:image\/svg\+xml.*Content Security Policy/s, "Lobby's design CSS draws the select arrow with a data: image its own page policy refuses"],
  [/allow-scripts and allow-same-origin/, "Lobby's sandbox note for a page that asked for its own origin"],
];

const results = [];
for (const a of apps) {
  const id = a.manifest.id, r = { id, name: a.manifest.name, version: a.manifest.version, checks: [], notes: [] };
  const check = (name, ok, detail = "") => r.checks.push({ name, ok: !!ok, detail });
  results.push(r);
  if (!a.manifest.page) { r.notes.push("no page to open"); continue; }
  try {
    const opened = await board.evaluate((id) => window.lobbyBoard.run("open_microapp", { id }), id);
    check("Lobby opens it", opened?.ok === true, opened?.ok ? "" : opened?.reason);
    if (!opened?.ok) continue;
    const find = async (but) => {
      for (let i = 0; i < 80; i++) { const p = all().find((p) => p !== but && p.url().startsWith(`lobby-app://m-${id}/page.html`)); if (p) return p; await sleep(250); }
    };
    let page = await find();
    check("the page loads", !!page);
    if (!page) continue;
    await sleep(1500);
    const text = await page.evaluate(() => document.body.innerText).catch((e) => `?${e.message}`);
    check("the page shows something", text.trim().length > 20, text.trim().slice(0, 80));
    if (flag("text")) r.notes.push(`page says: ${text.trim().replace(/\s+/g, " ").slice(0, 400)}`);
    const scenario = SCENARIOS[id];
    if (scenario) {
      // (closed and opened as a person does it: a page that reloads itself loses its line to Lobby)
      const reopen = async () => {
        const old = page;
        await board.evaluate((id) => window.lobbyBoard.run("close_microapp", { id }), id);
        for (let i = 0; i < 40 && !old.isClosed(); i++) await sleep(100);
        await board.evaluate((id) => window.lobbyBoard.run("open_microapp", { id }), id);
        page = await find(old);
        if (!page) throw new Error("the page did not open again");
        await page.waitForLoadState();
        return page;
      };
      try { await scenario({ page, reopen, check, world, NOW, sleep, note: (n) => r.notes.push(n) }); } catch (e) { check("scenario", false, String(e.message ?? e).split("\n")[0].slice(0, 300)); }
    }
    if (shots) { fs.mkdirSync(shots, { recursive: true }); await page.screenshot({ path: path.join(shots, `${id}.png`), timeout: 8000 }).catch(() => r.notes.push("no screenshot")); }
    const log = seen.get(id) ?? { errors: [], warnings: [] };
    const own = log.errors.filter((e) => !NOT_THE_APP.some(([re]) => re.test(e)));
    const lobbys = log.errors.filter((e) => NOT_THE_APP.some(([re]) => re.test(e)));
    check("no errors in the console", own.length === 0, own.join(" | "));
    for (const e of lobbys) { const why = NOT_THE_APP.find(([re]) => re.test(e))[1]; if (!r.notes.includes(why)) r.notes.push(why); }
    await board.evaluate((id) => window.lobbyBoard.run("close_microapp", { id }), id).catch(() => undefined);
  } catch (e) {
    check("ran", false, String(e.message ?? e).split("\n")[0].slice(0, 300));
  }
}

const crashed = child.exitCode !== null;
if (flag("always")) {
  const kept = Object.entries(JSON.parse(fs.existsSync(path.join(profile, "always-run.json")) ? fs.readFileSync(path.join(profile, "always-run.json"), "utf8") : "{}"));
  for (const [id, list] of kept) console.log(`always  ${id}: ${list.length} of ${[...new Set(list.map((r) => r.argv[0]))].join(", ")}`);
}
stop();
const failed = results.filter((r) => r.checks.some((c) => !c.ok));
for (const r of results) {
  const bad = r.checks.filter((c) => !c.ok);
  console.log(`${bad.length ? "FAIL" : " ok "}  ${r.id} ${r.version}${bad.length ? "\n        " + bad.map((c) => `${c.name}${c.detail ? `: ${c.detail}` : ""}`).join("\n        ") : ""}${r.notes.length ? "\n        note: " + r.notes.join("; ") : ""}`);
}
console.log(`\n${results.length - failed.length} of ${results.length} apps pass${crashed ? " (Lobby itself exited early)" : ""}.`);
if (flag("keep")) console.log(`Kept ${tmp}`); else try { fs.rmSync(tmp, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 }); } catch { console.log(`Could not remove ${tmp}: Lobby still had it open.`); }
process.exit(failed.length || crashed ? 1 : 0);

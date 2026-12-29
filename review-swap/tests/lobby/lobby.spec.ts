import { type ChildProcess, execFileSync, spawn } from "node:child_process";
import fs from "node:fs";
import { createRequire } from "node:module";
import net from "node:net";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { _electron, expect, test, type ElectronApplication, type Page } from "@playwright/test";

// Two real Lobbys and Lobby's real relay on one computer: Electron apps built from a checkout (LOBBY_DIR, its apps/lobby
// folder; default a sibling checkout) and the relay LOBBY_RELAY_BIN names. Each has a profile, a home, a git repository
// and a stand-in for `gh` of its own in a temporary folder, and PR radar beside this app, so the sizes and the pull
// requests come the whole way. Nothing of the person's is read, and nothing leaves this computer.
const here = path.dirname(fileURLToPath(import.meta.url)), root = path.join(here, "../..");
const lobbyDir = path.resolve(process.env.LOBBY_DIR ?? path.join(root, "../../lobby/apps/lobby"));
const electron = createRequire(path.join(lobbyDir, "package.json"))("electron") as string;
const BIN = process.env.LOBBY_RELAY_BIN, ID = "review-swap", LOADED = { timeout: 15_000 }, REPO = "lantern/shop";
const urlOf = (id: string) => `lobby-app://m-${id}/page.html`;
type Lobby = { name: string; app: ElectronApplication; board: Page; errors: string[] };
const lobbys: Lobby[] = [];
let relay: ChildProcess | undefined, dir = "";

test.afterEach(async () => {
  for (const l of lobbys.splice(0)) await l.app.close();
  relay?.kill();
  if (dir) fs.rmSync(dir, { recursive: true, force: true });
});

const pull = (number: number, title: string, author: string, additions: number, deletions: number) => ({ number, title, isDraft: false, updatedAt: "2026-12-29T09:00:00Z", additions, deletions, reviewDecision: null, author: { login: author }, commits: { nodes: [{ commit: { statusCheckRollup: null } }] } });
const PULLS = [pull(412, "Keep the basket when someone signs in", "maya", 61, 19), pull(418, "Show delivery days in the basket", "ben", 80, 15), pull(420, "Rename one button", "ben", 1, 1)];

async function launch(name: string, address: string): Promise<Lobby> {
  const at = (...p: string[]) => path.join(dir, name, ...p), repo = at("home", "shop");
  for (const d of ["profile", "bin", "claude", "home/shop"]) fs.mkdirSync(at(d), { recursive: true });
  fs.cpSync(path.join(root, "dist"), at("apps", ID), { recursive: true });
  fs.cpSync(path.join(root, "../pr-radar/dist"), at("apps", "pr-radar"), { recursive: true });
  execFileSync("git", ["init", "-q"], { cwd: repo });
  execFileSync("git", ["remote", "add", "origin", `https://github.com/${REPO}.git`], { cwd: repo });
  fs.writeFileSync(at("answer.json"), JSON.stringify({ data: { viewer: { login: name.toLowerCase() }, r: { nodes: [] }, repository: { nameWithOwner: REPO, pullRequests: { nodes: PULLS } } } }));
  fs.writeFileSync(at("bin", "gh"), `#!/bin/sh\ncat "${at("answer.json")}"\n`, { mode: 0o755 });
  const write = (f: string, v: unknown) => fs.writeFileSync(at("profile", f), JSON.stringify(v), { mode: 0o600 });
  write("board.json", { widgets: [{ id: ID, size: "small" }] });
  write("grants.json", { [ID]: { sessions: true, notifications: true, "uses:pr-radar": true, "shared-sessions": true }, "pr-radar": { sessions: true, commands: true, notifications: true } });
  write("projects.json", { folders: [repo], agents: { [repo]: ["claude-code"] } });
  write("sessions.json", { relay: address, discovery: "", name, relayOnly: true });
  const app = await _electron.launch({
    executablePath: electron, args: ["."], cwd: lobbyDir,
    env: { ...process.env as Record<string, string>, HOME: at("home"), PATH: `${at("bin")}:${process.env.PATH ?? ""}`, LOBBY_E2E_QUIET: "1", LOBBY_USER_DATA: at("profile"), LOBBY_MICROAPPS_DIR: at("apps"), LOBBY_CLAUDE_SETTINGS: at("claude", "settings.json"),
      LOBBY_TEST_COMMAND_ANSWER: "run-once", LOBBY_TEST_COMMAND_ASKED: at("asked"), LOBBY_TEST_SESSION_ANSWER: "allow", LOBBY_TEST_SESSION_ASKED: at("sessions-asked"), LOBBY_TEST_RELAY_LOOPBACK: "1", LOBBY_E2E_SESSIONS: "1" },
  });
  const errors: string[] = [];
  app.on("window", (p) => { p.on("pageerror", (e) => errors.push(e.message)); p.on("console", (m) => { if (m.type() === "error" && !/allow-scripts and allow-same-origin/.test(m.text())) errors.push(m.text()); }); });
  const l = { name, app, board: await app.firstWindow(), errors };
  lobbys.push(l);
  await expect.poll(() => l.board.evaluate("typeof window.lobbyBoard"), LOADED).toBe("object");
  return l;
}
const run = (l: Lobby, name: string, id: string) => l.board.evaluate(`window.lobbyBoard.run(${JSON.stringify(name)}, { id: ${JSON.stringify(id)} })`);
async function open(l: Lobby, id: string): Promise<Page> {
  // (the page Lobby keeps loaded for a session has the same address: the open one is the newest)
  const before = new Set(l.app.windows());
  expect(await run(l, "open_microapp", id)).toMatchObject({ ok: true });
  const found = () => l.app.windows().filter((p) => !p.isClosed() && p.url() === urlOf(id) && !before.has(p)).at(-1);
  await expect.poll(() => found() !== undefined, LOADED).toBe(true);
  return found()!;
}
async function radar(l: Lobby): Promise<void> {
  const page = await open(l, "pr-radar");
  await page.locator(".watch-all").click(LOADED);
  await expect(page.locator('.tile[data-filter="all"] .n')).toHaveText("3", LOADED);
  await run(l, "close_microapp", "pr-radar");
}
async function picture(l: Lobby, page: Page, name: string): Promise<void> {
  if (!process.env.SHOTS) return;
  await page.waitForTimeout(800);
  const png = await l.app.evaluate(async ({ webContents }, url) => { const all = webContents.getAllWebContents().filter((w: { getURL(): string }) => w.getURL() === url), shots = await Promise.all(all.map((w: { capturePage(): Promise<{ toPNG(): Buffer }> }) => w.capturePage())); return shots.map((s: { toPNG(): Buffer }) => s.toPNG()).sort((a: Buffer, b: Buffer) => b.length - a.length)[0]!.toString("base64"); }, page.url());
  fs.writeFileSync(path.join(process.env.SHOTS, name), Buffer.from(png as string, "base64"));
}

test("two people swap reviews: put up, asked, yes, open, reviewed, with one of them only looking at Home", async () => {
  test.skip(!BIN, "LOBBY_RELAY_BIN is not set");
  test.setTimeout(150_000);
  dir = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "review-swap-lobby-")));
  const port = await new Promise<number>((ok) => { const s = net.createServer().listen(0, "127.0.0.1", () => { const p = (s.address() as net.AddressInfo).port; s.close(() => ok(p)); }); });
  relay = spawn(BIN!, [], { env: { ...process.env, LOBBY_RELAY_LISTEN: `127.0.0.1:${port}` }, stdio: "ignore" });
  const maya = await launch("Maya", `ws://127.0.0.1:${port}`), ben = await launch("Ben", `ws://127.0.0.1:${port}`);
  await radar(maya);
  await radar(ben);

  const m = await open(maya, ID), b = await open(ben, ID);
  await m.getByRole("button", { name: "Open a room" }).click(LOADED);
  await expect(m.locator("#deal h2")).toHaveText("Waiting for your team", LOADED);
  await m.getByRole("button", { name: "Copy invitation" }).click();
  await expect(m.getByRole("button", { name: "Copied" })).toBeVisible(LOADED);
  const invitation = await maya.app.evaluate(({ clipboard }) => clipboard.readText());
  expect(invitation).toMatch(/lobby:join#/);
  await b.getByRole("button", { name: "Join a room" }).click(LOADED);
  const ask = () => ben.app.windows().find((w) => !w.isClosed() && w.url().startsWith("lobby-app://ask/"));
  await expect.poll(() => ask() !== undefined, LOADED).toBe(true);
  await ask()!.locator("#a-join-text").fill(/lobby:join#\S+/.exec(invitation)![0]);
  await ask()!.locator("#a-join-go").click();
  await expect(b.locator("#others")).toContainText("Maya", LOADED);

  // Only what each switched on is shown, with the sizes PR radar read.
  await expect(m.locator("#others")).toContainText("Nothing up yet", LOADED);
  await m.getByRole("checkbox", { name: /Keep the basket/ }).check();
  await expect(b.locator("#others")).toContainText("lantern/shop #412, 80 lines", LOADED);
  await b.getByRole("checkbox", { name: /Show delivery days/ }).check();
  await expect(m.locator("#deal h2")).toHaveText("Swap reviews with Ben?", LOADED);
  await expect(b.locator("#deal h2")).toHaveText("Swap reviews with Maya?", LOADED);
  await expect(m.locator("#others")).not.toContainText("Rename one button");
  await picture(maya, m, "review-swap-asked.png");

  // Ben closes the page: the room stays, and the widget on Home still says what waits.
  await run(ben, "close_microapp", ID);
  const home = ben.board.frameLocator(`iframe[data-microapp="${ID}"]`);
  await expect(home.locator("#big")).toHaveText("Swap with Maya?", LOADED);
  await picture(ben, ben.board, "review-swap-board.png");
  await m.getByRole("button", { name: "Swap", exact: true }).click();
  await expect(m.locator("#deal h2")).toHaveText("Waiting for Ben", LOADED);
  const again = await open(ben, ID);
  await again.getByRole("button", { name: "Swap", exact: true }).click(LOADED);
  await expect(m.locator("#deal h2")).toHaveText("Review Ben's now", LOADED);
  await ben.app.evaluate(({ shell }) => { const g = globalThis as { opened?: string[] }; g.opened = []; shell.openExternal = async (u: string) => { g.opened!.push(u); }; });
  await again.getByRole("button", { name: "Open their change" }).click(LOADED);
  await expect.poll(() => ben.app.evaluate(() => (globalThis as { opened?: string[] }).opened), LOADED).toEqual([`https://github.com/${REPO}/pull/412/files`]);
  await again.getByRole("button", { name: "I've reviewed it" }).click();
  await expect(m.locator("#deal")).toContainText("Ben has finished yours.", LOADED);
  await m.getByRole("button", { name: "I've reviewed it" }).click();
  await expect(m.locator("#deal h2")).toHaveText("You and Ben are done. Both reviewed.", LOADED);
  await expect(again.locator("#deal h2")).toHaveText("You and Maya are done. Both reviewed.", LOADED);

  // Not now, chosen with the page open, is still so once only the page Lobby keeps is there; and the host leaves.
  await again.getByRole("button", { name: "Not now", exact: true }).click();
  await expect(m.locator("#others")).toContainText("not now", LOADED);
  await m.getByRole("button", { name: "End the room" }).click();
  await expect(again.locator("#start")).toBeVisible(LOADED);
  for (const l of [maya, ben]) expect(l.errors, l.name).toEqual([]);
});

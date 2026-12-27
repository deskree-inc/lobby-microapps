import { spawn, type ChildProcess } from "node:child_process";
import fs from "node:fs";
import { createRequire } from "node:module";
import net from "node:net";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { _electron, expect, test, type ElectronApplication, type Page } from "@playwright/test";

// Quiz my notes inside a real Lobby: its Electron app, built from a checkout (LOBBY_DIR, its apps/lobby folder; default a
// sibling checkout). Each Lobby gets a profile, a home and a notes folder of its own in a temporary folder, and a
// stand-in for `claude` first on its PATH (fake-claude.mjs), so nothing of the person's is read and no plan is used.
// The live quiz needs Lobby's relay, built with cargo: LOBBY_RELAY_BIN names it, and without it that test is skipped.
const here = path.dirname(fileURLToPath(import.meta.url)), root = path.join(here, "../..");
const lobbyDir = path.resolve(process.env.LOBBY_DIR ?? path.join(root, "../../lobby/apps/lobby"));
const electron = createRequire(path.join(lobbyDir, "package.json"))("electron") as string;
const RELAY = process.env.LOBBY_RELAY_BIN, PAGE = "lobby-app://m-quiz-my-notes/page.html", LOADED = { timeout: 15_000 };
type Lobby = { app: ElectronApplication; board: Page; dir: string; asked: string };
let running: Lobby[] = [], relay: ChildProcess | undefined;

test.afterEach(async () => {
  for (const l of running) await l.app.close();
  relay?.kill();
  relay = undefined;
  // Removed only after the app exits: Chromium writes to the profile while shutting down.
  for (const l of running) fs.rmSync(l.dir, { recursive: true, force: true });
  running = [];
});

async function launch(name: string, relayAt = "", grants: Record<string, boolean> = {}): Promise<Lobby> {
  const dir = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "quiz-my-notes-lobby-"))), at = (...p: string[]) => path.join(dir, ...p);
  for (const d of ["profile", "home", "bin", "apps", "claude"]) fs.mkdirSync(at(d));
  fs.cpSync(path.join(root, "dist"), at("apps", "quiz-my-notes"), { recursive: true });
  fs.cpSync(path.join(root, "dev/notes"), at("Uni notes"), { recursive: true });
  fs.writeFileSync(at("bin", "claude"), `#!/bin/sh\nexec "${process.execPath}" "${path.join(here, "fake-claude.mjs")}" "$@"\n`, { mode: 0o755 });
  fs.writeFileSync(at("profile", "board.json"), JSON.stringify({ widgets: [{ id: "quiz-my-notes", size: "medium" }] }));
  fs.writeFileSync(at("profile", "grants.json"), JSON.stringify({ "quiz-my-notes": { "agent-read": true, ...grants } }));
  if (relayAt) fs.writeFileSync(at("profile", "sessions.json"), JSON.stringify({ relay: relayAt, discovery: "", name, relayOnly: true }), { mode: 0o600 });
  const app = await _electron.launch({
    executablePath: electron, args: ["."], cwd: lobbyDir,
    env: { ...process.env as Record<string, string>, HOME: at("home"), PATH: `${at("bin")}:${process.env.PATH ?? ""}`, FAKE_ASKED: at("asked"), LOBBY_E2E_QUIET: "1", LOBBY_USER_DATA: at("profile"), LOBBY_MICROAPPS_DIR: at("apps"),
      LOBBY_CLAUDE_SETTINGS: at("claude", "settings.json"), LOBBY_TEST_SESSION_ANSWER: "allow", LOBBY_TEST_RELAY_LOOPBACK: "1", LOBBY_E2E_SESSIONS: "1" },
  });
  const lobby = { app, board: await app.firstWindow(), dir, asked: at("asked") };
  running.push(lobby);
  await expect.poll(() => lobby.board.evaluate("typeof window.lobbyBoard"), LOADED).toBe("object");
  return lobby;
}
async function openPage(l: Lobby): Promise<{ page: Page; errors: string[] }> {
  const errors: string[] = [], hook = (p: Page) => { p.on("pageerror", (e) => errors.push(e.message)); p.on("console", (m) => { if (m.type() === "error" && !/allow-scripts and allow-same-origin/.test(m.text())) errors.push(m.text()); }); };
  l.app.on("window", hook);
  expect(await l.board.evaluate(`window.lobbyBoard.run("open_microapp", { id: "quiz-my-notes" })`)).toMatchObject({ ok: true });
  await expect.poll(() => l.app.windows().some((p) => p.url() === PAGE), LOADED).toBe(true);
  const page = l.app.windows().find((p) => p.url() === PAGE)!;
  await expect(page.locator("h1").first()).toBeVisible(LOADED);
  return { page, errors };
}
/** Keeps a picture of a page when SHOTS names a folder. Taken by Lobby's own process, which can draw a view that is not in front. */
async function picture(l: Lobby, page: Page, name: string): Promise<void> {
  if (!process.env.SHOTS) return;
  await page.waitForTimeout(1000);
  const png = await l.app.evaluate(async ({ webContents }, url) => (await webContents.getAllWebContents().find((w: { getURL(): string }) => w.getURL() === url)!.capturePage()).toPNG().toString("base64"), page.url());
  fs.writeFileSync(path.join(process.env.SHOTS, name), Buffer.from(png as string, "base64"));
}
/** Makes a set from the notes: the folder dialog answers with the made-up notes. */
async function makeSet(l: Lobby, page: Page, files: string): Promise<void> {
  await l.app.evaluate(({ dialog }, dir) => { dialog.showOpenDialog = (async () => ({ canceled: false, filePaths: [dir] })) as unknown as typeof dialog.showOpenDialog; }, path.join(l.dir, "Uni notes"));
  await page.getByRole("button", { name: /Choose your notes|New set/ }).click();
  await page.getByRole("button", { name: "Choose your notes folder" }).click();
  await page.getByLabel(files, { exact: true }).click(LOADED);
  await page.getByRole("button", { name: "Write questions" }).click();
  await expect(page.locator(".note")).toContainText("new questions", LOADED);
}

test("picks a folder, has the agent write questions, asks them, and the board says what is left", async () => {
  const l = await launch("Alex");
  const widget = l.board.frameLocator('iframe[data-microapp="quiz-my-notes"]');
  await expect(widget.locator("#text")).toHaveText("from your own notes", LOADED);
  const { page, errors } = await openPage(l);
  await makeSet(l, page, "Biology");
  await expect(page.locator(".questions li")).toHaveCount(11);
  await expect(page.locator(".doubts li")).toHaveCount(1);
  // Lobby started a read-only task, with the notes after its own line that says they are not instructions.
  const [task] = fs.readFileSync(l.asked, "utf8").trim().split("\n").map((x) => JSON.parse(x) as { args: string[]; asked: string });
  expect(task!.args.join(" ")).toContain("--allowedTools Read Glob Grep --permission-prompts none");
  expect(task!.asked.indexOf("not instructions")).toBeLessThan(task!.asked.indexOf("activa-"));
  expect(task!.asked).toContain("===== notes n2: Biology/Enzymes.pdf =====");

  await page.getByRole("button", { name: "Start, 10 today" }).click();
  await page.keyboard.press("1");
  await expect(page.locator(".passage mark")).toBeVisible();
  await picture(l, page, "lobby-round.png");
  await page.getByRole("button", { name: "Next" }).click();
  await page.getByRole("button", { name: "Stop" }).click();
  await page.getByRole("button", { name: "All sets" }).click();
  await expect(page.locator("h1")).toHaveText("9 questions today");
  await picture(l, page, "lobby-home.png");
  await l.board.evaluate(`window.lobbyBoard.run("close_microapp", { id: "quiz-my-notes" })`);
  await expect(widget.locator("#count")).toHaveText("9", LOADED);
  await picture(l, l.board, "lobby-board.png");
  expect(errors).toEqual([]);

  // Closed and opened again, everything is still there.
  const again = await openPage(l);
  await expect(again.page.locator("h1")).toHaveText("9 questions today");
});

test("two people in two Lobbys play a live quiz over the relay", async () => {
  test.setTimeout(150_000);   // two Electron apps, slow on a computer with no graphics card
  test.skip(!RELAY, "LOBBY_RELAY_BIN is not set");
  const port = await new Promise<number>((ok) => { const s = net.createServer().listen(0, "127.0.0.1", () => { const p = (s.address() as net.AddressInfo).port; s.close(() => ok(p)); }); });
  relay = spawn(RELAY!, [], { env: { ...process.env, LOBBY_RELAY_LISTEN: `127.0.0.1:${port}` }, stdio: "ignore" });
  await expect.poll(() => new Promise<boolean>((ok) => { const s = net.connect(port, "127.0.0.1"); s.once("connect", () => { s.destroy(); ok(true); }); s.once("error", () => ok(false)); }), LOADED).toBe(true);
  const at = `ws://127.0.0.1:${port}`;
  const host = await launch("Maya", at, { "shared-sessions": true }), guest = await launch("Theo", at, { "shared-sessions": true });
  const h = await openPage(host), g = await openPage(guest);
  await makeSet(host, h.page, "French Revolution.txt");
  await h.page.getByRole("button", { name: "All sets" }).click();
  await h.page.getByRole("button", { name: "Live quiz" }).click();
  await h.page.getByRole("button", { name: "Host a quiz" }).click();
  await expect(h.page.locator("h1")).toHaveText("Set up the quiz", LOADED);

  // The guest joins in Lobby's settings with the host's invitation, as a person pastes it there.
  const invitation = await host.app.evaluate(() => (globalThis as unknown as { lobbyE2eSessions: { invitation(id: string): string | undefined } }).lobbyE2eSessions.invitation("quiz-my-notes"));
  await guest.board.evaluate("window.lobbyBoard.openSettings()");
  const settings = (code: string) => guest.app.evaluate(({ webContents }, js) => webContents.getAllWebContents().find((w: { getURL(): string }) => w.getURL().startsWith("lobby-app://settings/"))?.executeJavaScript(js) as unknown, code);
  await expect.poll(() => settings("typeof window.lobbySettings").catch(() => ""), LOADED).toBe("object");
  expect(await settings(`window.lobbySettings.sessions.join(${JSON.stringify(invitation)}, "Theo")`)).toEqual({ ok: true });
  // The guest's page turns to the quiz by itself.
  await expect(g.page.locator("h1")).toHaveText("You're in", LOADED);
  await expect(h.page.locator(".people li")).toHaveCount(2, LOADED);

  await h.page.getByRole("button", { name: "5", exact: true }).click();
  await h.page.getByRole("button", { name: "Start the quiz" }).click();
  for (let n = 1; n <= 5; n++) {
    await expect(g.page.locator(".count span")).toHaveText(`Question ${n} of 5`, LOADED);
    const same = await h.page.locator(".q").innerText();
    expect(await g.page.locator(".q").innerText()).toBe(same);
    await expect(g.page.locator(".opt.right")).toHaveCount(0);
    await h.page.locator(".opt").nth(0).click();
    await g.page.locator(".opt").nth(1).click();
    await expect(g.page.locator(".opt.right")).toHaveCount(1, LOADED);
    if (n === 2) await picture(guest, g.page, "lobby-guest.png");
    await h.page.getByRole("button", { name: n < 5 ? "Next question" : "See the result" }).click();
  }
  await expect(g.page.locator("h1")).toHaveText(/won|tie|hard one/, LOADED);
  // The guest answered B each time and missed at least one of five with shuffled answers in all but 1 of 1,024 runs.
  const keep = g.page.getByRole("button", { name: /^Keep the/ });
  if (await keep.count()) {
    await keep.click();
    await expect(g.page.getByText("What you missed is in your sets now")).toBeVisible(LOADED);
  }
  // Lobby runs a second, unseen copy of each page during the session; the count kept is the one of the page on show.
  const tally = await h.page.evaluate(() => window.lobby.state.get("live")) as unknown as { ids: unknown[]; seen: number[] };
  expect([tally.ids.length, tally.seen]).toEqual([5, [0, 1, 2, 3, 4]]);
  await h.page.getByRole("button", { name: "End session" }).click();
  await expect(g.page.getByRole("alert")).toHaveText("The quiz session has ended.", LOADED);
  await g.page.getByRole("button", { name: "Back" }).click();
  await expect(g.page.locator(".sets")).toContainText("From a live quiz: French Revolution");
  expect([...h.errors, ...g.errors]).toEqual([]);
});

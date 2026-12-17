import { spawnSync } from "node:child_process";
import fs from "node:fs";
import { createRequire } from "node:module";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { _electron, expect, test, type ElectronApplication, type Page } from "@playwright/test";

// End-to-end tests: install dist/ through Lobby's "Add a microapp" dialog, put the widget on Home and open the page.
// Lobby is the built app at LOBBY_DIR (its apps/lobby folder; defaults to a sibling checkout).
// Each launch uses temp folders for the profile, home and Claude Code settings, plus a failing stand-in `git`,
// so no real files are read or written.
const here = path.dirname(fileURLToPath(import.meta.url));
const dist = path.resolve(here, "../dist");
const lobbyDir = path.resolve(process.env.LOBBY_DIR ?? path.join(here, "../../../lobby/apps/lobby"));
const electron = createRequire(path.join(lobbyDir, "package.json"))("electron") as string;
const PAGE = "lobby-app://m-planning-poker/page.html";
const SETTINGS_URL = "lobby-app://settings/";
const ADD = "dialog.s-dialog:not(.s-confirm)";
const LOADED = { timeout: 15_000 };

let temps: string[] = [];
let userData: string;
let app: ElectronApplication | undefined;

const temp = (prefix: string) => {
  const dir = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), prefix)));
  temps.push(dir);
  return dir;
};

test.beforeAll(() => {
  if (!fs.existsSync(path.join(lobbyDir, "out", "main"))) throw new Error(`build Lobby first: pnpm --filter lobby exec electron-vite build (in ${lobbyDir})`);
  if (!fs.existsSync(path.join(dist, "lobby.json"))) throw new Error("build the microapp first: npm run build");
});

test.beforeEach(() => {
  userData = temp("poker-e2e-");
  // Start with an empty Home so the widget gets the first cell.
  fs.writeFileSync(path.join(userData, "board.json"), JSON.stringify({ widgets: [] }));
});

test.afterEach(async () => {
  await app?.close();
  app = undefined;
  // Remove only after the app exits: Chromium writes to the profile while shutting down.
  for (const dir of temps) fs.rmSync(dir, { recursive: true, force: true });
  temps = [];
});

async function launch(): Promise<Page> {
  const bin = temp("poker-e2e-bin-");
  fs.writeFileSync(path.join(bin, "git"), "#!/bin/sh\nexit 1\n", { mode: 0o755 });
  app = await _electron.launch({
    executablePath: electron,
    args: ["."],
    cwd: lobbyDir,
    env: {
      ...process.env,
      PATH: `${bin}:${process.env.PATH ?? ""}`,
      HOME: temp("poker-e2e-home-"),
      LOBBY_E2E_QUIET: "1",
      LOBBY_USER_DATA: userData,
      LOBBY_MICROAPPS_DIR: path.resolve(lobbyDir, "../../microapps"),
      LOBBY_CLAUDE_SETTINGS: path.join(temp("poker-e2e-claude-"), "settings.json"),
    },
  });
  return app.firstWindow();
}

// The settings view is a separate webContents, driven with real input events.
const settingsId = () => app!.evaluate(({ webContents }, url) =>
  webContents.getAllWebContents().find((w: { id: number; getURL(): string }) => w.getURL().startsWith(url))?.id, SETTINGS_URL);
const inView = <T>(id: number, code: string): Promise<T> => app!.evaluate(({ webContents }, [wcId, js]) =>
  webContents.fromId(wcId as number)!.executeJavaScript(js as string), [id, code] as const) as Promise<T>;
const text = (id: number, selector: string) => inView<string>(id, `document.querySelector(${JSON.stringify(selector)})?.textContent ?? ""`);
const step = (id: number) => inView<string | null>(id, `document.querySelector(${JSON.stringify(ADD)})?.dataset.step ?? null`);

async function click(id: number, selector: string): Promise<void> {
  const at = await inView<{ x: number; y: number } | null>(id, `(() => {
    const e = document.querySelector(${JSON.stringify(selector)});
    if (!e) return null;
    e.scrollIntoView({ block: "center" });
    const b = e.getBoundingClientRect();
    return { x: Math.round(b.left + b.width / 2), y: Math.round(b.top + b.height / 2) };
  })()`);
  if (at === null) throw new Error(`nothing in settings matches ${selector}`);
  await app!.evaluate(({ webContents }, [wcId, x, y]) => {
    const contents = webContents.fromId(wcId as number)!;
    contents.sendInputEvent({ type: "mouseMove", x: x as number, y: y as number });
    contents.sendInputEvent({ type: "mouseDown", x: x as number, y: y as number, button: "left", clickCount: 1 });
    contents.sendInputEvent({ type: "mouseUp", x: x as number, y: y as number, button: "left", clickCount: 1 });
  }, [id, at.x, at.y] as const);
}

// Opens Settings > Microapps > Add a microapp > From a folder, answers the folder picker with dist/,
// and stops at the review step.
async function choosePoker(board: Page): Promise<number> {
  await board.locator("button.settings").click();
  let id: number | undefined;
  await expect.poll(async () => {
    id = await settingsId();
    return id !== undefined && (await inView<boolean>(id, "!!document.querySelector('.s-content h1')").catch(() => false));
  }, LOADED).toBe(true);
  await click(id!, '[data-key="side:microapps"]');
  await expect.poll(() => text(id!, ".s-content h1")).toBe("Microapps");
  await app!.evaluate(({ dialog }, f) => {
    dialog.showOpenDialog = (async () => ({ canceled: false, filePaths: [f] })) as unknown as typeof dialog.showOpenDialog;
  }, dist);
  await click(id!, '[data-key="add:folder"]');
  await expect.poll(() => step(id!)).toBe("folder");
  await click(id!, '[data-key="add:choose"]');
  await expect.poll(() => step(id!), LOADED).toBe("review");
  return id!;
}

type Run = (name: string, input?: unknown) => Promise<{ ok: boolean }>;
const run = (board: Page, name: string, input?: unknown) =>
  board.evaluate(([n, i]) => (window as unknown as { lobbyBoard: { run: Run } }).lobbyBoard.run(n as string, i), [name, input] as const);

// Installs planning poker and adds its widget to Home. Returns the board.
async function installed(): Promise<Page> {
  const board = await launch();
  const id = await choosePoker(board);
  await click(id, '[data-key="add:approve"]');
  await expect.poll(() => inView<boolean>(id, `!!document.querySelector(${JSON.stringify(`${ADD}[open]`)})`), LOADED).toBe(false);
  await expect.poll(async () => (await run(board, "add_widget", { id: "planning-poker", column: 0, row: 0 }).catch(() => ({ ok: false }))).ok, LOADED).toBe(true);
  await expect(widget(board).getByText("Planning poker", { exact: true })).toBeVisible(LOADED);
  return board;
}

// Closes the page the way Lobby does, returning to Home.
async function closePage(board: Page, page: Page): Promise<void> {
  expect(await run(board, "close_microapp", { id: "planning-poker" })).toMatchObject({ ok: true });
  await expect.poll(() => page.isClosed(), LOADED).toBe(true);
}

const widget = (board: Page) => board.frameLocator('iframe[data-microapp="planning-poker"]');

// Opens the page by clicking the widget.
async function openPage(board: Page): Promise<Page> {
  await painted(board);
  await widget(board).locator(".widget").click();
  let found: Page | undefined;
  await expect.poll(() => (found = app!.windows().find((p) => !p.isClosed() && p.url().startsWith(PAGE))) !== undefined, LOADED).toBe(true);
  await found!.waitForLoadState("load");
  await expect(found!.locator(".app")).toBeAttached(LOADED);
  return found!;
}

// The widget only receives clicks after its first paint (see Lobby's e2e widget-frame.ts).
async function painted(board: Page): Promise<void> {
  const frame = await (await board.locator('iframe[data-microapp="planning-poker"]').elementHandle())?.contentFrame();
  if (!frame) throw new Error("planning poker has no widget on Home");
  await frame.waitForFunction(() => performance.getEntriesByName("first-contentful-paint").length > 0, undefined, LOADED);
}

const state = (page: Page, key: string) =>
  page.evaluate((k) => (window as unknown as { lobby: { state: { get(k: string): Promise<unknown> } } }).lobby.state.get(k), key);

const setState = (page: Page, key: string, value: unknown) =>
  page.evaluate(([k, v]) => (window as unknown as { lobby: { state: { set(k: string, v: unknown): Promise<void> } } }).lobby.state.set(k as string, v), [key, value] as const);

test("lobby check passes on dist, the tool included", () => {
  const cli = path.join(lobbyDir, "out", "cli", "lobby.mjs");
  const result = spawnSync(process.execPath, [cli, "check", dist, "--json", "--tools"], { cwd: lobbyDir, encoding: "utf8" });
  expect(result.status, result.stderr).toBe(0);
  const report = JSON.parse(result.stdout.trim().split("\n").pop()!);
  expect(report.ok).toBe(true);
  expect(report.findings).toEqual([]);
  expect(report.microapp.declared).toEqual(["shared-sessions"]);
  // dist/ holds only what Lobby serves.
  expect(fs.readdirSync(dist).sort()).toEqual(["host.js", "icon.svg", "lobby.json", "page.css", "page.html", "page.js", "widget.css", "widget.html", "widget.js"]);
});

test("install review shows the name and one switch, Shared sessions", async () => {
  const id = await choosePoker(await launch());
  expect(await text(id, "#s-dialog-title")).toBe("Planning poker");
  expect(await inView<string[]>(id, `[...document.querySelectorAll('${ADD} [data-key^="add:switch:"]')].map((e) => e.dataset.key)`)).toEqual(["add:switch:shared-sessions"]);
  await click(id, '[data-key="add:approve"]');
  await expect.poll(() => fs.existsSync(path.join(userData, "microapps", "planning-poker", "lobby.json")), LOADED).toBe(true);
});

test("the widget says it is not in a session and opens the page", async () => {
  const board = await installed();
  await expect(widget(board).locator(".mark svg")).toBeVisible();
  await expect(widget(board).locator(".line")).toHaveText("Not in a session");
  const page = await openPage(board);
  await expect(page.getByRole("heading", { name: "Estimate together" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Host a session" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Join a session" })).toBeVisible();
  await expect(page.locator(".table")).toBeHidden();
});

// Hosting needs the Shared sessions switch and a relay, which this harness doesn't turn on: the page shows Lobby's
// refusal as it is.
test("hosting without the switch shows Lobby's reason", async () => {
  const page = await openPage(await installed());
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.getByRole("button", { name: "Host a session" }).click();
  await expect(page.locator(".problem")).not.toBeEmpty(LOADED);
  await expect(page.locator(".table")).toBeHidden();
  expect(errors).toEqual([]);
});

test("kept estimates are listed and Clear forgets them", async () => {
  const board = await installed();
  let page = await openPage(board);
  await expect(page.locator(".empty")).toBeVisible();
  await setState(page, "history", [
    { id: "t-2", story: "Export invoices", estimate: "5", votes: [["3", 1], ["5", 3]], at: Date.UTC(2026, 11, 1) },
    { id: "t-1", story: "<b>not markup</b>", estimate: "13", votes: [["13", 2]], at: Date.UTC(2026, 10, 30) },
    { not: "an estimate" },
  ]);
  await closePage(board, page);
  page = await openPage(board);
  await expect(page.locator(".past-item")).toHaveCount(2);
  await expect(page.locator(".past-story")).toHaveText(["Export invoices", "<b>not markup</b>"]);
  await expect(page.locator(".past-estimate")).toHaveText(["5", "13"]);
  await expect(page.locator(".past-votes").first()).toContainText("3 5×3");
  await page.getByRole("button", { name: "Clear" }).click();
  await expect(page.locator(".past-item")).toHaveCount(0);
  await expect(page.locator(".empty")).toBeVisible();
  expect(await state(page, "history")).toBeUndefined();
});

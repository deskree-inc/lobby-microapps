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
const PAGE = "lobby-app://m-rocket/page.html";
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
  if (!fs.existsSync(path.join(dist, "lobby.json"))) throw new Error("build the rocket first: npm run build");
});

test.beforeEach(() => {
  userData = temp("rocket-e2e-");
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
  const bin = temp("rocket-e2e-bin-");
  fs.writeFileSync(path.join(bin, "git"), "#!/bin/sh\nexit 1\n", { mode: 0o755 });
  app = await _electron.launch({
    executablePath: electron,
    args: ["."],
    cwd: lobbyDir,
    env: {
      ...process.env,
      PATH: `${bin}:${process.env.PATH ?? ""}`,
      HOME: temp("rocket-e2e-home-"),
      LOBBY_E2E_QUIET: "1",
      LOBBY_USER_DATA: userData,
      LOBBY_MICROAPPS_DIR: path.resolve(lobbyDir, "../../microapps"),
      LOBBY_CLAUDE_SETTINGS: path.join(temp("rocket-e2e-claude-"), "settings.json"),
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
async function chooseRocket(board: Page): Promise<number> {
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

// Installs the rocket and adds its widget to Home. Returns the board.
async function installed(): Promise<Page> {
  const board = await launch();
  const id = await chooseRocket(board);
  await click(id, '[data-key="add:approve"]');
  await expect.poll(() => inView<boolean>(id, `!!document.querySelector(${JSON.stringify(`${ADD}[open]`)})`), LOADED).toBe(false);
  await expect.poll(async () => (await run(board, "add_widget", { id: "rocket", column: 0, row: 0 }).catch(() => ({ ok: false }))).ok, LOADED).toBe(true);
  await expect(widget(board).getByText("Rocket", { exact: true })).toBeVisible(LOADED);
  return board;
}

// Closes the page the way Lobby does, returning to Home.
async function closePage(board: Page, page: Page): Promise<void> {
  expect(await run(board, "close_microapp", { id: "rocket" })).toMatchObject({ ok: true });
  await expect.poll(() => page.isClosed(), LOADED).toBe(true);
}

const widget = (board: Page) => board.frameLocator('iframe[data-microapp="rocket"]');

// Opens the page by clicking the widget.
async function openPage(board: Page): Promise<Page> {
  await painted(board);
  await widget(board).locator(".widget").click();
  let found: Page | undefined;
  await expect.poll(() => (found = app!.windows().find((p) => !p.isClosed() && p.url().startsWith(PAGE))) !== undefined, LOADED).toBe(true);
  await found!.waitForLoadState("load");
  await expect(found!.locator(".game.is-in")).toBeAttached(LOADED);
  return found!;
}

// The widget only receives clicks after its first paint (see Lobby's e2e widget-frame.ts).
async function painted(board: Page): Promise<void> {
  const frame = await (await board.locator('iframe[data-microapp="rocket"]').elementHandle())?.contentFrame();
  if (!frame) throw new Error("the rocket has no widget on Home");
  await frame.waitForFunction(() => performance.getEntriesByName("first-contentful-paint").length > 0, undefined, LOADED);
}

const state = (page: Page, key: string) =>
  page.evaluate((k) => (window as unknown as { lobby: { state: { get(k: string): Promise<unknown> } } }).lobby.state.get(k), key);
const fuel = async (page: Page) => Number(await page.getByRole("meter", { name: "Fuel" }).getAttribute("aria-valuenow"));

test("lobby check passes on dist", () => {
  const cli = path.join(lobbyDir, "out", "cli", "lobby.mjs");
  const result = spawnSync(process.execPath, [cli, "check", dist, "--json", "--tools"], { cwd: lobbyDir, encoding: "utf8" });
  expect(result.status, result.stderr).toBe(0);
  const report = JSON.parse(result.stdout.trim().split("\n").pop()!);
  expect(report.ok).toBe(true);
  expect(report.findings).toEqual([]);
  // dist/ holds only what Lobby serves.
  expect(fs.readdirSync(dist).sort()).toEqual(["LICENSE.txt", "host.js", "icon.svg", "lobby.json", "page.css", "page.html", "page.js", "widget.css", "widget.html", "widget.js"]);
});

test("install review shows the name and one switch, Shared sessions", async () => {
  const id = await chooseRocket(await launch());
  expect(await text(id, "#s-dialog-title")).toBe("Rocket");
  expect(await inView<string[]>(id, `[...document.querySelectorAll('${ADD} [data-key^="add:switch:"]')].map((e) => e.dataset.key)`)).toEqual(["add:switch:shared-sessions"]);
  expect(fs.existsSync(path.join(userData, "microapps", "rocket"))).toBe(false);
  await click(id, '[data-key="add:approve"]');
  await expect.poll(() => fs.existsSync(path.join(userData, "microapps", "rocket", "lobby.json")), LOADED).toBe(true);
});

test("widget shows the rocket and opens the game", async () => {
  const board = await installed();
  await expect(widget(board).locator(".mark svg")).toBeVisible();
  await openPage(board);
});

test("game opens with a full tank and the engine burns fuel", async () => {
  const page = await openPage(await installed());
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await expect(page.locator(".hint")).toBeVisible();
  await expect(page.locator(".hint")).toContainText("fire");
  expect(await fuel(page)).toBe(100);
  await expect(page.getByRole("status")).toHaveAccessibleName("Your best: 0 pads landed in a row");
  // The page contains only the game.
  expect(await page.evaluate(() => [...document.body.children].map((e) => e.tagName))).toEqual(["MAIN"]);

  await page.keyboard.down("ArrowUp");
  await expect.poll(() => fuel(page), LOADED).toBeLessThan(90);
  await page.keyboard.up("ArrowUp");
  await expect(page.locator(".hint")).toHaveClass(/is-gone/);
  expect(errors).toEqual([]);
});

test("mute persists across page opens", async () => {
  const board = await installed();
  let page = await openPage(board);
  const mute = page.locator(".mute");
  await expect(mute).toHaveAttribute("aria-pressed", "false");
  await page.keyboard.press("KeyM");
  await expect(mute).toHaveAttribute("aria-pressed", "true");
  await expect(mute).toHaveAccessibleName("Turn the sound back on");
  await expect.poll(() => state(page, "sound")).toBe(false);

  await closePage(board, page);
  page = await openPage(board);
  await expect(page.locator(".mute")).toHaveAttribute("aria-pressed", "true");
  // The button toggles it too.
  await page.locator(".mute").click();
  await expect(page.locator(".mute")).toHaveAttribute("aria-pressed", "false");
  await expect.poll(() => state(page, "sound")).toBe(true);
});

test("best scores are restored when the page reopens", async () => {
  const board = await installed();
  const page = await openPage(board);
  await page.evaluate(async () => {
    const state = (window as unknown as { lobby: { state: { set(k: string, v: unknown): Promise<void> } } }).lobby.state;
    await state.set("best:apollo", 3);
  });
  await closePage(board, page);

  const again = await openPage(board);
  await expect(again.getByRole("status")).toHaveAccessibleName("Your best: 3 pads landed in a row");
  await expect(again.locator(".best b")).toHaveText("3");
  // The widget never shows the score.
  await closePage(board, again);
  await expect(widget(board).locator(".best")).toHaveCount(0);
});

// Hosting itself needs a relay, which this harness doesn't run: it stops at Lobby's refusal, after the name is kept.
test("H asks for the host's name and keeps it", async () => {
  const page = await openPage(await installed());
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  const name = page.getByLabel("Your name");
  await page.keyboard.press("KeyH");
  await expect(name).toBeFocused();
  await expect(name).toHaveValue("");   // the H that opened it isn't typed into it
  await page.keyboard.press("Escape");
  await expect(page.locator(".ask")).toBeHidden();

  await page.keyboard.press("KeyH");
  // Letters typed here don't reach the game: M would mute it.
  await page.keyboard.type("Pilot M");
  await expect(page.locator(".mute")).toHaveAttribute("aria-pressed", "false");
  await page.keyboard.press("Enter");
  await expect(page.locator(".ask")).toBeHidden();
  await expect.poll(() => state(page, "name")).toBe("Pilot M");
  await expect(page.locator(".say small")).toContainText("Shared sessions", LOADED);

  // Next time the box starts with the kept name.
  await page.keyboard.press("KeyH");
  await expect(name).toHaveValue("Pilot M");
  expect(errors).toEqual([]);
});

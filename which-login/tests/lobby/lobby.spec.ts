import fs from "node:fs";
import { createRequire } from "node:module";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { _electron, expect, test, type ElectronApplication, type Page } from "@playwright/test";

// The app inside a real Lobby: its Electron app, built from a checkout (LOBBY_DIR, its apps/lobby folder; default a
// sibling checkout). It gets a profile, a home and a project folder of its own in a temporary folder, and a stand-in for
// `claude` first on its PATH (fake-claude.mjs), so nothing of the person's is read and no plan is used.
const here = path.dirname(fileURLToPath(import.meta.url)), root = path.join(here, "../..");
const lobbyDir = path.resolve(process.env.LOBBY_DIR ?? path.join(root, "../../lobby/apps/lobby"));
const electron = createRequire(path.join(lobbyDir, "package.json"))("electron") as string;
const ID = "which-login", PAGE = `lobby-app://m-${ID}/page.html`, LOADED = { timeout: 15_000 };
let app: ElectronApplication | undefined, board: Page, dir = "";

test.afterEach(async () => {
  await app?.close();
  fs.rmSync(dir, { recursive: true, force: true });
});
async function launch(): Promise<void> {
  dir = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), `${ID}-lobby-`)));
  const at = (...p: string[]) => path.join(dir, ...p), project = at("home", "lantern-books");
  for (const d of ["profile", "home", "bin", "apps", "claude"]) fs.mkdirSync(at(d));
  fs.mkdirSync(project);
  fs.cpSync(path.join(root, "dist"), at("apps", ID), { recursive: true });
  fs.writeFileSync(at("bin", "claude"), `#!/bin/sh\nexec "${process.execPath}" "${path.join(here, "fake-claude.mjs")}" "$@"\n`, { mode: 0o755 });
  fs.writeFileSync(at("profile", "board.json"), JSON.stringify({ widgets: [{ id: ID, size: "medium" }] }));
  fs.writeFileSync(at("profile", "grants.json"), JSON.stringify({ [ID]: { "agent-read": true, "agent-projects": true } }));
  fs.writeFileSync(at("profile", "projects.json"), JSON.stringify({ folders: [project], agents: { [project]: ["claude-code"] } }));
  app = await _electron.launch({
    executablePath: electron, args: ["."], cwd: lobbyDir,
    env: { ...process.env as Record<string, string>, HOME: at("home"), PATH: `${at("bin")}:${process.env.PATH ?? ""}`, FAKE_ASKED: at("asked"), LOBBY_E2E_QUIET: "1", LOBBY_USER_DATA: at("profile"), LOBBY_MICROAPPS_DIR: at("apps"), LOBBY_CLAUDE_SETTINGS: at("claude", "settings.json") },
  });
  board = await app.firstWindow();
  await expect.poll(() => board.evaluate("typeof window.lobbyBoard"), LOADED).toBe("object");
}
const run = (name: string) => board.evaluate(`window.lobbyBoard.run(${JSON.stringify(name)}, { id: ${JSON.stringify(ID)} })`);
const found = () => app!.windows().find((p) => !p.isClosed() && p.url() === PAGE);
async function openPage(): Promise<{ page: Page; errors: string[] }> {
  const errors: string[] = [];
  app!.on("window", (p) => { p.on("pageerror", (e) => errors.push(e.message)); p.on("console", (m) => { if (m.type() === "error" && !/allow-scripts and allow-same-origin/.test(m.text())) errors.push(m.text()); }); });
  expect(await run("open_microapp")).toMatchObject({ ok: true });
  await expect.poll(() => found() !== undefined, LOADED).toBe(true);
  return { page: found()!, errors };
}
/** Keeps a picture of a page when SHOTS names a folder, taken by Lobby's own process. */
async function picture(page: Page, name: string): Promise<void> {
  if (!process.env.SHOTS) return;
  await page.waitForTimeout(800);
  const png = await app!.evaluate(async ({ webContents }, url) => (await webContents.getAllWebContents().find((w: { getURL(): string }) => w.getURL() === url)!.capturePage()).toPNG().toString("base64"), page.url());
  fs.writeFileSync(path.join(process.env.SHOTS, name), Buffer.from(png as string, "base64"));
}
const tasks = () => fs.readFileSync(path.join(dir, "asked"), "utf8").trim().split("\n").map((x) => JSON.parse(x) as { args: string[]; asked: string });
const clipboard = () => app!.evaluate(({ clipboard }) => clipboard.readText());

test("reads the accounts, finds one, has the agent pick and say how to add one, and keeps one added by hand", async () => {
  await launch();
  const { page, errors } = await openPage();
  await page.getByRole("button", { name: "Read this project" }).click(LOADED);
  await page.locator("#want").fill("trial expired", LOADED);
  await expect(page.locator(".account .login").first()).toHaveText("tomas@lantern.test", LOADED);
  await page.getByRole("button", { name: "Copy login" }).first().click();
  expect(await clipboard()).toBe("tomas@lantern.test");
  await page.locator("#want").fill("expired trial with two shops");
  await page.getByRole("button", { name: "Ask your agent to pick" }).click();
  await expect(page.locator("#verdict")).toContainText("1 shop, not 2", LOADED);
  await picture(page, "which-login-pick.png");
  await page.getByRole("button", { name: "Show how to add one" }).click();
  await expect(page.locator(".made pre").first()).toContainText("trialEndsAt", LOADED);
  for (const t of tasks()) expect(t.args.join(" ")).toContain("--permission-prompts none");
  expect(tasks()).toHaveLength(3);

  // Lobby's sandbox sends no form, so the button and Enter have to work without one.
  await page.getByRole("button", { name: "Add one by hand" }).click();
  await page.getByLabel("Login", { exact: true }).fill("qa+vip@staging.lantern.dev");
  await page.getByLabel("What makes it different").fill("VIP");
  await page.getByLabel("What makes it different").press("Enter");
  await expect(page.locator("dialog")).toBeHidden();
  await run("close_microapp");
  const again = (await openPage()).page;
  await again.locator("#want").fill("vip", LOADED);
  await expect(again.locator(".account .login").first()).toHaveText("qa+vip@staging.lantern.dev", LOADED);
  await run("close_microapp");
  await expect(board.frameLocator(`iframe[data-microapp="${ID}"]`).locator("body")).toContainText(/account|login/i, LOADED);
  await picture(board, "which-login-board.png");
  expect(errors).toEqual([]);
});

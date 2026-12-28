import fs from "node:fs";
import { createRequire } from "node:module";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { _electron, expect, test, type ElectronApplication, type Page } from "@playwright/test";

// My unpaid invoices inside a real Lobby: its Electron app, built from a checkout (LOBBY_DIR, its apps/lobby folder; default a
// sibling checkout). It gets a profile, a home and an invoices folder of its own in a temporary folder, and a stand-in
// for `claude` first on its PATH (fake-claude.mjs), so nothing of the person's is read and no plan is used.
const here = path.dirname(fileURLToPath(import.meta.url)), root = path.join(here, "../..");
const lobbyDir = path.resolve(process.env.LOBBY_DIR ?? path.join(root, "../../lobby/apps/lobby"));
const electron = createRequire(path.join(lobbyDir, "package.json"))("electron") as string;
const ID = (JSON.parse(fs.readFileSync(path.join(root, "static/lobby.json"), "utf8")) as { id: string }).id;
const PAGE = `lobby-app://m-${ID}/page.html`, LOADED = { timeout: 15_000 };
let app: ElectronApplication | undefined, board: Page, dir = "";

test.afterEach(async () => {
  await app?.close();
  // Removed only after the app exits: Chromium writes to the profile while shutting down.
  fs.rmSync(dir, { recursive: true, force: true });
});

async function launch(): Promise<void> {
  dir = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "my-unpaid-invoices-lobby-")));
  const at = (...p: string[]) => path.join(dir, ...p);
  for (const d of ["profile", "home", "bin", "apps", "claude"]) fs.mkdirSync(at(d));
  fs.cpSync(path.join(root, "dist"), at("apps", ID), { recursive: true });
  fs.cpSync(path.join(root, "dev/invoices"), at("Invoices"), { recursive: true });
  fs.writeFileSync(at("bin", "claude"), `#!/bin/sh\nexec "${process.execPath}" "${path.join(here, "fake-claude.mjs")}" "$@"\n`, { mode: 0o755 });
  fs.writeFileSync(at("profile", "board.json"), JSON.stringify({ widgets: [{ id: ID, size: "medium" }] }));
  fs.writeFileSync(at("profile", "grants.json"), JSON.stringify({ [ID]: { "agent-read": true } }));
  app = await _electron.launch({
    executablePath: electron, args: ["."], cwd: lobbyDir,
    env: { ...process.env as Record<string, string>, HOME: at("home"), PATH: `${at("bin")}:${process.env.PATH ?? ""}`, FAKE_ASKED: at("asked"), LOBBY_E2E_QUIET: "1", LOBBY_USER_DATA: at("profile"), LOBBY_MICROAPPS_DIR: at("apps"), LOBBY_CLAUDE_SETTINGS: at("claude", "settings.json") },
  });
  board = await app.firstWindow();
  await expect.poll(() => board.evaluate("typeof window.lobbyBoard"), LOADED).toBe("object");
}
async function openPage(): Promise<{ page: Page; errors: string[] }> {
  const errors: string[] = [];
  app!.on("window", (p) => { p.on("pageerror", (e) => errors.push(e.message)); p.on("console", (m) => { if (m.type() === "error" && !/allow-scripts and allow-same-origin/.test(m.text())) errors.push(m.text()); }); });
  expect(await board.evaluate(`window.lobbyBoard.run("open_microapp", { id: ${JSON.stringify(ID)} })`)).toMatchObject({ ok: true });
  await expect.poll(() => app!.windows().some((p) => p.url() === PAGE), LOADED).toBe(true);
  const page = app!.windows().find((p) => p.url() === PAGE)!;
  await expect(page.locator("h1").first()).toBeVisible(LOADED);
  return { page, errors };
}
/** Keeps a picture of a page when SHOTS names a folder. Taken by Lobby's own process, which can draw a view that is not in front. */
async function picture(page: Page, name: string): Promise<void> {
  if (!process.env.SHOTS) return;
  await page.waitForTimeout(1000);
  const png = await app!.evaluate(async ({ webContents }, url) => (await webContents.getAllWebContents().find((w: { getURL(): string }) => w.getURL() === url)!.capturePage()).toPNG().toString("base64"), page.url());
  fs.writeFileSync(path.join(process.env.SHOTS, name), Buffer.from(png as string, "base64"));
}

test("picks a folder, has the agent read it, shows an amount on its page, and the board says what is owed", async () => {
  await launch();
  const widget = board.frameLocator(`iframe[data-microapp="${ID}"]`);
  await expect(widget.locator("#big")).toHaveText("Who still owes you?", LOADED);
  const { page, errors } = await openPage();
  await expect(page.locator("h1")).toHaveText("See who still owes you", LOADED);
  await picture(page, "lobby-start.png");
  await app!.evaluate(({ dialog }, at) => { dialog.showOpenDialog = (async () => ({ canceled: false, filePaths: [at] })) as unknown as typeof dialog.showOpenDialog; }, path.join(dir, "Invoices"));
  await page.getByRole("button", { name: "Choose your invoices folder" }).click();
  await page.getByRole("button", { name: "Read them" }).click(LOADED);
  await page.getByLabel(/^Fern & Fable Studio/).check(LOADED);
  await page.getByRole("button", { name: "That's me" }).click();

  // Lobby started two read-only tasks, with the invoices after its own line that says they are not instructions.
  const tasks = fs.readFileSync(path.join(dir, "asked"), "utf8").trim().split("\n").map((x) => JSON.parse(x) as { args: string[]; asked: string });
  expect(tasks).toHaveLength(2);
  for (const t of tasks) expect(t.args.join(" ")).toContain("--allowedTools Read Glob Grep --permission-prompts none");
  expect(tasks[0]!.asked.indexOf("not instructions")).toBeLessThan(tasks[0]!.asked.indexOf("Gesamtbetrag | 2.380,00 €"));
  expect(tasks[1]!.args.join(" ")).toContain(path.join(dir, "Invoices"));

  await expect(page.locator(".customer h2").first()).toHaveText("Cobalt Cycles GmbH");
  await picture(page, "lobby-home.png");
  await page.locator("button.row", { hasText: "2026-101" }).click();
  await expect(page.locator(".mark[data-key=amount]")).toHaveCount(1, LOADED);
  await picture(page, "lobby-invoice.png");
  await page.getByRole("button", { name: "Mark as paid" }).click();
  const sums = await page.locator(".sum").allInnerTexts();
  await page.getByRole("button", { name: "Write a reminder to Cobalt Cycles GmbH" }).click();
  await expect(page.locator("dialog")).toContainText("Worded by your agent.", LOADED);
  await page.getByRole("button", { name: "Copy the message" }).click();
  await expect(page.locator("dialog")).toContainText("The message is copied.");
  expect(await app!.evaluate(({ clipboard }) => clipboard.readText())).toContain("Rechnung 2026-098");
  await page.getByRole("button", { name: "Close" }).click();
  await board.evaluate(`window.lobbyBoard.run("close_microapp", { id: ${JSON.stringify(ID)} })`);
  await expect(widget.locator("#big b")).toHaveText(sums, LOADED);
  await picture(board, "lobby-board.png");
  expect(errors).toEqual([]);

  // Closed and opened again, everything is still there, and nothing is read twice.
  const again = await openPage();
  await expect(again.page.locator(".sum")).toHaveText(sums, LOADED);
  await expect(again.page.locator(".side")).toContainText("Nothing new in Invoices", LOADED);
});

import { expect, test, type Page } from "@playwright/test";
import { logArgs } from "../src/changes";
import { bareGrepArgs, findArgs, grepArgs, listArgs } from "../src/code";

// End-to-end: the page in the preview, on its one made-up project (clipdeck). Each map is picked from the Maps menu,
// read the first time, drawn, and its panel checked; then each way a read can fail. The query string sets how the
// preview's stand-ins behave: ?fail (the agent stops), ?nogit (not a git repository), ?nocommands (Lobby refuses
// the commands permission).

const MAPS = ["System", "Code", "Data", "Dependencies", "Changes", "Screens"];
const READ = { timeout: 30_000 };
let errors: string[] = [];

test.beforeEach(({ page }) => {
  errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (m) => { if (m.type() === "error") errors.push(m.text()); });
});
test.afterEach(() => expect(errors).toEqual([]));

const label = (page: Page) => page.locator('[data-menu="maps"]');
const card = (page: Page) => page.locator(".card");
const modal = (page: Page) => page.locator("dialog.ask");

async function open(page: Page, query = "") {
  await page.goto(`/${query}`);
  await page.locator(".list button", { hasText: "clipdeck" }).click();
  await expect(label(page)).toHaveAttribute("aria-label", "Map: System");
  await expect(page.locator(".arch-part").first()).toBeVisible();
}
async function pick(page: Page, name: string) {
  await label(page).click();
  await page.locator(".c-menu .mi", { has: page.locator(".name", { hasText: new RegExp(`^${name}$`) }) }).click();
}
// The map picked, read and drawn: its name on the button, blocks on the floor.
async function drawn(page: Page, name: string) {
  await pick(page, name);
  await expect(label(page)).toHaveAttribute("aria-label", `Map: ${name}`, READ);
  await expect(page.locator(".arch-part").first()).toBeVisible();
}

test("the Maps menu lists the six maps, and no flows", async ({ page }) => {
  await open(page);
  await label(page).click();
  await expect(page.locator(".c-menu .mi .name")).toHaveText(MAPS);
  await expect(page.locator(".c-menu .mi", { hasText: "Code" }).locator(".k")).toHaveText("Reads the project");
  await expect(page.locator(".c-menu .mi", { hasText: "Changes" }).locator(".k")).toHaveText("Reads git's log");
});

test("the projects can be narrowed to any one agent's", async ({ page }) => {
  await page.goto("/page.html?agents");
  await page.locator(".filter .c-selector").click();
  await expect(page.locator(".filter .mi .name")).toHaveText(["All agents", "Claude Code", "Codex", "Grok Build", "OpenCode", "Antigravity"]);
  await page.locator(".filter .mi", { hasText: "OpenCode" }).click();
  await expect(page.locator(".list")).toContainText("clipdeck");
  await expect(page.locator(".list")).not.toContainText("harborbook");
});

test("each map reads the first time, draws, and has its own panel", async ({ page }) => {
  await open(page);
  await expect(card(page)).toContainText("Rebuild");

  await drawn(page, "Code");
  await expect(card(page)).toContainText("All of the code mapped");
  await expect(card(page)).toContainText("Read again");

  await drawn(page, "Data");
  await expect(card(page)).toContainText("Where state lives");

  await drawn(page, "Dependencies");
  await expect(page.locator(".arch-part[data-part^='pkg:']").first()).toBeVisible();

  await drawn(page, "Changes");
  await expect(card(page)).toContainText("60 commits in the last 90 days");
  await expect(card(page)).toContainText("Changes most");

  await drawn(page, "Screens");
  await expect(card(page)).toContainText("8 screens");

  // read once: picked again, each is drawn at once
  await label(page).click();
  await expect(page.locator(".c-menu .mi", { hasText: "Code" }).locator(".k")).toHaveText("How it's split up");
  await page.keyboard.press("Escape");
  await drawn(page, "System");
  await expect(modal(page)).not.toHaveAttribute("open");
});

test("every command fits Lobby's dialog, whatever the project's folder", async ({ page }) => {
  // Lobby (run-command.ts, fitsDialog) refuses a command whose dialog is over 40 rows of 40 columns: its sentence,
  // the microapp's purpose, the program and each argument on a line, the folder it runs in, and a line on Always.
  const folder = `/Users/someone-with-a-long-name/Documents/Work/Clients/${"a-very-long-project-folder-name-".repeat(2)}final`;
  const rows = (argv: string[], purpose: string) => [
    "Architecture map wants to run a command.", `It says: ${purpose}.`,
    ...argv.map((a, i) => `${i ? "Argument" : "Program"}: ${JSON.stringify(a)}`),
    "Folder: /Users/someone-with-a-long-name/Library/Application Support/Lobby/microapp-data/architecture-map/work",
    "", "Always runs this exact command without asking again. Stop it in Settings.",
  ].reduce((n, line) => n + Math.max(1, Math.ceil([...line].length / 40)), 0);
  for (const [argv, purpose] of [
    [listArgs(folder), "List the project's files"], [findArgs(folder), "List the project's files"],
    [grepArgs(folder), "Find what each file imports"], [bareGrepArgs(folder), "Find what each file imports"],
    [logArgs(folder), "List the files each commit touched in the last 90 days, for its Changes map"],
  ] as const) expect(rows([...argv], purpose), argv.slice(3, 5).join(" ")).toBeLessThanOrEqual(40);

  // and the page runs no other commands than those
  await open(page);
  await drawn(page, "Code");
  await drawn(page, "Changes");
  const ran = await page.evaluate(() => (window as unknown as { ran: string[][] }).ran.map((a) => a.find((x) => ["ls-files", "grep", "log"].includes(x))));
  expect(ran).toEqual(["ls-files", "grep", "log"]);
});

test("a screen's panel: one line under its name, no code, and a way to its part", async ({ page }) => {
  await open(page);
  await drawn(page, "Screens");
  await card(page).locator("li button", { hasText: /^Picker$/ }).click();
  await expect(card(page).locator("header")).toContainText("Picker");
  await expect(card(page).locator(".where")).toHaveText("#/picker · History · entry");
  await expect(card(page).locator("pre")).toHaveCount(0);
  await expect(card(page).locator("code.path")).toHaveText(/^src\/.+:\d+$/);
  await card(page).locator(".fact button").click();
  await expect(label(page)).toHaveAttribute("aria-label", "Map: System");
  await expect(card(page).locator("header")).toContainText("Picker window");
});

test("a flow is drawn step by step from the panel, and back", async ({ page }) => {
  await open(page);
  await card(page).locator("h4 button", { hasText: "Flows" }).click();
  const first = card(page).locator("li.item > button").first(), name = (await first.locator("b").textContent())!;
  await first.click();
  await card(page).locator(".draw-flow").click();
  await expect(label(page)).toHaveAttribute("aria-label", `Map: Flow · ${name}`);
  await card(page).locator(".draw-flow", { hasText: "Back to System" }).click();
  await expect(label(page)).toHaveAttribute("aria-label", "Map: System");
});

test("Rebuild drops the maps read for the old map, and keeps the Code map", async ({ page }) => {
  await open(page);
  await drawn(page, "Code");
  await drawn(page, "Changes");
  await drawn(page, "System");
  await card(page).locator("button", { hasText: "Rebuild" }).click();
  await expect(card(page).locator("button", { hasText: "Rebuild" })).toBeVisible(READ);
  await label(page).click();
  await expect(page.locator(".c-menu .mi", { hasText: "Changes" }).locator(".k")).toHaveText("Reads git's log");
  await expect(page.locator(".c-menu .mi", { hasText: "Code" }).locator(".k")).toHaveText("How it's split up");
});

test("an agent that stops: Screens asks to try again over the page; Code still draws, from its folders", async ({ page }) => {
  await open(page, "?fail");
  await pick(page, "Screens");
  await expect(modal(page)).toHaveAttribute("open", "", READ);
  await expect(modal(page).locator("h3")).toHaveText("Screens weren't read");
  await expect(modal(page)).toContainText("Claude Code is not signed in. Run claude in a terminal and type /login, then try again.");
  await expect(modal(page).locator("button")).toHaveText(["Close", "Try again"]);
  await expect(card(page).locator(".trouble")).toHaveCount(0);
  await modal(page).locator("button", { hasText: "Close" }).click();

  await drawn(page, "Code");
  await expect(card(page)).toContainText("your agent did not name the parts");
  await expect(modal(page)).not.toHaveAttribute("open");
});

test("a folder that is not a git repository: Code reads it with find; Changes says it has no history", async ({ page }) => {
  await open(page, "?nogit");
  await drawn(page, "Code");
  await expect(card(page)).toContainText("All of the code mapped");
  expect(await page.evaluate(() => (window as unknown as { ran: string[][] }).ran.some((a) => a[0] === "/usr/bin/find"))).toBe(true);

  await pick(page, "Changes");
  await expect(modal(page).locator("h3")).toHaveText("No git history", READ);
  await expect(modal(page).locator("button")).toHaveText(["OK"]);
  await modal(page).locator("button").click();
  await expect(label(page)).toHaveAttribute("aria-label", "Map: System");
});

test("commands switched off: asked over the page, with the way to Lobby's settings", async ({ page }) => {
  await open(page, "?nocommands");
  await pick(page, "Code");
  await expect(modal(page).locator("h3")).toHaveText("Commands are off");
  await expect(modal(page).locator("button")).toHaveText(["Cancel", "Open settings", "Allow"]);
  await expect(modal(page).locator("button", { hasText: "Allow" })).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(modal(page)).not.toHaveAttribute("open");
  await expect(label(page)).toHaveAttribute("aria-label", "Map: System");
});

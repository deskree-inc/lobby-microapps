import { expect, test, type Page } from "@playwright/test";
import { diffArgs, logArgs, treeArgs } from "../src/git";
import { CLUE_PROMPT } from "../src/game";

// End-to-end: the page and the widget in the preview (dev/preview.mjs), on its made-up project. The query string
// sets how the preview's stand-ins behave: ?read, ?noprojects, ?nocommands, ?decline, ?fail, ?nocity, ?slow.

let errors: string[] = [];
test.beforeEach(({ page }) => {
  errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (m) => { if (m.type() === "error") errors.push(m.text()); });
});
test.afterEach(() => expect(errors).toEqual([]));

const FOLDER = "/Users/you/Projects/harborbook";
type W = { ran: string[][]; tasks: { prompt: string; data: string; project: string; mode?: string }[]; published: { event: string; data: any }[]; called: { microapp: string; tool: string; input: any }[]; cancelled: string[]; callTool: (n: string, i: object) => Promise<any> };
const win = <T>(page: Page, f: (w: W) => T) => page.evaluate(`(${f.toString()})(window)`) as Promise<T>;
// The answer of each round, from the paths the page gave the agent.
const answers = async (page: Page) => (await win(page, (w) => w.tasks.at(-1)!.data)).split("\n").slice(1).map((l) => l.replace(/^\d+\. /, ""));
const choice = (page: Page, path: string) => page.locator(`.choice[data-path="${path}"]`);
const stat = (page: Page, s: string) => page.locator(`.s-${s} .n`);

test("Play reads the city with git first, then a second Play starts a game whose clues come from the agent", async ({ page }) => {
  await page.goto("/");
  await expect(page.locator(".map-empty")).toContainText("Press Play");
  expect(await win(page, (w) => w.ran)).toEqual([]);                       // nothing runs without a click
  await page.locator(".play").click();
  await expect(page.locator(".notice")).toHaveText("The city is read. Press Play to start.");
  expect(await win(page, (w) => w.ran)).toEqual([treeArgs(FOLDER), logArgs(FOLDER), diffArgs(FOLDER)]);
  expect(await win(page, (w) => w.tasks.length)).toBe(0);
  await expect(page.locator(".city-meta")).toContainText("127 files · 18 changed lately");
  await page.locator(".play").click();
  await expect(page.locator(".clue")).not.toHaveClass(/waiting/);
  const task = await win(page, (w) => w.tasks[0]!);
  expect(task.prompt).toBe(CLUE_PROMPT);
  expect(task.project).toBe(FOLDER);
  expect(task.mode).toBeUndefined();                                         // read-only
  const paths = await answers(page);
  expect(paths).toHaveLength(5);
  expect(task.data.split("\n")[0]).toBe(`Project folder: ${FOLDER}`);
  // the paths are the project's own words, so they go in data and never in the prompt
  for (const p of paths) expect(task.prompt).not.toContain(p);
  await expect(page.locator(".choice")).toHaveCount(4);
  await expect(choice(page, paths[0]!)).toBeVisible();
  await expect(stat(page, "round")).toHaveText("1/5");
});

test("a right guess scores, tells other apps, and flies Code city to the answer", async ({ page }) => {
  await page.goto("/?read");
  await page.locator(".play").click();
  const [first] = await answers(page);
  await choice(page, first!).click();
  await expect(page.locator(".verdict")).toHaveText(`Right: ${first}  +100`);
  await expect(page.locator(".about")).not.toBeEmpty();
  await expect(stat(page, "score")).toHaveText("100");
  await expect(stat(page, "streak")).toHaveText("1");
  await expect(choice(page, first!)).toHaveClass(/right/);
  await expect(page.locator(".flew")).toBeVisible();
  const called = await win(page, (w) => w.called);
  expect(called).toEqual([{ microapp: "code-city", tool: "go_to_file", input: { path: first, project: FOLDER, why: "You named it in Lost in the city" } }]);
  const pub = await win(page, (w) => w.published);
  expect(pub).toEqual([{ event: "round-scored", data: { project: "harborbook", path: first, correct: true, points: 100, streak: 1, hint: false } }]);
  await page.locator(".next").click();
  await expect(stat(page, "round")).toHaveText("2/5");
  await expect(page.locator(".flew")).toBeHidden();
  await expect(page.locator(".reveal")).toBeHidden();
});

test("a whole game by keyboard: streaks add up to 600, a new best, and the widget shows it", async ({ page }) => {
  await page.goto("/?read");
  await page.locator(".play").click();
  const paths = await answers(page);
  for (let i = 0; i < 5; i++) {
    await expect(page.locator(".choice").first()).toBeEnabled();
    const key = await page.locator(".choice").evaluateAll((bs, p) => bs.findIndex((b) => (b as HTMLElement).dataset.path === p), paths[i]);
    await page.keyboard.press(String(key + 1));
    await expect(page.locator(".verdict")).toHaveClass(/yes/);
    await page.keyboard.press("Enter");
  }
  await expect(page.locator(".over-score")).toHaveText("600 points · 5 of 5 right");
  await expect(page.locator(".over-rank")).toHaveText("Mayor. A new best!");
  await expect(page.locator(".best")).toHaveText("Best 600");
  const over = (await win(page, (w) => w.published)).at(-1);
  expect(over).toEqual({ event: "game-over", data: { project: "harborbook", score: 600, rounds: 5, correct: 5, best: true } });
  await page.goto("/widget.html?read");
  await expect(page.locator(".best .n")).toHaveText("600");
  await expect(page.locator(".today .n")).toHaveText("5/5");
  await expect(page.locator(".sub")).toHaveText("Nothing left to learn. Play again?");
});

test("the hint halves the points; a miss shows the answer and lands on the list to learn", async ({ page }) => {
  await page.goto("/?read");
  await page.locator(".play").click();
  const paths = await answers(page);
  await page.locator(".hint").click();
  await expect(page.locator(".hint")).toHaveText(`Folder: ${paths[0]!.split("/").slice(0, -1).join("/")}`);
  await expect(page.locator(".hint")).toBeDisabled();
  await choice(page, paths[0]!).click();
  await expect(stat(page, "score")).toHaveText("50");
  await page.locator(".next").click();
  const wrong = await page.locator(".choice").evaluateAll((bs, p) => bs.map((b) => (b as HTMLElement).dataset.path!).find((x) => x !== p)!, paths[1]);
  await choice(page, wrong).click();
  await expect(page.locator(".verdict")).toHaveText(`It was ${paths[1]}`);
  await expect(choice(page, wrong)).toHaveClass(/wrong/);
  await expect(stat(page, "streak")).toHaveText("0");
  await expect(page.locator(".learn-path")).toHaveText([paths[1]!]);
  const scores = await win(page, (w) => w.callTool("get_city_scores", {}));
  expect(scores.rounds).toBe(2);
  expect(scores.correct).toBe(1);
  expect(scores.stillToLearn.map((r: { path: string }) => r.path)).toEqual([paths[1]]);
  // End game keeps the score of the rounds played
  await page.locator(".quit").click();
  await expect(page.locator(".over-score")).toHaveText("50 points · 1 of 5 right");
});

test("an agent's quiz_me_on puts its file first in the next game, with its note", async ({ page }) => {
  await page.goto("/?read");
  const r = await win(page, (w) => w.callTool("quiz_me_on", { path: "src/lib/dates.ts", project: "harborbook", why: "I rewrote the time zones" }));
  expect(r.ok).toBe(true);
  await page.locator(".play").click();
  expect((await answers(page))[0]).toBe("src/lib/dates.ts");
  await expect(page.locator(".why-note")).toHaveText("An agent asked you to learn this one: I rewrote the time zones");
  await expect(choice(page, "src/lib/dates.ts")).toBeVisible();
  expect((await win(page, (w) => w.callTool("quiz_me_on", {}))).ok).toBe(false);
});

test("the round waits for its clue, and the choices only open once it is in", async ({ page }) => {
  await page.goto("/?read&slow");
  await page.locator(".play").click();
  await expect(page.locator(".clue")).toHaveText("Your agent is reading the file and writing a clue…");
  await expect(page.locator(".choice").first()).toBeDisabled();
  await expect(page.locator(".clue")).not.toHaveClass(/waiting/, { timeout: 5000 });
  await expect(page.locator(".choice").first()).toBeEnabled();
  // a new game stops the old task
  await page.locator(".play").click();
  expect(await win(page, (w) => w.cancelled)).toEqual(["t1"]);
});

test("a building the agent wrote no clue for is guessed from the map alone", async ({ page }) => {
  await page.goto("/?read&partial");
  await page.locator(".play").click();
  const paths = await answers(page);
  await choice(page, paths[0]!).click();
  await page.locator(".next").click();
  await expect(page.locator(".clue")).toHaveText("Your agent wrote no clue for this one. Guess from where it stands in the city.");
  await choice(page, paths[1]!).click();
  await expect(page.locator(".verdict")).toHaveClass(/yes/);
  await expect(page.locator(".notice")).toBeHidden();
});

test("a failed task says why and offers to try again", async ({ page }) => {
  await page.goto("/?read&fail");
  await page.locator(".play").click();
  await expect(page.locator(".clue")).toHaveText("Your Claude usage limit is reached. Try again once it resets.");
  await expect(page.locator(".notice")).toContainText("usage limit");
  await expect(page.locator(".notice button")).toHaveText("Try again");
  await expect(page.locator(".choice").first()).toBeDisabled();
});

test("commands switched off: Allow turns them on and the city is read", async ({ page }) => {
  await page.goto("/?nocommands");
  await page.locator(".play").click();
  await expect(page.locator(".notice")).toContainText("Lobby has commands switched off");
  await page.locator(".notice button", { hasText: "Allow" }).click();
  await expect(page.locator(".city-meta")).toContainText("127 files");
});

test("a declined command leaves the page quiet; no project asks to allow reading projects", async ({ page }) => {
  await page.goto("/?decline");
  await page.locator(".play").click();
  await expect(page.locator(".play")).toBeEnabled();
  await expect(page.locator(".notice")).toBeHidden();
  await page.goto("/?noprojects");
  await expect(page.locator(".map-empty")).toContainText("No projects yet");
  await page.locator(".notice button", { hasText: "Allow" }).click();
  await expect(page.locator(".project option")).toHaveText(["harborbook"]);
});

test("without Code city the game goes on", async ({ page }) => {
  await page.goto("/?read&nocity");
  await page.locator(".play").click();
  const [first] = await answers(page);
  await choice(page, first!).click();
  await expect(page.locator(".verdict")).toHaveClass(/yes/);
  await expect(page.locator(".flew")).toBeHidden();
});

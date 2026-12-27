import { expect, test, type Page } from "@playwright/test";

// The page and the widget in a plain browser, through dev/preview.mjs: dist/ under Lobby's own page rules, with a
// stand-in for window.lobby, made-up notes in dev/notes, and a stand-in agent. tests/lobby runs it in a real Lobby.
type Q = { id: string; q: string; right: string; step: number | null; due: string | null; misses: number };
type Saved = { id: string; name: string; qs: Q[]; files: { path: string }[] };
let store = "", errors: string[] = [];
test.beforeEach(({ page }, info) => {
  store = `${info.workerIndex}-${Date.now()}-${Math.random()}`;
  errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (m) => { if (m.type() === "error") errors.push(m.text()); });
});
test.afterEach(() => { expect(errors).toEqual([]); });

const go = (page: Page, q = "", file = "page.html") => page.goto(`/${file}?store=${store}${q && `&${q}`}`);
const button = (page: Page, name: string | RegExp) => page.getByRole("button", { name, exact: typeof name === "string" });
const saved = (page: Page) => page.evaluate(async () => {
  const { state } = window.lobby, keys = (await state.keys()).filter((k) => k.startsWith("set."));
  return Promise.all(keys.map((k) => state.get(k)));
}) as Promise<unknown> as Promise<Saved[]>;
const day = (n: number) => { const d = new Date(); d.setDate(d.getDate() + n); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; };

async function makeSet(page: Page, name = "Biology"): Promise<void> {
  await button(page, /^(Choose your notes|New set)$/).click();
  await page.getByLabel(name, { exact: true }).click();
  await button(page, "Write questions").click();
  await expect(page.locator(".note")).toContainText("new question");
}
/** Answers the question on show, right or wrong, and gives back what it was. */
async function answer(page: Page, ok: boolean): Promise<Q> {
  const text = await page.locator(".q").innerText(), q = (await saved(page)).flatMap((s) => s.qs).find((x) => x.q === text)!;
  const options = page.locator(".opt"), all = await options.locator("span").allInnerTexts();
  await options.nth(ok ? all.indexOf(q.right) : all.findIndex((o) => o !== q.right)).click();
  await expect(page.locator(".after")).toBeVisible();
  return q;
}

test("the example can be tried with nothing set up, and is never saved", async ({ page }) => {
  await go(page, "nofolder");
  await expect(page.locator("h1")).toHaveText("Get quizzed on your own notes");
  await button(page, "Try the example").click();
  for (let i = 0; i < 200 && (await page.locator(".round").count()); i++) { await page.keyboard.press("a"); await page.keyboard.press("ArrowRight"); }
  await expect(page.locator("h1")).toContainText("of 4 right");
  await button(page, "Done").click();
  expect(await saved(page)).toEqual([]);
});

test("reads Markdown, PDF, Word and text notes, and gives them to a read-only task as data", async ({ page }) => {
  await go(page, "nofolder");
  await button(page, "Choose your notes").click();
  await button(page, "Choose your notes folder").click();
  for (const n of ["Biology", "Contract law", "French Revolution.txt"]) await page.getByLabel(n, { exact: true }).click();
  await expect(page.getByLabel("Name of the set")).toHaveValue("Uni notes");
  await expect(page.locator(".files")).toContainText("1 picture left out");
  await button(page, "20").click();
  await button(page, "Write questions").click();
  await expect(page.locator(".note")).toHaveText("20 new questions.");
  const req = await page.evaluate(() => (window as unknown as { tasks: { req: { prompt: string; data: string; mode?: string } }[] }).tasks[0]!.req);
  expect(req.mode).toBeUndefined();
  for (const words of ["Write 20 questions.", "[page 2]", "induced fit", "Postal rule", "Tennis Court Oath", "Krebs cycle"]) expect(req.data).toContain(words);
  expect(req.prompt).not.toContain("Krebs");
  const [s] = await saved(page);
  expect(s!.qs).toHaveLength(20);
  expect(s!.files).toHaveLength(4);
});

test("a question whose line is not in the notes is thrown away, and the person is told", async ({ page }) => {
  await go(page);
  await page.evaluate(() => { (window as unknown as { script: unknown }).script = () => [
    { q: "Kept?", right: "yes", wrong: ["no", "maybe", "never"], why: "", quote: "It makes most of the ATP", file: "n1" },
    { q: "Invented?", right: "yes", wrong: ["no", "maybe", "never"], why: "", quote: "It makes all of the ATP", file: "n1" },
    { q: "Two right answers?", right: "yes", wrong: ["Yes", "maybe", "never"], why: "", quote: "It makes most of the ATP", file: "n1" },
  ].map((x) => JSON.stringify(x)).join("\n"); });
  await makeSet(page);
  await expect(page.locator(".note")).toHaveText("1 new question. 1 more was thrown away because the line behind it is not in your notes.");
  await expect(page.locator(".questions li")).toHaveCount(1);
});

test("a miss comes back in the round and tomorrow, a right answer in 3 days, a guess tomorrow", async ({ page }) => {
  await go(page);
  await makeSet(page);
  await button(page, "Start, 10 today").click();
  const missed = await answer(page, false);
  await expect(page.locator(".opt.right span")).toHaveText(missed.right);
  await expect(page.locator(".after")).toContainText("It comes back tomorrow.");
  await expect(page.locator(".passage mark")).not.toBeEmpty();
  await button(page, "Next").click();
  const right = await answer(page, true);
  await expect(page.locator(".after")).toContainText("It comes back in 3 days.");
  await button(page, "Next").click();
  const guess = await answer(page, true);
  await button(page, "I guessed").click();
  await expect(page.locator(".after")).toContainText("Then it comes back tomorrow.");
  await button(page, "Next").click();
  for (let i = 0; i < 7; i++) { await answer(page, true); await button(page, "Next").click(); }
  // The one missed at the start is asked again before the round ends, and getting it right then changes nothing.
  await expect(page.locator(".q")).toHaveText(missed.q);
  await expect(page.getByText("You missed this one a moment ago.")).toBeVisible();
  await answer(page, true);
  await button(page, "Next").click();
  await expect(page.locator("h1")).toHaveText("9 of 10 right");
  await expect(page.locator(".missed li")).toHaveCount(1);
  await button(page, "Done").click();
  const qs = (await saved(page))[0]!.qs, of = (q: Q) => qs.find((x) => x.id === q.id)!;
  expect([of(missed).due, of(missed).misses, of(right).due, of(guess).due, of(guess).misses]).toEqual([day(1), 1, day(3), day(1), 0]);
  // Ten new ones are enough for a day; the eleventh waits.
  await button(page, "All sets").click();
  await expect(page.locator("h1")).toHaveText("Done for today");
});

test("an answer is saved as it is given, and a guess replaces it without counting twice", async ({ page }) => {
  await go(page);
  await makeSet(page);
  await button(page, "Start, 10 today").click();
  const missed = await answer(page, false);
  const of = async (q: Q) => (await saved(page))[0]!.qs.find((x) => x.id === q.id)!;
  await expect.poll(async () => (await of(missed)).misses).toBe(1);
  await button(page, "Next").click();
  const lucky = await answer(page, true);
  await expect.poll(async () => (await of(lucky)).due).toBe(day(3));
  await button(page, "I guessed").click();
  await expect.poll(async () => (await of(lucky)).due).toBe(day(1));
  expect(await page.evaluate(() => window.lobby.state.get("day"))).toMatchObject({ fresh: 2 });
  // Closed here, with no press of Next.
  await go(page);
  await expect(page.locator("h1")).toHaveText("8 questions today");
});

test("the end of a round only says a question waits longer when it does", async ({ page }) => {
  await go(page);
  await makeSet(page);
  const round = async () => { for (let i = 0; i < 10; i++) { await answer(page, true); await button(page, "Next").click(); } };
  await button(page, "Start, 10 today").click();
  await round();
  await expect(page.locator(".middle p").first()).toHaveText("Each one waits longer now before it comes back.");
  await button(page, "Done").click();
  await button(page, "Practise anyway").click();
  await round();
  await expect(page.locator(".middle p").first()).toContainText("None of them waits longer now");
});

test("the example can be tried again, and a set whose new questions must wait says so", async ({ page }) => {
  await go(page);
  for (let round = 0; round < 2; round++) {
    await button(page, "Try the example").click();
    for (let i = 0; i < 200 && (await page.locator(".round").count()); i++) { await page.keyboard.press("a"); await page.keyboard.press("ArrowRight"); }
    await button(page, "Done").click();
  }
  await makeSet(page);
  await button(page, "All sets").click();
  await page.evaluate((date) => window.lobby.state.set("day", { date, fresh: 10 } as never), day(0));
  await go(page);
  await page.locator(".sets button").first().click();
  await expect(page.getByText("can wait until tomorrow")).toBeVisible();
  await expect(button(page, "Practise anyway")).toHaveCount(0);
});

test("cancelling while the notes are read starts nothing", async ({ page }) => {
  await go(page);
  await page.evaluate(() => { const f = window.lobby.folders, read = f.read.bind(f); f.read = (async (...a: Parameters<typeof read>) => { await new Promise((r) => setTimeout(r, 400)); return read(...a); }) as typeof f.read; });
  await button(page, "Choose your notes").click();
  await page.getByLabel("French Revolution.txt", { exact: true }).click();
  await button(page, "Write questions").click();
  await expect(button(page, "Reading your notes")).toBeVisible();
  await button(page, "Cancel").click();
  await page.waitForTimeout(700);
  expect(await page.evaluate(() => (window as unknown as { tasks: unknown[] }).tasks.length)).toBe(0);
  expect(await saved(page)).toEqual([]);
});

test("someone who left the set's page is told how the writing ended", async ({ page }) => {
  await go(page);
  const write = async () => {
    await page.evaluate(() => { (window as unknown as { pace: number }).pace = 20; });
    await button(page, /^(Choose your notes|New set)$/).click();
    await page.getByLabel("French Revolution.txt", { exact: true }).click();
    await button(page, "Write questions").click();
    await expect(page.locator("#found")).toBeVisible();
    await button(page, "All sets").click();
  };
  await write();
  await expect(page.locator(".note")).toContainText(/^French Revolution: \d+ new questions\./);
  await page.evaluate(() => { (window as unknown as { script: unknown }).script = () => "I could not find anything to ask about in these notes, sorry. ".repeat(8); });
  await write();
  await expect(page.locator(".note")).toContainText("found nothing to ask");
  await expect(page.locator(".sets li")).toHaveCount(1);
  // Still there when they come back to the window, and gone once they have gone on.
  await page.evaluate(() => { document.querySelector(".hero")!.id = "old"; document.dispatchEvent(new Event("visibilitychange")); });
  await expect(page.locator("#old")).toHaveCount(0);
  await expect(page.locator(".note")).toContainText("found nothing to ask");
  await page.locator(".sets button").first().click();
  await button(page, "All sets").click();
  await expect(page.locator(".note")).toHaveCount(0);
});

test("leaving in the middle of a round keeps the answers given", async ({ page }) => {
  await go(page);
  await makeSet(page);
  await button(page, "Start, 10 today").click();
  await answer(page, false);
  await button(page, "Stop").click();
  await expect(page.locator(".questions")).toContainText("missed 1 time");
  await go(page);
  await expect(page.locator("h1")).toHaveText("9 questions today");
});

test("more questions sends the ones there are, so they are not asked twice", async ({ page }) => {
  await go(page);
  await makeSet(page);
  await button(page, "More questions").click();
  await expect(page.getByLabel("Enzymes.pdf")).toBeChecked();
  await button(page, "Write questions").click();
  await expect(page.locator(".note")).toHaveText("No new questions.");
  expect(await page.evaluate(() => (window as unknown as { tasks: { req: { data: string } }[] }).tasks[1]!.req.data)).toContain("Do not ask them again");
  await expect(page.locator(".questions li")).toHaveCount(11);
});

test("stopping the agent keeps what came", async ({ page }) => {
  await go(page);
  await page.evaluate(() => { (window as unknown as { pace: number }).pace = 60; });
  await button(page, "Choose your notes").click();
  await page.getByLabel("Biology", { exact: true }).click();
  await button(page, "Write questions").click();
  await expect(page.locator("#found")).toContainText("2 questions so far");
  await button(page, "Stop").click();
  await expect(page.locator(".note")).toContainText("new questions.");
  expect((await saved(page))[0]!.qs.length).toBeGreaterThanOrEqual(2);
});

test("what goes wrong is said in words, and leaves no empty set behind", async ({ page }) => {
  await go(page, "fail");
  await button(page, "Choose your notes").click();
  await button(page, "Write questions").click();
  await expect(page.getByRole("alert")).toHaveText("Tick a file, or paste some notes.");
  await page.getByLabel("Biology", { exact: true }).click();
  await button(page, "Write questions").click();
  await expect(page.getByRole("alert").last()).toHaveText("Your Claude usage limit is reached. Try again once it resets.");
  expect(await saved(page)).toEqual([]);
});

test("asks for the agent when it is off, and takes no for an answer", async ({ page }) => {
  await go(page, "off&refuse");
  await button(page, "Choose your notes").click();
  await page.getByLabel("Or paste some notes").fill("The mitochondria make most of the ATP in a cell.");
  await button(page, "Write questions").click();
  await expect(page.getByRole("alert")).toContainText("Read files with your agent");
  expect(await page.evaluate(() => (window as unknown as { tasks: unknown[] }).tasks.length)).toBe(0);
});

test("on a Lobby with no folder calls, pasted notes still work", async ({ page }) => {
  await go(page, "old");
  await button(page, "Choose your notes").click();
  await expect(page.locator(".files")).toContainText("too old to let an app read a folder");
  await page.getByLabel("Or paste some notes").fill("The Bastille fell on 14 July 1789. It held only seven prisoners, but it stood for royal power.");
  await page.getByLabel("Name of the set").fill("History");
  await button(page, "Write questions").click();
  await expect(page.locator(".note")).toHaveText("1 new question.");
  await expect(page.locator("h1")).toHaveText("History");
});

test("a set is renamed, loses a question, and is deleted", async ({ page }) => {
  await go(page);
  await makeSet(page);
  await button(page, "Rename").click();
  await page.getByRole("textbox", { name: "Name" }).fill("Bio, term 1");
  await page.keyboard.press("Enter");
  await expect(page.locator("h1")).toHaveText("Bio, term 1");
  await page.locator(".questions").getByRole("button").first().click();
  await expect(page.locator(".questions li")).toHaveCount(10);
  await page.locator(".doubts").getByRole("button").click();
  await expect(page.locator(".doubts")).toHaveCount(0);
  await button(page, "Delete").click();
  await page.locator("dialog").getByRole("button", { name: "Delete" }).click();
  await expect(page.locator("h1")).toHaveText("Get quizzed on your own notes");
  expect(await saved(page)).toEqual([]);
});

test("the tools add questions and tell what is missed, and never move a question", async ({ page }) => {
  await go(page);
  const call = (name: string, input: unknown) => page.evaluate(([n, i]) => (window as unknown as { tools: Record<string, (i: unknown) => Promise<Record<string, unknown>>> }).tools[n as string]!(i), [name, input] as const);
  const q = (n: number) => ({ question: `Question ${n}?`, right: "a", wrong: ["b", "c", "d"], source: "Chapter 1" });
  expect(await call("add_questions", { set: "Chemistry", questions: [q(1), q(2), q(1), { ...q(3), wrong: ["b"] }] })).toEqual({ added: 2, left_out: 2, set: "Chemistry", questions_now: 2 });
  expect(await call("add_questions", { set: "chemistry", questions: [q(2), q(4)] })).toMatchObject({ added: 1, questions_now: 3 });
  await expect(page.locator("h1")).toHaveText("3 questions today");
  await button(page, "Start").click();
  await answer(page, false);
  await expect(page.locator(".after")).toContainText("From Chapter 1, added by an agent");
  await button(page, "Stop").click();
  await expect(page.locator("h1")).toHaveText("2 questions today");
  const got = await call("get_progress", { set: "chem" }) as { sets: { missed_most: unknown[]; not_started: number }[] };
  expect([got.sets[0]!.missed_most.length, got.sets[0]!.not_started]).toEqual([1, 2]);
  expect(await call("get_progress", { set: "nope" })).toMatchObject({ sets: ["Chemistry"] });
});

test("the host runs a live quiz, and what they miss comes back tomorrow", async ({ page }) => {
  await go(page);
  await makeSet(page, "French Revolution.txt");
  await go(page, "as=host&slow=30");
  await expect(page.locator(".people li")).toHaveCount(4);
  await button(page, "5").click();
  await button(page, "Start the quiz").click();
  let wrong = 0;
  for (let n = 1; n <= 5; n++) {
    await expect(page.locator(".count span")).toHaveText(`Question ${n} of 5`);
    await expect(page.locator(".opt.right")).toHaveCount(0);
    await page.keyboard.press("a");
    await expect(page.locator(".opt.right")).toHaveCount(1);
    wrong += await page.locator(".opt.wrong").count();
    await button(page, n < 5 ? "Next question" : "See the result").click();
  }
  await expect(page.getByText(`You got ${5 - wrong} of 5 right.`)).toBeVisible();
  await expect.poll(async () => (await saved(page))[0]!.qs.filter((q) => q.due === day(1) && q.misses === 1).length).toBe(wrong);
  // The ones they got right in a hurry have not moved.
  expect((await saved(page))[0]!.qs.filter((q) => q.step === null)).toHaveLength(5 - wrong);
  await button(page, "Another quiz").click();
  await expect(page.locator("h1")).toHaveText("Set up the quiz");
  await button(page, "End session").click();
  await expect(page.locator("h1")).toContainText("today");
});

test("a page closed in the middle of a live quiz goes on with its count when it is opened again", async ({ page }) => {
  await go(page);
  await makeSet(page, "French Revolution.txt");
  // At a clock that stands still, the preview's next quiz has the id of this one, as if the session had never stopped.
  await page.clock.setFixedTime(new Date());
  const tally = () => page.evaluate(() => window.lobby.state.get("live")) as Promise<unknown> as Promise<{ ids: { id: string }[]; seen: number[]; right: number; missed: unknown[] }>;
  const play = async (n: number) => {
    await go(page, "as=host&slow=30");
    await button(page, "5").click();
    await button(page, "Start the quiz").click();
    for (let i = 1; i <= n; i++) {
      await expect(page.locator(".count span")).toHaveText(`Question ${i} of 5`);
      await page.keyboard.press("a");
      await expect(page.locator(".opt.right")).toHaveCount(1);
      if (i < n) await button(page, "Next question").click();
    }
    await expect.poll(async () => (await tally()).seen).toEqual(Array.from({ length: n }, (_, i) => i));
    return tally();
  };
  const before = await play(1), after = await play(2);
  expect([before.right + before.missed.length, after.right + after.missed.length]).toEqual([1, 2]);
  expect(after.ids).toEqual(before.ids);
});

test("the copy of the page Lobby runs unseen in a session keeps no tally", async ({ page }) => {
  await go(page, "as=guest&unseen");
  await page.evaluate(() => {
    const say = (window as unknown as { hostSays(from: number, d: unknown): void }).hostSays;
    say(0, { t: "set", title: "Law", seconds: 10, questions: [{ q: "Q?", options: ["w", "x", "y", "z"], answer: 2, why: "", quote: "", from: "" }] });
    say(0, { t: "start" });
    say(0, { t: "show" });
  });
  await page.waitForTimeout(400);
  expect(await page.evaluate(() => window.lobby.state.get("live"))).toBeUndefined();
  await expect(page.locator(".live")).toHaveCount(0);
});

test("a guest plays along and keeps what they missed", async ({ page }) => {
  await go(page, "as=guest&slow=5000&read=700");
  await expect(page.locator("h1")).toHaveText("You're in");
  await expect(button(page, "Copy invitation")).toHaveCount(0);
  await page.evaluate(() => {
    const say = (window as unknown as { hostSays(from: number, d: unknown): void }).hostSays;
    say(0, { t: "set", title: "Law", seconds: 10, questions: [0, 1].map((n) => ({ q: `Question ${n}?`, options: ["w", "x", "y", "z"], answer: 2, why: "Because.", quote: "a line of Maya's notes", from: "Law.md" })) });
    say(0, { t: "start" });
  });
  await expect(page.locator(".q")).toHaveText("Question 0?");
  await page.locator(".opt").nth(2).click();
  await page.evaluate(() => (window as unknown as { hostSays(from: number, d: unknown): void }).hostSays(0, { t: "show" }));
  await expect(page.locator(".verdict")).toContainText("points. Because.");
  await expect(page.locator(".q")).toHaveText("Question 1?");
  await page.locator(".opt").nth(0).click();
  await page.evaluate(() => (window as unknown as { hostSays(from: number, d: unknown): void }).hostSays(0, { t: "show" }));
  await expect(page.locator("h1")).toHaveText("You won");
  await button(page, "Keep the one I missed").click();
  await expect(page.getByText("What you missed is in your sets now")).toBeVisible();
  expect((await saved(page)).map((s) => [s.name, s.qs.map((q) => q.right)])).toEqual([["From a live quiz: Law", ["y"]]]);
});

test("the widget says how many wait, then that the day is done", async ({ page }) => {
  await go(page, "", "widget.html");
  await expect(page.locator("#open")).toHaveText("Quizfrom your own notes");
  await go(page);
  await makeSet(page, "French Revolution.txt");
  await go(page, "", "widget.html");
  await expect(page.locator("#open")).toHaveText("5questions today");
  await go(page);
  await button(page, "Start").click();
  for (let i = 0; i < 5; i++) { await answer(page, i > 0); await button(page, "Next").click(); }
  await answer(page, true);
  await button(page, "Next").click();
  await go(page, "", "widget.html");
  await expect(page.locator("#open")).toHaveText("Done1 back tomorrow");
  await page.locator("#open").click();
  expect(await page.evaluate(() => (window as unknown as { opened: boolean }).opened)).toBe(true);
});

test("a whole round fits a laptop's window without scrolling, and can be played from the keyboard", async ({ page }) => {
  await page.setViewportSize({ width: 1220, height: 696 });
  await go(page);
  const over = () => page.evaluate(() => document.documentElement.scrollHeight - document.documentElement.clientHeight);
  expect(await over()).toBeLessThanOrEqual(0);
  await makeSet(page);
  await button(page, "All sets").click();
  expect(await over()).toBeLessThanOrEqual(0);
  await button(page, "Start").click();
  for (let i = 0; i < 10; i++) {
    await page.keyboard.press("b");
    await expect(page.locator(".after")).toBeVisible();
    expect(await over(), await page.locator(".q").innerText()).toBeLessThanOrEqual(0);
    await page.keyboard.press("Enter");
  }
  await page.keyboard.press("Escape");
  await expect(page.locator("h1")).toHaveText("Done for today");
});

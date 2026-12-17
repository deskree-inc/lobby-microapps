import { expect, test } from "@playwright/test";

// The tools, as an agent calls them through Lobby (the preview's stand-in serves them as window.tools[name]).
type Tools = Record<string, (input: unknown) => Promise<any>>;
type Page = import("@playwright/test").Page;
const call = (page: Page, name: string, input: unknown) =>
  page.evaluate(([n, i]) => (window as unknown as { tools: Tools }).tools[n as string](i), [name, input] as const);
const logged = (page: Page) => page.evaluate(() => (window as unknown as { logged: any[] }).logged);

test("an agent asks, keeps working, and picks up the answer the person clicked", async ({ page }) => {
  await page.goto("/page.html");
  await expect(page.locator(".empty-title")).toHaveText("No questions yet");

  const asked = await call(page, "ask_person", {
    project: "/Users/you/Projects/shop/", question: "Stripe or Paddle for the new checkout?",
    options: ["Stripe", "Paddle", "Stripe"], assumption: "Stripe", context: "Paddle handles VAT for us.", by: "Claude Code",
  });
  expect(asked).toMatchObject({ status: "open", askedBefore: false, openQuestionsForProject: 1 });
  // The same open question again gives back the same id.
  const again = await call(page, "ask_person", { project: "/Users/you/Projects/shop/packages/api", question: "stripe or paddle for the new checkout?" });
  expect(again).toMatchObject({ id: asked.id, askedBefore: true });

  const before = await call(page, "get_answer", { id: asked.id });
  expect(before).toMatchObject({ status: "open", options: ["Stripe", "Paddle"], next: "No answer yet. Keep going with: Stripe" });

  // The page shows it, with the agent's assumption marked on its option.
  const card = page.locator(".open-questions .question");
  await expect(card).toHaveCount(1);
  await expect(card.locator(".q-project")).toHaveText("shop");
  await expect(card.locator(".q-assume")).toHaveText("Meanwhile: Stripe");
  await expect(card.locator(".q-option.assumed")).toHaveText("Stripe");
  await card.locator(".q-context summary").click();
  await expect(card.locator(".q-context p")).toHaveText("Paddle handles VAT for us.");

  // An agent waiting with `wait` gets the answer as soon as the person clicks.
  const waiting = call(page, "get_answer", { id: asked.id, wait: 10 });
  await card.getByRole("button", { name: "Paddle" }).click();
  expect(await waiting).toMatchObject({ status: "answered", answer: "Paddle" });
  await expect(page.locator(".summary")).toHaveText("Nothing waits for you.");
  await expect(page.locator(".empty-title")).toHaveText("All answered");
  await page.locator(".closed-title").click();
  await expect(page.locator(".closed-questions .q-answer")).toHaveText("Paddle");
  await expect(page.locator(".closed-questions .q-foot")).toContainText("picked up");

  // The decision went to Handoff notes, for the project.
  expect(await logged(page)).toEqual([{ microapp: "handoff-notes", tool: "add_note", input: {
    project: "/Users/you/Projects/shop", kind: "note", by: "Ask-me desk",
    text: 'Decided: Stripe or Paddle for the new checkout? The person answered "Paddle".',
  } }]);
  await expect(page.locator(".log-status")).toContainText("Last decision logged");
});

test("the next session picks up answers by project, once", async ({ page }) => {
  await page.goto("/page.html");
  const a = await call(page, "ask_person", { project: "/Users/you/Projects/blog", question: "Tabs or spaces?" });
  await call(page, "ask_person", { project: "/Users/you/Projects/blog", question: "Dark mode by default?", urgent: true });
  await call(page, "ask_person", { project: "/Users/you/Projects/other", question: "Unrelated?" });

  // Urgent first, then the longest waiting.
  await expect(page.locator(".open-questions .q-text")).toHaveText(["Dark mode by default?", "Tabs or spaces?", "Unrelated?"]);
  await expect(page.locator(".summary")).toHaveText("3 questions wait for you, 1 urgent.");
  await expect(page.locator(".filter")).toHaveText([/All\s*3/, /blog\s*2/, /other\s*1/]);
  await page.locator(".filter", { hasText: "blog" }).click();
  await expect(page.locator(".open-questions .question")).toHaveCount(2);

  // A written answer, sent with ⌘↩.
  const field = page.locator(".question", { hasText: "Tabs or spaces?" }).locator("textarea");
  await field.fill("Spaces, two of them.");
  await field.press("Control+Enter");
  await expect(page.locator(".open-questions .question")).toHaveCount(1);

  expect((await call(page, "get_answer", { project: "blog" })).answers).toEqual([expect.objectContaining({ id: a.id, answer: "Spaces, two of them." })]);
  expect(await call(page, "get_answer", { project: "/Users/you/Projects/blog/src" })).toEqual({ answers: [], stillOpen: 1 });
  expect((await call(page, "list_questions", { project: "blog", includeClosed: true })).total).toBe(2);
  expect((await call(page, "list_questions", {})).total).toBe(2);
});

test("Your call, withdrawing, and the refusals", async ({ page }) => {
  await page.goto("/page.html?nohandoff");
  const a = await call(page, "ask_person", { project: "app", question: "Rename the module?", assumption: "Leave the name" });
  const b = await call(page, "ask_person", { project: "app", question: "Bump the major version?" });

  await page.locator(".question", { hasText: "Rename" }).getByRole("button", { name: "Your call" }).click();
  expect(await call(page, "get_answer", { id: a.id })).toMatchObject({ status: "answered", yourCall: true, next: "The person left it to you: go with what you think is best." });
  // Handoff notes is not there: the answer still counts, and the page says why nothing was logged.
  await expect(page.locator(".log-status")).toContainText("was not logged");

  expect((await call(page, "withdraw_question", { id: b.id, reason: "Settled by the changelog" })).question).toMatchObject({ status: "withdrawn", reason: "Settled by the changelog" });
  await expect(page.locator(".open-questions .question")).toHaveCount(0);
  await page.locator(".closed-title").click();
  await expect(page.locator(".closed-questions .q-foot").first()).toContainText("Withdrawn just now: Settled by the changelog");

  // An empty answer is refused on the page; bad ids and missing arguments are refused to agents.
  await call(page, "ask_person", { project: "app", question: "Third?" });
  await page.locator(".open-questions .q-send").click();
  await expect(page.locator(".problem")).toHaveText("Write an answer, or pick one.");
  await expect(call(page, "get_answer", {})).rejects.toThrow("Give the id from ask_person, or your project.");
  await expect(call(page, "get_answer", { id: "nope" })).rejects.toThrow("There is no question with that id.");
  await expect(call(page, "ask_person", { project: " ", question: "x" })).rejects.toThrow("Name the project");

  // Turning the log off keeps answers here only.
  await page.locator(".log-decisions").uncheck();
  await expect(page.locator(".log-status")).toHaveText("Answers stay here only.");
  await page.locator(".clear").click();
  await expect(page.locator(".closed")).toBeHidden();
});

test("with sessions on, each question says whether its session still runs", async ({ page }) => {
  await page.goto("/page.html?seed");
  await expect(page.locator(".q-live")).toHaveCount(0);
  await page.locator(".show-sessions").click();
  await expect(page.locator(".show-sessions")).toBeHidden();
  await expect(page.locator(".question", { hasText: "pinned items" }).locator(".q-live")).toHaveText("Session running");
  await expect(page.locator(".question", { hasText: "currency" }).locator(".q-live")).toHaveText("No session open: the next one picks it up");
  await page.locator(".share").click();
  expect(await page.evaluate(() => (window as unknown as { asked: string[] }).asked)).toEqual(["sessions", "outside-tools"]);
});

test("the widget counts, shows the first in line, and answers an option from Home", async ({ page }) => {
  await page.setViewportSize({ width: 150, height: 150 });
  await page.goto("/widget.html?seed");
  await expect(page.locator(".count")).toHaveText("3");
  await expect(page.locator(".sub")).toHaveText("1 urgent");
  await expect(page.locator(".first")).toBeHidden();
  await page.setViewportSize({ width: 314, height: 150 });
  await expect(page.locator(".first-project")).toHaveText("clipdeck · urgent");
  await expect(page.locator(".first-text")).toContainText("pinned items");
  await page.setViewportSize({ width: 314, height: 314 });
  await expect(page.locator(".list .item")).toHaveCount(2);
  await expect(page.locator(".list .more")).toHaveText("1 more on the page");
  await page.locator(".item", { hasText: "currency" }).getByRole("button", { name: "USD 1,234.50" }).click();
  await expect(page.locator(".count")).toHaveText("2");
  expect(await page.evaluate(() => (window as unknown as { opened?: boolean }).opened)).toBeUndefined();
  expect((await logged(page))[0].input.text).toContain('"USD 1,234.50"');
  await page.locator(".name").click();
  expect(await page.evaluate(() => (window as unknown as { opened?: boolean }).opened)).toBe(true);
  // The widget serves the tools too, while the page is closed.
  await call(page, "ask_person", { project: "relay", question: "x?" });
  await expect(page.locator(".count")).toHaveText("3");
});

test("an agent that cannot go on asks and waits in one call; the desk notifies and publishes", async ({ page }) => {
  await page.goto("/page.html?notify&away");
  const waiting = call(page, "ask_person", { project: "/Users/you/Projects/api", question: "Drop the users table?", options: ["Yes", "No"], urgent: true, by: "Codex", wait: 600 });
  const card = page.locator(".open-questions .question");
  await expect(card).toHaveCount(1);
  await page.waitForTimeout(2500);
  // The answer reaches the waiting call through the desk's own event, well before its next read of the state (2 s).
  const t0 = Date.now();
  await card.getByRole("button", { name: "No" }).click();
  expect(await waiting).toMatchObject({ status: "answered", answer: "No", askedBefore: false });
  expect(Date.now() - t0).toBeLessThan(800);

  expect(await page.evaluate(() => (window as unknown as { notified: unknown[] }).notified)).toEqual([
    { title: "Urgent: Codex asks about api", body: "Drop the users table?" },
  ]);
  const published = await page.evaluate(() => (window as unknown as { published: { event: string; data: any }[] }).published);
  expect(published.map((p) => p.event)).toEqual(["question-asked", "question-answered"]);
  expect(published[1].data).toMatchObject({ project: "/Users/you/Projects/api", answer: "No", yourCall: false });

  // Asking the same question again neither notifies nor publishes twice.
  await call(page, "ask_person", { project: "api", question: "Rename it?" });
  await call(page, "ask_person", { project: "api", question: "Rename it?" });
  expect((await page.evaluate(() => (window as unknown as { notified: unknown[] }).notified)).length).toBe(2);
  const withdrawn = await call(page, "list_questions", { project: "api" });
  await call(page, "withdraw_question", { id: withdrawn.questions[0].id });
  expect((await page.evaluate(() => (window as unknown as { published: { event: string }[] }).published)).map((p) => p.event).pop()).toBe("question-withdrawn");
});

test("a new question does not notify while the person works on the page", async ({ page }) => {
  await page.goto("/page.html?notify");
  await call(page, "ask_person", { project: "api", question: "Seen already?" });
  await expect(page.locator(".open-questions .question")).toHaveCount(1);
  expect(await page.evaluate(() => (window as unknown as { notified: unknown[] }).notified)).toEqual([]);
});

test("a wake reminds once of questions that have waited half an hour", async ({ page }) => {
  await page.goto("/page.html?seed&notify");
  await expect(page.locator(".open-questions .question")).toHaveCount(3);
  const wake = () => page.evaluate(() => (window as unknown as { wake: () => void }).wake());
  await wake();
  await expect.poll(() => page.evaluate(() => (window as unknown as { notified: unknown[] }).notified)).toEqual([
    { title: "2 questions still wait for you", body: "clipdeck: Should pinned items sync across devices, or stay on this Mac?" },
  ]);
  await wake();
  await page.waitForTimeout(300);
  expect((await page.evaluate(() => (window as unknown as { notified: unknown[] }).notified)).length).toBe(1);
  await page.locator(".notify-me").click();
  expect(await page.evaluate(() => (window as unknown as { asked: string[] }).asked)).toEqual(["notifications", "background"]);
});

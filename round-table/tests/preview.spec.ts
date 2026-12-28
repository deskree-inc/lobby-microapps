import { expect, Page, test } from "@playwright/test";
import { school, state } from "../dev/school.mjs";

const errors: string[] = [];
test.beforeEach(({ page }) => {
  errors.length = 0;
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (m) => { if (m.type() === "error") errors.push(m.text()); });
});
test.afterEach(() => expect(errors).toEqual([]));

const tasks = (page: Page) => page.evaluate(() => (window as never as { tasks: unknown[] }).tasks.length);
const card = (page: Page, text: string) => page.locator(".card", { hasText: text });
const person = (page: Page, name: string) => page.locator(".per", { hasText: name });
/** Opens the page on what Lobby has kept so far. */
async function openWith(page: Page, kept: object, path = "/page.html"): Promise<void> {
  await page.goto("/_preview/lobby.js");
  await page.evaluate((s) => sessionStorage.setItem("state", JSON.stringify(s)), kept);
  await page.goto(path);
}
async function start(page: Page, query = ""): Promise<void> {
  await page.goto(`/page.html${query}`);
  await page.getByLabel("Your decision").fill("Should we open a second shop?");
  await page.getByRole("button", { name: "Hear what they think" }).click();
}

test("a new table holds nothing, says what it does and asks for a decision", async ({ page }) => {
  await page.goto("/page.html");
  await expect(page.getByLabel("Your decision")).toBeFocused();
  await expect(page.locator(".about")).toContainText("watch who changes their mind");
  await expect(page.locator(".table-view")).toBeHidden();
  await expect(page.getByRole("button", { name: "Back to the table" })).toBeHidden();
  const call = (name: string, input: object) => page.evaluate(([n, i]) => (window as never as { tools: Record<string, (i: unknown) => Promise<unknown>> }).tools[n as string](i), [name, input]);
  expect(await call("read_table", {})).toMatchObject({ question: null });
  expect(await call("offer_fact", { fact: "Rents fell" })).toMatchObject({ ok: false, reason: expect.stringContaining("offer_decision") });
  expect(await page.evaluate(() => window.lobby.state.keys())).toEqual([]);
  // A draft from an agent has no table to wait beside, so it is in the form, also after a reload.
  await call("offer_decision", { question: "Should we hire a baker?" });
  await expect(page.getByLabel("Your decision")).toHaveValue("Should we hire a baker?");
  await page.reload();
  await expect(page.getByLabel("Your decision")).toHaveValue("Should we hire a baker?");
  await expect(page.locator(".from-agent")).toBeVisible();
});

test("the sample of version 1.0.0 goes, unless the person made it theirs", async ({ page }) => {
  const old = () => ({ ...school(), id: "example", example: true }), keys = () => page.evaluate(() => window.lobby.state.keys());
  // Only its own cards tapped.
  const tapped = old();
  tapped.facts[1]!.on = 5;
  await openWith(page, { current: "example", "t.example": tapped });
  await expect(page.getByLabel("Your decision")).toBeVisible();
  expect(await keys()).toEqual(["current"]);
  // Something said to an adviser: it stays, as a decision like any other, and can be deleted.
  const said = old();
  said.seats[0]!.talk.push({ you: "We have savings", say: "Then I worry less.", shift: 20, at: 6 });
  await openWith(page, { current: "example", "t.example": said });
  await expect(page.locator(".question")).toHaveText("Should our school move to a four-day week?");
  await person(page, "Money").click();
  await expect(page.locator(".bub-say")).toHaveText("Then I worry less.");
  await page.getByRole("button", { name: "Your decisions" }).click();
  await expect(page.locator(".list li small")).toHaveText("1 of 5 is for it.");
  await page.getByRole("button", { name: /^Delete:/ }).click();
  await page.getByText("Delete it").click();
  await expect(page.locator(".about")).toBeVisible();
  expect(await keys()).toEqual(["current"]);
});

test("facts already heard go on and off the table without asking anyone", async ({ page }) => {
  await openWith(page, state());
  await expect(page.locator(".tally")).toHaveText("1 of 5 is for it.");
  await expect(page.locator(".bub-name")).toHaveText("Parents");
  await card(page, "Friday childcare is free").locator(".card-in").click();
  await expect(page.locator(".bub-say")).toHaveText("If Fridays are covered, I'm happy to try it.");
  await expect(page.locator(".tally")).toHaveText("2 of 5 are for it.");
  await expect(person(page, "Money")).toHaveClass(/is-unread/);
  await card(page, "Friday childcare is free").locator(".card-in").click();
  await expect(page.locator(".tally")).toHaveText("1 of 5 is for it.");
  expect(await tasks(page)).toBe(0);
});

test("a new decision seats five, each asked on their own, and their wishes become cards", async ({ page }) => {
  await start(page);
  await expect(page.locator(".tally")).toHaveText("2 of 5 are for it.");
  expect(await tasks(page)).toBe(5);
  await expect(page.locator(".card")).toHaveCount(5);
  await expect(page.locator(".bub-name")).toHaveText("Skeptic");
  // The skeptic asked for this one, so only the other four are asked.
  await card(page, "A similar place").locator(".card-in").click();
  await expect(page.locator(".bub-say")).toHaveText("All right. That is more than a good start.");
  await expect(page.locator(".status-act")).toHaveText("Let them hear each other");
  expect(await tasks(page)).toBe(9);
  await page.reload();
  await expect(page.locator(".question")).toHaveText("Should we open a second shop?");
  await expect(card(page, "A similar place").locator(".card-in")).toHaveAttribute("aria-pressed", "true");
});

test("facts put on together are judged one after the other", async ({ page }) => {
  await start(page);
  await expect(page.locator(".card")).toHaveCount(5);
  await page.getByLabel("A new fact").fill("Rent went down by a third");
  await page.getByLabel("A new fact").press("Enter");
  await page.getByLabel("A new fact").fill("The baker next door is closing");
  await page.getByLabel("A new fact").press("Enter");
  await expect(card(page, "The baker")).toContainText("Up next");
  await expect.poll(() => tasks(page)).toBe(15);
  await expect(page.locator(".status-act")).toHaveText("Let them hear each other");
  const last = await page.evaluate(() => (window as never as { tasks: { req: { data: string } }[] }).tasks.at(-1)!.req.data);
  expect(last).toContain("On the table, in order:\n- Rent went down by a third");
});

test("dragging someone along the line asks what it would take", async ({ page }) => {
  await start(page);
  await expect(page.locator(".card")).toHaveCount(5);
  await page.waitForTimeout(1200);
  const box = (await person(page, "Skeptic").boundingBox())!;
  await page.mouse.move(box.x + box.width / 2, box.y + 60);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width / 2 + 500, box.y + 60, { steps: 8 });
  await expect(page.locator(".hint")).toHaveText("What would it take to get Skeptic here?");
  await page.mouse.up();
  await expect(card(page, "Someone guarantees it in writing")).toContainText("Asked by Skeptic");
  await card(page, "Someone guarantees").locator(".card-in").click();
  await expect(page.locator(".bub-say")).toHaveText("In writing? Then I can stand here.");
});

test("a quick flick counts as a drag, at the size of Lobby's window", async ({ page }) => {
  await page.setViewportSize({ width: 1220, height: 696 });
  await start(page);
  await expect(page.locator(".card")).toHaveCount(5);
  await page.waitForTimeout(1200);
  const box = (await person(page, "Skeptic").boundingBox())!;
  await page.mouse.move(box.x + box.width / 2, box.y + 60);
  await page.mouse.down();
  await page.mouse.move(1000, box.y - 40, { steps: 2 });
  await page.mouse.up();
  await expect(card(page, "Someone guarantees it in writing")).toBeVisible();
  // The question, the advisers and the cards stay in view together, and no name hides another.
  await page.getByLabel("A new fact").fill("Rent went down by a third");
  await page.getByLabel("A new fact").press("Enter");
  await expect(page.locator(".status-act")).toHaveText("Let them hear each other");
  await page.waitForTimeout(1500);
  expect(await page.evaluate(() => [scrollY, document.documentElement.scrollHeight <= innerHeight])).toEqual([0, true]);
  await expect(card(page, "Rent went down")).toBeInViewport({ ratio: 0.95 });
  const names = (await page.locator(".per-name").evaluateAll((all) => all.map((n) => n.getBoundingClientRect()).map((r) => [r.left, r.right]))).sort((a, b) => a[0] - b[0]);
  for (let i = 1; i < names.length; i++) expect(names[i][0]).toBeGreaterThanOrEqual(names[i - 1][1]);
});

test("long names, facts and answers still fit in Lobby's window", async ({ page }) => {
  await page.setViewportSize({ width: 1220, height: 696 });
  await start(page);
  await expect(page.locator(".card")).toHaveCount(5);
  await page.waitForTimeout(500);
  await page.evaluate(async () => {
    const { state } = window.lobby, id = await state.get("current") as string, t = await state.get(`t.${id}`) as never as { seats: Record<string, unknown>[]; facts: Record<string, unknown>[] };
    t.seats.forEach((s, i) => Object.assign(s, { name: ["Propietario", "Dental Assistant", "Patient Advocate", "Competitor Analyst", "Skeptic"][i] }));
    const say = "If the two parents themselves agree in writing to an opt-in rotation, my fairness worry disappears, and Saturday revenue from new patients clearly justifies it, though I would still want to see it tried for three months first.";
    t.facts.forEach((f, i) => Object.assign(f, { text: "Both assistants with small children confirm in writing they're fine with a fixed, opt-in Saturday rotation", on: i ? i + 1 : 0, moves: Object.fromEntries(t.seats.map((s, k) => [s.id, { shift: 5 * k, say }])) }));
    Object.assign(t, { question: "Should our dental clinic open on Saturdays before the summer season?", decided: { choice: "yes", why: "", at: 1 } });
    await state.set(`t.${id}`, t as never);
  });
  await page.reload();
  await person(page, "Dental Assistant").click();
  await page.waitForTimeout(1500);
  await page.screenshot({ path: "test-results/long.png" });
  expect(await page.evaluate(() => document.documentElement.scrollHeight - innerHeight)).toBeLessThanOrEqual(0);
  // (a one-word name stays on one line)
  expect((await person(page, "Propietario").locator(".per-name").boundingBox())!.height).toBeLessThan(28);
  const edges = await page.locator(".bub-head > *").evaluateAll((all) => all.map((n) => n.getBoundingClientRect()).map((r) => [r.left, r.right]));
  for (let i = 1; i < edges.length; i++) expect(edges[i][0]).toBeGreaterThanOrEqual(edges[i - 1][1]);
});

test("arguing with one adviser asks only that one", async ({ page }) => {
  await start(page);
  await expect(page.locator(".card")).toHaveCount(5);
  await person(page, "Money").click();
  await page.locator("#say").fill("We saved for this for ten years");
  await page.locator("#say").press("Enter");
  await expect(page.locator(".bub-say")).toHaveText("That is fair. It moves me a little, not all the way.");
  await expect(page.locator(".bub-about")).toContainText("We saved for this");
  expect(await tasks(page)).toBe(6);
});

test("hearing each other is a card that comes off like any other", async ({ page }) => {
  await start(page);
  await page.getByRole("button", { name: "Let them hear each other" }).click();
  await expect(page.locator(".card.is-round .card-in")).toHaveAttribute("aria-pressed", "true");
  await expect(page.locator(".bub-say")).toHaveText("People has a point, but nobody has answered my question.");
  await expect.poll(() => tasks(page)).toBe(10);
});

test("a failure says why and asks only those who did not answer", async ({ page }) => {
  await start(page);
  await expect(page.locator(".card")).toHaveCount(5);
  await page.evaluate(() => { (window as never as { failNext: number }).failNext = 2; });
  await page.getByLabel("A new fact").fill("Rent went down");
  await page.getByLabel("A new fact").press("Enter");
  await expect(page.locator(".status")).toHaveText("Your Claude usage limit is reached. Try again once it resets.");
  await page.getByRole("button", { name: "Try again" }).click();
  await expect(page.locator(".status-act")).toHaveText("Let them hear each other");
  expect(await tasks(page)).toBe(12);
});

test("an answer in the wrong form is a failure, not a made-up position", async ({ page }) => {
  await start(page, "?garbled");
  await expect(page.locator(".status")).toHaveText("The answer did not come back in the expected form.");
  await expect(page.locator(".tally")).toHaveText("Nobody has answered yet.");
});

test("an answer in another language than the question is asked for again", async ({ page }) => {
  await page.goto("/page.html?stray");
  await page.getByLabel("Your decision").fill("Should we open on the first of May?");
  await page.getByRole("button", { name: "Hear what they think" }).click();
  await expect(page.locator(".tally")).toHaveText("2 of 5 are for it.");
  await expect(page.locator(".bub-say")).toHaveText("We said the same thing last time, and look.");
  expect(await tasks(page)).toBe(10);
});

test("with agent tasks off, one button turns them on and carries on", async ({ page }) => {
  await start(page, "?off");
  await page.getByRole("button", { name: "Turn it on" }).click();
  await expect(page.locator(".tally")).toHaveText("2 of 5 are for it.");
});

test("stop leaves the table as it was", async ({ page }) => {
  await openWith(page, state(), "/page.html?slow");
  await page.getByLabel("A new fact").fill("The roof needs work");
  await page.getByLabel("A new fact").press("Enter");
  await page.getByRole("button", { name: "Stop" }).click();
  await expect(card(page, "The roof needs work").locator(".card-in")).toHaveAttribute("aria-pressed", "false");
  await expect(page.locator(".tally")).toHaveText("1 of 5 is for it.");
});

test("seats that fit, a decision on record, and the list of decisions", async ({ page }) => {
  await openWith(page, state());
  await page.getByRole("button", { name: "New decision" }).click();
  await page.getByRole("button", { name: "Should the clinic open on Saturdays?" }).click();
  await page.getByRole("button", { name: "Pick five for this decision" }).click();
  await expect(page.locator(".seat").first()).toHaveText("Nurses");
  await page.getByRole("button", { name: "Hear what they think" }).click();
  await expect(person(page, "Nurses")).toBeVisible();
  await expect(page.locator(".status-act")).toHaveText("Let them hear each other");
  await page.getByRole("button", { name: "Decide", exact: true }).click();
  await page.getByRole("button", { name: "Not yet" }).click();
  await page.getByLabel("Why, in a line").fill("After the summer");
  await expect(page.locator("#wu")).toHaveValue(/Decision: Not yet\. After the summer/);
  await page.getByRole("button", { name: "Done" }).click();
  await expect(page.locator(".stamp")).toHaveText("You decided: not yet");
  await page.getByRole("button", { name: "Your decisions" }).click();
  await expect(page.locator(".list li")).toHaveCount(2);
  await page.getByRole("button", { name: /^Delete: Should the clinic/ }).click();
  await page.getByText("Delete it").click();
  await expect(page.locator(".list li")).toHaveCount(1);
  await expect(page.locator(".question")).toHaveText("Should our school move to a four-day week?");
});

test("agents read the table and hand things over, and nothing starts by itself", async ({ page }) => {
  await start(page);
  await expect(page.locator(".card")).toHaveCount(5);
  await page.waitForTimeout(400);
  const call = (name: string, input: object) => page.evaluate(([n, i]) => (window as never as { tools: Record<string, (i: unknown) => Promise<Record<string, unknown>>> }).tools[n as string](i), [name, input]);
  expect(await call("offer_fact", { fact: "Rents fell 12% this year.", source: "City report" })).toMatchObject({ ok: true, onTheTable: false });
  await expect(card(page, "Rents fell 12%")).toContainText("From your agent: City report");
  expect(await call("read_table", {})).toMatchObject({ verdict: "2 of 5 are for it." });
  await call("offer_decision", { question: "Should we hire a baker?", seats: [{ name: "Bakers" }] });
  await page.getByRole("button", { name: "Look at it" }).click();
  await expect(page.getByLabel("Your decision")).toHaveValue("Should we hire a baker?");
  await expect(page.locator(".seat").first()).toHaveText("Bakers");
  expect(await tasks(page)).toBe(5);
});

test("the widget shows the table and opens the page", async ({ page }) => {
  await page.setViewportSize({ width: 150, height: 150 });
  await page.goto("/widget.html");
  await expect(page.locator(".q")).toHaveText("What are you deciding?");
  await expect(page.locator(".sum")).toHaveText("Ask five advisers");
  await openWith(page, state(), "/widget.html");
  await expect(page.locator(".sum")).toHaveText("1 of 5 is for it.");
  await expect(page.locator(".line svg")).toHaveCount(5);
  await page.locator(".widget").click();
  expect(await page.evaluate(() => (window as never as { opened: boolean }).opened)).toBe(true);
});

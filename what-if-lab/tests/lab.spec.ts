import { expect, Page, test } from "@playwright/test";
import { LAB } from "../dev/decisions.mjs";

type W = Window & { tools: Record<string, (i: unknown) => Promise<any>>; answers: unknown[]; tasks: { req: { prompt: string; data: string; keep?: boolean }; after?: string }[]; ended: string[]; asked: string[]; opened?: boolean };
const call = (page: Page, name: string, input: unknown) => page.evaluate(([n, i]) => (window as unknown as W).tools[n as string](i), [name, input] as const);
const answer = (page: Page, ...a: unknown[]) => page.evaluate((x) => { (window as unknown as W).answers.push(...x); }, a);
const tasks = (page: Page) => page.evaluate(() => (window as unknown as W).tasks.map((t) => ({ prompt: t.req.prompt, data: t.req.data, after: t.after })));
/** The odds once they stop counting. */
const odds = async (page: Page) => { await page.waitForTimeout(550); return Number(await page.locator(".number").textContent()); };
const drag = async (page: Page, from: { x: number; y: number }, to: { x: number; y: number }) => {
  await page.mouse.move(from.x, from.y); await page.mouse.down();
  await page.mouse.move((from.x + to.x) / 2, (from.y + to.y) / 2, { steps: 4 }); await page.mouse.move(to.x, to.y, { steps: 4 }); await page.mouse.up();
};
const middle = async (page: Page, s: string) => { const b = (await page.locator(s).first().boundingBox())!; return { x: b.x + b.width / 2, y: b.y + b.height / 2 }; };

const MODEL = {
  title: "Food truck", question: "Should I buy the food truck?", time: { unit: "month", steps: 12 },
  outcome: { label: "Money made so far", before: "$", better: "more", start: "-30000", formula: "outcome + lunches * price * 22 - costs" },
  goal: { value: 0, name: "Break even", words: "have paid for the truck" },
  doubts: [
    { id: "lunches", label: "Lunches a day", min: 10, max: 150, low: 40, high: 90, whole: true, why: "A guess." },
    { id: "price", label: "Paid per lunch", before: "$", min: 5, max: 20, low: 9, high: 13 },
    { id: "costs", label: "Costs a month", before: "$", min: 3000, max: 20000, low: 8000, high: 12000 },
  ],
  surprises: [{ label: "A rainy spring", effects: [{ on: "lunches", times: 0.6, from: 3, to: 5 }] }],
};

test.beforeEach(async ({ page }) => {
  page.on("pageerror", (e) => { throw e; });
  await start(page, LAB);
});
/** Opens the page on a lab that holds this. */
async function start(page: Page, lab: object, path = "/page.html"): Promise<void> {
  await page.goto("/_preview/lobby.js");
  await page.evaluate((s) => sessionStorage.setItem("state", JSON.stringify(s)), lab);
  await page.goto(path);
}
const saved = (page: Page) => page.evaluate(() => JSON.parse(sessionStorage.getItem("state") ?? "{}") as Record<string, { example?: boolean }>);

test("a new lab holds nothing, says what it does and asks for a decision", async ({ page }) => {
  await start(page, {});
  await expect(page.getByLabel("What are you deciding?")).toBeFocused();
  await expect(page.locator(".telling")).toContainText("draws hundreds of ways it could go");
  await expect(page.locator(".tab")).toHaveCount(0);
  await expect(page.locator(".lab")).toBeHidden();
  expect(await call(page, "list_decisions", {})).toEqual({ decisions: [] });
  expect(Object.keys(await saved(page))).toEqual([]);
  for (const [w, h] of [[150, 150], [314, 150], [314, 314]]) {
    await page.setViewportSize({ width: w, height: h });
    await page.goto("/widget.html");
    await expect(page.locator(".widget")).toContainText("What are you deciding?");
  }
});

test("the examples of version 1.0.0 go, but for the ones the person changed", async ({ page }) => {
  const old = (id: string, changed: number, more = {}) => ({ ...(LAB as never as Record<string, object>)[`d:${id}`], id: `example-${id}`, example: true, created: 0, changed, ...more });
  const mine = { ...(LAB as never as Record<string, object>)["d:hire"], id: "mine", created: 5 };
  await start(page, { seeded: true, last: "example-cafe", "d:example-cafe": old("cafe", 0), "d:example-clinic": old("clinic", 0), "d:example-thesis": old("thesis", 7, { talk: [{ who: "you", text: "I write on Mondays", at: 7 }] }), "d:mine": mine });
  await expect(page.locator(".question")).toHaveText("Should I hire my first employee?");
  await expect(page.locator(".tab")).toHaveText([/^First employee/, /^Thesis by June/]);
  expect(Object.keys(await saved(page)).sort()).toEqual(["d:example-thesis", "d:mine", "last"]);
  await page.locator(".tab").nth(1).click();
  await expect(page.locator(".said")).toContainText("I write on Mondays");
  expect((await call(page, "list_decisions", {})).decisions).toHaveLength(2);
});

test("opens on the decision last opened, and a doubt dragged up raises the odds", async ({ page }) => {
  await expect(page.locator(".question")).toHaveText("Should I open a second café?");
  await expect(page.locator(".tab")).toHaveCount(4);
  await page.waitForTimeout(1200);
  const before = await odds(page), high = page.getByLabel("Customers a day, at most"), box = (await high.boundingBox())!;
  const at = (v: number) => ({ x: box.x + 12 + ((v - 40) / 220) * (box.width - 24), y: box.y + box.height / 2 });
  await drag(page, at(170), at(240));
  await expect(page.locator(".doubt .value").first()).toHaveText(/^90 to 2(39|40|41)$/);
  const after = await odds(page);
  expect(after).toBeGreaterThan(before);
  await expect(page.locator(".delta")).toHaveText(`▲ ${after - before}`);

  // The bar between them moves both, and keeps its width.
  await drag(page, at(165), at(125));
  await expect(page.locator(".doubt .value").first()).toHaveText(/^(49|50|51) to (199|200|201)$/);
  expect(await odds(page)).toBeLessThan(after);

  await page.locator(".reset").click();
  await expect(page.locator(".doubt .value").first()).toHaveText("90 to 170");
  expect(await odds(page)).toBe(before);
  await expect(page.locator(".reset")).toBeHidden();
});

test("the goal line drags, takes keys, and finds its own place again", async ({ page }) => {
  await page.waitForTimeout(1200);
  const before = await odds(page), from = await middle(page, ".goal");
  await drag(page, from, { x: from.x, y: from.y - 80 });
  await expect(page.locator(".goal i")).toHaveText(/^Goal: \$/);
  await expect(page.locator(".says")).toHaveText(/^in 100 futures end at or above \$.* after two years$/);
  expect(await odds(page)).toBeLessThan(before);
  await page.locator(".goal").press("ArrowUp");
  for (let i = 0; i < 20 && (await page.locator(".goal i").textContent()) !== "Break even"; i++) await page.locator(".goal").press("ArrowDown");
  await expect(page.locator(".goal i")).toHaveText("Break even");
  expect(await odds(page)).toBe(before);
});

test("a surprise is thrown in, dragged later, and taken away", async ({ page }) => {
  await page.waitForTimeout(1200);
  const before = await odds(page);
  await page.getByRole("button", { name: "A rival opens next door", exact: true }).click();
  await expect(page.locator(".flag")).toHaveCount(1);
  const hit = await odds(page);
  expect(hit).toBeLessThan(before);
  await page.waitForTimeout(200);
  const at = await middle(page, ".flag .pull");
  await drag(page, at, { x: at.x + 380, y: at.y });
  const later = await odds(page);
  expect(later).toBeGreaterThan(hit);
  expect(Number(await page.locator(".flag .pull").getAttribute("aria-valuenow"))).toBeGreaterThan(15);
  // The label stays above the goal line, and both flags' labels clear of each other.
  await page.getByRole("button", { name: "Costs go up 15%", exact: true }).click();
  await page.waitForTimeout(600);
  const [a, b] = await page.locator(".flag > span").evaluateAll((s) => s.map((x) => x.getBoundingClientRect().toJSON()));
  expect(a.right < b.left || b.right < a.left || a.bottom <= b.top || b.bottom <= a.top).toBe(true);
  await page.locator(".flag .off").first().click(); await page.locator(".flag .off").first().click();
  await expect(page.locator(".flag")).toHaveCount(0);
  expect(await odds(page)).toBe(before);
});

test("ways to go each show their odds, and one line tells its story", async ({ page }) => {
  await page.waitForTimeout(1200);
  const kiosk = page.getByRole("radio", { name: /^Takeaway window/ }), says = Number(await kiosk.locator("b").textContent());
  await kiosk.click();
  expect(await odds(page)).toBe(says);
  // What it takes for granted can be typed over.
  await page.getByRole("button", { name: /^Money to open: \$18k/ }).click();
  await page.getByLabel("Money to open").fill("$90,000"); await page.keyboard.press("Enter");
  await expect(page.locator(".settings")).toContainText("Money to open $90k");
  expect(await odds(page)).toBeLessThan(says);
  await expect(page.getByRole("radio", { name: /^Full café, 53/ })).toBeVisible();
  const box = (await page.locator(".chart").boundingBox())!;
  await page.mouse.move(box.x + box.width * 0.6, box.y + box.height * 0.5);
  await expect(page.locator(".story")).toHaveText(/^In this future: customers a day \d+, they spend \$[\d.]+, costs a month \$[\d.]+k, months until it fills up \d+\. .*ends at/);
  await page.mouse.click(box.x + box.width * 0.6, box.y + box.height * 0.5);
  await page.mouse.move(5, 5);
  await expect(page.locator(".story")).toHaveText(/^In this future/);
  await page.keyboard.press("Escape");
  await expect(page.locator(".story")).toHaveText(/^Each line is one way/);
});

test("known numbers can be typed, past the slider's ends too, and everything is kept", async ({ page }) => {
  await page.locator(".doubt .value").nth(2).click();
  await page.getByLabel("Costs a month, at least").first().fill("$2,500");
  await page.getByLabel("Costs a month, at most").first().fill("2500");
  await page.keyboard.press("Enter");
  await expect(page.locator(".doubt .value").nth(2)).toHaveText("$2,500");
  await expect(page.locator(".doubt .swing").nth(2)).toHaveText("You're sure of this one.");
  const now = await odds(page);
  await page.waitForTimeout(400);
  await page.reload();
  await expect(page.locator(".doubt .value").nth(2)).toHaveText("$2,500");
  await page.waitForTimeout(1200);
  expect(await odds(page)).toBe(now);
  await page.getByText("How this is worked out").click();
  await expect(page.locator(".sums-body dd").first()).toContainText("Customers a day × Of those customers, it can serve");
});

test("the agent turns words into a decision, and an answer that cannot be used goes back to it", async ({ page }) => {
  await page.locator(".new").click();
  await page.getByLabel("What are you deciding?").fill("Should I buy the food truck for $30,000?");
  await answer(page, { ...MODEL, outcome: { ...MODEL.outcome, formula: "outcome + profit" } }, "Here it is:\n```json\n" + JSON.stringify(MODEL) + "\n```");
  await page.keyboard.press("Meta+Enter");
  await expect(page.locator(".question")).toHaveText("Should I buy the food truck?");
  await expect(page.locator(".tab").first()).toContainText("Food truck");
  const t = await tasks(page);
  expect(t).toHaveLength(2);
  expect(t[0].data).toContain("food truck for $30,000");
  expect(t[0].prompt).not.toContain("food truck");
  expect(t[1].after).toBe("t0");
  expect(t[1].data).toContain('"profit" is not one of the model\'s names');
  expect(await page.evaluate(() => (window as unknown as W).ended)).toEqual(["t1"]);
});

test("an answer sent back for its sums keeps what it first said to the person", async ({ page }) => {
  const model = (await call(page, "get_decision", { id: "cafe" })).model;
  const sales = (ramp: string) => ({ ...model, parts: model.parts.map((p: { id: string }) => (p.id === "sales" ? { ...p, formula: `customers * size / 100 * ${ramp} * (t <= 3 ? 0.5 : 1) * 26 * spend` } : p)) });
  await answer(page, { say: "I made the first three months slower.", model: sales("ramp(fill)") }, { say: "I corrected the sum.", model: sales("ramp(fill, 3)") });
  const tell = page.getByLabel("Tell your agent something about this decision");
  await tell.fill("we open with half the tables for three months"); await tell.press("Enter");
  await expect(page.locator(".said .agent")).toHaveText("I made the first three months slower.");
  expect((await tasks(page))[1].data).toContain("write ramp(n, from)");
});

test("an answer in another language than the person's goes back", async ({ page }) => {
  await page.locator(".new").click();
  await page.getByLabel("What are you deciding?").fill("Should I buy the food truck or should I not?");
  await answer(page, { ...MODEL, question: "¿Debería comprar el camión de comida para la calle?", goal: { ...MODEL.goal, words: "han pagado el camión con lo que ganan" } }, MODEL);
  await page.locator(".go").click();
  await expect(page.locator(".question")).toHaveText("Should I buy the food truck?");
  const t = await tasks(page);
  expect(t[0].prompt).toMatch(/Write every text in the JSON in English\. Keep its keys and ids in English\.$/);
  expect(t[1].data).toContain("wrong language");
});

test("at the size Lobby gives the page, nothing is cut off", async ({ page }) => {
  await page.setViewportSize({ width: 1220, height: 696 });
  for (let i = 0; i < 4; i++) {
    await page.locator(".tab").nth(i).click();
    await page.waitForTimeout(300);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(1220);
    expect((await page.locator(".plot").boundingBox())!.height).toBeGreaterThanOrEqual(280);
    expect((await page.locator(".tell-go").boundingBox())!.y).toBeLessThan(660);
  }
});

test("while the agent works its doubts turn up, and Stop keeps the words", async ({ page }) => {
  await page.goto("/page.html?slow");
  await page.locator(".new").click();
  await page.getByLabel("What are you deciding?").fill("The truck?");
  await answer(page, MODEL);
  await page.locator(".go").click();
  await expect(page.locator(".found li").first()).toHaveText("Lunches a day");
  await page.locator(".stop").click();
  await expect(page.getByLabel("What are you deciding?")).toHaveValue("The truck?");
  await expect(page.locator(".trouble")).toBeHidden();
});

test("a failure is said as Lobby says it, and a switched-off agent can be allowed", async ({ page }) => {
  await page.locator(".new").click();
  await page.getByLabel("What are you deciding?").fill("The truck?");
  await page.locator(".go").click();
  await expect(page.locator(".trouble")).toContainText("usage limit is reached");
  await page.goto("/page.html?off");
  await page.locator(".new").click();
  await page.getByLabel("What are you deciding?").fill("The truck?");
  await answer(page, MODEL);
  await page.locator(".go").click();
  await page.locator(".allow").click();
  await expect(page.locator(".question")).toHaveText("Should I buy the food truck?");
});

test("telling the agent adds a surprise, changes the model, answers, and can be undone", async ({ page }) => {
  await page.waitForTimeout(1200);
  const before = await odds(page), tell = page.getByLabel("Tell your agent something about this decision");
  await answer(page, { say: "I added the fire.", surprise: { label: "A kitchen fire", effects: [{ on: "outcome", plus: -40000, from: 10 }] } });
  await tell.fill("what if there is a fire?"); await tell.press("Enter");
  await expect(page.locator(".said .agent")).toHaveText("I added the fire.");
  await expect(page.locator(".flag")).toContainText("A kitchen fire");
  expect(await odds(page)).toBeLessThan(before);
  await page.getByRole("button", { name: "Undo your agent's last change" }).click();
  await expect(page.locator(".flag")).toHaveCount(0);
  expect(await odds(page)).toBe(before);

  await page.getByRole("button", { name: "A rival opens next door", exact: true }).click();
  const model = (await call(page, "get_decision", { id: "cafe" })).model;
  await answer(page, { say: "Your rent is fixed now.", model: { ...model, doubts: model.doubts.map((x: { id: string }) => (x.id === "costs" ? { ...x, low: 15000, high: 15000 } : x)) } });
  await tell.fill("costs are exactly 15000"); await tell.press("Enter");
  await expect(page.locator(".doubt .value").nth(2)).toHaveText("$15k");
  await expect(page.locator(".flag")).toContainText("A rival opens next door");
  await answer(page, { say: "Customers a day matters most." });
  await tell.fill("what should I find out first?"); await tell.press("Enter");
  await expect(page.locator(".said .agent")).toHaveText("Customers a day matters most.");
  await expect(page.getByRole("button", { name: "Undo your agent's last change" })).toBeVisible();

  // A way to go the agent adds is the one shown, and an answer in between leaves the change undoable.
  const now = (await call(page, "get_decision", { id: "cafe" })).model;
  const third = { label: "Market stall", set: now.choices[1].set.map((s: { id: string; value: number }) => ({ ...s, value: s.id === "upfront" ? 4000 : 20 })) };
  await answer(page, { say: "Added a stall.", model: { ...now, choices: [...now.choices, third] } });
  await tell.fill("or just a market stall"); await tell.press("Enter");
  await expect(page.getByRole("radio", { name: /^Market stall/ })).toHaveAttribute("aria-checked", "true");
  await page.getByRole("button", { name: "Undo your agent's last change" }).click();
  await expect(page.locator(".choice")).toHaveCount(2);
});

test("agents make, read and change decisions with the tools", async ({ page }) => {
  await start(page, {});
  const made = await call(page, "create_decision", MODEL);
  expect(made).toMatchObject({ ok: true, matters_most: "Lunches a day" });
  await expect(page.locator(".tab.fresh")).toContainText("Food truck");
  expect((await call(page, "list_decisions", {})).decisions).toMatchObject([{ id: made.id, odds_in_100: made.odds_in_100 }]);
  await page.locator(".tab.fresh").click();
  const wet = await call(page, "add_surprise", { id: made.id, label: "The truck breaks down", effects: [{ on: "lunches", times: 0, from: 4, to: 5 }] });
  expect(wet.odds_before).toBe(made.odds_in_100);
  expect(wet.odds_in_100).toBeLessThan(wet.odds_before);
  await expect(page.locator(".flag")).toContainText("The truck breaks down");
  await call(page, "set_doubt", { id: made.id, doubt: "price", low: 12, high: 12 });
  await expect(page.locator(".doubt .value").nth(1)).toHaveText("$12");
  expect(await call(page, "set_doubt", { id: made.id, doubt: "luck", low: 1, high: 2 })).toMatchObject({ ok: false, problem: expect.stringContaining("There are: lunches, price, costs") });
  expect(await call(page, "create_decision", { ...MODEL, doubts: [] })).toMatchObject({ ok: false });
  expect(await call(page, "get_decision", { id: "nope" })).toMatchObject({ ok: false });
});

test("a decision is deleted on the second press, and nothing brings it back", async ({ page }) => {
  await page.locator(".delete").click();
  await expect(page.locator(".tab")).toHaveCount(4);
  await page.locator(".delete").click();
  await expect(page.locator(".tab")).toHaveCount(3);
  await page.reload();
  await expect(page.locator(".tab")).toHaveCount(3);
});

test("it fits a narrow window, and everything works from the keyboard", async ({ page }) => {
  await page.setViewportSize({ width: 480, height: 800 });
  await page.waitForTimeout(300);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(480);
  const low = page.getByLabel("Customers a day, at least");
  await low.focus(); await low.press("ArrowRight"); await low.press("PageUp");
  await expect(page.locator(".doubt .value").first()).toHaveText("101 to 170");
});

test("the widget shows the decision last opened, at every size, and opens the page", async ({ page }) => {
  await page.locator(".tab").nth(1).click();
  await page.waitForTimeout(100);
  for (const [w, h] of [[150, 150], [314, 150], [314, 314]]) {
    await page.setViewportSize({ width: w, height: h });
    await page.goto("/widget.html");
    await expect(page.locator(".title")).toHaveText("Will I finish my thesis if I keep my job?");
    await expect(page.locator(".odds b")).toHaveText("54");
    expect(await page.evaluate(() => document.documentElement.scrollHeight)).toBeLessThanOrEqual(h);
  }
  await page.locator(".widget").click();
  expect(await page.evaluate(() => (window as unknown as W).opened)).toBe(true);
});

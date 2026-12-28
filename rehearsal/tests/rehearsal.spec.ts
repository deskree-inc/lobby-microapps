import { expect, test, type Page } from "@playwright/test";
import { discount, news, raise, state } from "../dev/talks.mjs";

const quiet = (page: Page) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(String(e)));
  page.on("console", (m) => m.type() === "error" && errors.push(m.text()));
  return errors;
};
/** Opens the page on what Lobby has kept so far: three rehearsals, unless told otherwise. */
const openWith = async (page: Page, path = "/", kept: object = state(raise(), discount(), news())) => {
  await page.goto("/_preview/lobby.js");
  await page.evaluate((s) => sessionStorage.setItem("state", JSON.stringify(s)), kept);
  await page.goto(path);
};
const keys = (page: Page) => page.evaluate("window.lobby.state.keys()") as Promise<string[]>;
const setScene = async (page: Page) => {
  await page.getByRole("button", { name: "New conversation" }).click();
  await page.getByLabel("What it is about").fill("I have to tell Sam that the project is late.");
  await page.getByRole("button", { name: "Set the scene", exact: true }).click();
  await expect(page.locator("#goal")).toHaveText("Your goal: agree on a new date today");
};
const moments = (page: Page) => page.locator("#tree g[role=button]");
const tasks = (page: Page) => page.evaluate("window.tasks.map((t) => ({ prompt: t.req.prompt, data: t.req.data, keep: !!t.req.keep, of: t.of }))") as Promise<{ prompt: string; data: string; keep: boolean; of?: string }[]>;

test("a new Rehearsal holds nothing, says what it does and leads to a first conversation", async ({ page }) => {
  const errors = quiet(page);
  await page.goto("/");
  await expect(page.locator("#empty h1")).toHaveText("Practise a hard conversation before you have it");
  await expect(page.locator("#scenes button")).toHaveCount(0);
  for (const id of ["talk", "treeBox", "mind", "casting", "review"]) await expect(page.locator(`#${id}`)).toBeHidden();
  await page.locator("#face").click();
  expect(await keys(page)).toEqual([]);
  expect(await page.evaluate("window.tools.list_rehearsals({})")).toEqual({ rehearsals: [] });
  await page.getByRole("button", { name: "Set up a conversation" }).click();
  await page.getByLabel("What it is about").fill("I have to tell Sam that the project is late.");
  await page.getByRole("button", { name: "Set the scene", exact: true }).click();
  await expect(page.locator("#say")).toHaveText("Tell me we're still on for Friday.");
  await expect(page.locator("#empty")).toBeHidden();
  await expect(page.locator("#treeBox")).toBeVisible();
  // Deleted, it is as empty as it was.
  await page.getByRole("button", { name: "Change the scene" }).click();
  await page.getByRole("button", { name: "Delete this rehearsal" }).click();
  await page.getByRole("button", { name: /Press again/ }).click();
  await expect(page.locator("#empty")).toBeVisible();
  await expect.poll(() => keys(page)).toEqual([]);
  // One an agent sets up goes on stage by itself.
  await page.evaluate(`window.tools.create_rehearsal({ title: "Tell Ana no", name: "Ana", role: "your cousin", goal: "Say no", situation: "Ana wants a loan.", opener: "You said you'd think about it?" })`);
  await expect(page.locator("#say")).toHaveText("You said you'd think about it?");
  expect(errors).toEqual([]);
});

test("a first conversation that fails or is stopped keeps the person's words", async ({ page }) => {
  await page.goto("/?fail");
  const words = page.getByLabel("What it is about"), start = page.getByRole("button", { name: "Set the scene", exact: true });
  await page.getByRole("button", { name: "Set up a conversation" }).click();
  await words.fill("I have to tell Sam that the project is late.");
  await start.click();
  await expect(page.locator("#setupProblem")).toContainText("usage limit is reached");
  await expect(words).toHaveValue("I have to tell Sam that the project is late.");
  await page.goto("/?off&wait=5000");
  await page.getByRole("button", { name: "Set up a conversation" }).click();
  await words.fill("I have to tell Sam that the project is late.");
  await page.evaluate("window.refuse = true");
  await start.click();
  await expect(page.locator("#setupProblem")).toContainText("has to be allowed first");
  await page.evaluate("window.refuse = false");
  await start.click();
  await page.getByRole("button", { name: "Stop" }).click();
  await expect(page.locator("#empty")).toBeVisible();
});

test("the examples of version 1.0.0 go, but for the ones the person made theirs", async ({ page }) => {
  // As that version kept them: the lines with an answer written in advance are marked.
  const old = (s: ReturnType<typeof raise>) => ({ ...s, id: `sample-${s.id}`, moments: s.moments.map((m) => ({ ...m, options: m.options.map((o, i) => ({ ...o, script: [0, i] })) })) });
  const clicked = old(raise([[1, 1], [0, 0, 0]])), own = old(discount());
  own.moments.push({ ...own.moments[3]!, id: 4, parent: 3, label: "", line: "We could start in March", reply: "March could work.", options: [] });
  own.at = 4;
  await openWith(page, "/", { last: clicked.id, [`scene.${clicked.id}`]: clicked, [`scene.${own.id}`]: own });
  await expect(page.locator("#scenes button")).toHaveText(["A client wants a discount"]);
  await expect(page.locator("#say")).toHaveText("March could work.");
  expect((await keys(page)).sort()).toEqual(["last", `scene.${own.id}`]);
  // Its suggested lines go to the agent now, as in any other.
  await moments(page).first().click();
  await page.locator("#opts").getByRole("button", { name: /Our price is our price/ }).click();
  await expect(page.locator("#coach")).toHaveText("The news came first, so Sam could start solving it.");
  expect(await tasks(page)).toHaveLength(1);
});

test("going back to a moment and saying something else starts a new try", async ({ page }) => {
  await openWith(page);
  const room = () => page.evaluate("getComputedStyle(document.body).backgroundColor");
  await expect(moments(page)).toHaveCount(4);
  await moments(page).first().click();
  await expect(page.locator("#say")).toContainText("ten minutes before the budget call");
  await expect(page.locator("#opts button").first()).toContainText("already tried");
  await page.waitForTimeout(1200);
  const before = await room();
  await page.locator("#opts").getByRole("button", { name: /I have another offer/ }).click();
  await expect(page.locator("#say")).toHaveText("Okay. Two weeks I can explain. Thank you for telling me now.");
  await expect(moments(page)).toHaveCount(5);
  await expect.poll(room).not.toBe(before);
  // The same line from the same moment goes to the try that is there.
  await moments(page).first().press("Enter");
  await page.locator("#opts").getByRole("button", { name: /I have another offer/ }).click();
  await expect(moments(page)).toHaveCount(5);
  expect(await tasks(page)).toHaveLength(1);
});

test("the agent plays a character of the person's own, and keeps the thread", async ({ page }) => {
  const errors = quiet(page);
  await page.goto("/");
  await setScene(page);
  await expect(page.locator("#say")).toHaveText("Tell me we're still on for Friday.");
  await page.getByLabel("Say it your way").fill("Not my fault <b>really</b>");
  await page.getByLabel("Say it your way").press("Enter");
  await expect(page.locator("#you")).toHaveText("Not my fault <b>really</b>");
  await expect(page.locator("#say")).toHaveText('So it\'s nobody\'s fault. “Great.” What do I tell the customer?');
  await expect(page.locator("#moodText")).toHaveText("Sam is closing up");
  await page.getByRole("button", { name: /The date has moved/ }).click();
  await expect(page.locator("#coach")).toHaveText("The news came first, so Sam could start solving it.");
  let t = await tasks(page);
  expect(t[2]!.of).toBe("t1");
  // The person's words are data, never the prompt.
  expect(t[1]!.prompt).not.toContain("Not my fault");
  expect(JSON.parse(t[1]!.data).personSays).toBe("Not my fault <b>really</b>");
  // From an earlier moment the kept session knows too much, so a new one gets only that path.
  await moments(page).first().click();
  await page.getByRole("button", { name: /What did you promise/ }).click();
  await expect(moments(page)).toHaveCount(4);
  t = await tasks(page);
  expect(t[3]!.of).toBeUndefined();
  expect(JSON.parse(t[3]!.data).conversation).toHaveLength(1);
  expect(errors).toEqual([]);
  await page.reload();
  await expect(moments(page)).toHaveCount(4);
});

test("a line can be taken back while the character answers", async ({ page }) => {
  await openWith(page, "/?wait=5000");
  await page.getByLabel("Say it your way").fill("Hmm, wait");
  await page.getByRole("button", { name: "Say", exact: true }).click();
  await page.getByRole("button", { name: "Take it back" }).click();
  await expect(page.getByLabel("Say it your way")).toHaveValue("Hmm, wait");
  await expect(moments(page)).toHaveCount(4);
  await expect(page.locator("#problem")).toBeHidden();
});

test("an answer to a line that was left is dropped", async ({ page }) => {
  await openWith(page, "/?wait=400");
  await page.getByLabel("Say it your way").fill("Hello there");
  await page.getByRole("button", { name: "Say", exact: true }).click();
  await page.getByRole("button", { name: "A client wants a discount" }).click();
  await page.waitForTimeout(1200);
  await expect(page.locator("#say")).toContainText("Every supplier is having this chat");
  await expect(moments(page)).toHaveCount(4);
});

test("a kept session that closed starts again with the whole conversation", async ({ page }) => {
  await page.goto("/?closed");
  await setScene(page);
  await page.getByRole("button", { name: /What did you promise/ }).click();
  await expect(moments(page)).toHaveCount(2);
  await page.getByRole("button", { name: /The date has moved/ }).click();
  await expect(moments(page)).toHaveCount(3);
  expect(JSON.parse((await tasks(page))[2]!.data).conversation).toHaveLength(2);
});

test("says what went wrong and offers the way on", async ({ page }) => {
  await openWith(page, "/?off");
  await page.getByLabel("Say it your way").fill("My own words");
  await page.getByRole("button", { name: "Say", exact: true }).click();
  await expect(page.getByRole("alert").first()).toContainText("that switch is off");
  await page.getByRole("button", { name: "Let my agent play" }).click();
  await expect(page.locator("#coach")).toContainText("The news came first");
  await openWith(page, "/?fail");
  await page.getByLabel("Say it your way").fill("Again");
  await page.getByRole("button", { name: "Say", exact: true }).click();
  await expect(page.locator("#problemText")).toContainText("usage limit is reached");
  await openWith(page, "/?garbled");
  await page.getByLabel("Say it your way").fill("And again");
  await page.getByRole("button", { name: "Say", exact: true }).click();
  await expect(page.locator("#problemText")).toContainText("could not be read");
  await expect(page.getByLabel("Say it your way")).toHaveValue("And again");
});

test("the review names the moment that mattered and goes back to it", async ({ page }) => {
  await page.goto("/");
  await setScene(page);
  await expect(page.getByRole("button", { name: "How did I do?" })).toBeDisabled();
  await page.getByRole("button", { name: /The team didn't deliver/ }).click();
  await expect(moments(page)).toHaveCount(2);
  await page.getByRole("button", { name: "How did I do?" }).click();
  await expect(page.locator("#review h1")).toHaveText("You were clear, and Sam came round");
  await expect(page.locator("#review")).toContainText("Sam already told the customer it was done.");
  await page.getByRole("button", { name: "Go back and say it" }).click();
  await expect(page.locator("#say")).toHaveText("Tell me we're still on for Friday.");
  await expect(page.getByLabel("Say it your way")).toHaveValue("It will be the 24th. I should have told you on Monday.");
  const got = await page.evaluate("window.tools.list_rehearsals({}).then((l) => window.tools.get_rehearsal({ id: l.rehearsals[0].id }))") as any;
  expect(got).toMatchObject({ ok: true, title: "Tell Sam it's late", tries: 1, review: { headline: "You were clear, and Sam came round" } });
});

test("reads the character's mind", async ({ page }) => {
  await openWith(page, "/");
  await expect(page.locator("#thought")).toBeHidden();
  await page.getByRole("button", { name: "Read Dana's mind" }).click();
  await expect(page.locator("#thought")).toHaveText("Good. That's something I can repeat upstairs.");
});

test("deletes a rehearsal on a second press, and keeps the others", async ({ page }) => {
  await openWith(page);
  await setScene(page);
  await page.getByRole("button", { name: "Change the scene" }).click();
  await page.getByRole("button", { name: "Delete this rehearsal" }).click();
  await page.getByRole("button", { name: /Press again/ }).click();
  await expect(page.locator("#scenes button")).toHaveCount(3);
  await page.reload();
  await expect(page.locator("#scenes button")).toHaveCount(3);
});

test("an agent sets up a rehearsal, and the widget shows its character", async ({ page }) => {
  await page.goto("/");
  const made = await page.evaluate(`window.tools.create_rehearsal({ title: "Tell Ana no", name: "Ana", role: "your cousin", goal: "Say no and stay friends", situation: "Ana wants a loan.", opener: "You said you'd think about it?", mood: 30 })`) as any;
  expect(made.ok).toBe(true);
  await page.getByRole("button", { name: "Tell Ana no" }).click();
  await expect(page.locator("#say")).toHaveText("You said you'd think about it?");
  await page.setViewportSize({ width: 314, height: 150 });
  await page.goto("/widget.html");
  await expect(page.locator("#title")).toHaveText("Tell Ana no");
  await expect(page.locator("#status")).toHaveText("Ana is listening. 0 tries so far.");
  await page.locator("#open").click();
  expect(await page.evaluate("window.opened")).toBe(true);
});

test("every line fits in Lobby's window, with answers as long as an agent gives", async ({ page }) => {
  await page.setViewportSize({ width: 1220, height: 696 });
  await openWith(page, "/?long");
  await page.getByLabel("Say it your way").fill("What did you tell the press exactly? I'd like to draft the correction for you today.");
  await page.getByRole("button", { name: "Say", exact: true }).click();
  await expect(page.locator("#coach")).toContainText("real fear");
  const box = await page.evaluate("(() => { const t = document.querySelector('#talk'); return [t.scrollHeight, t.clientHeight]; })()") as [number, number];
  expect(box[0]).toBeLessThanOrEqual(box[1] + 1);
  // A line with a gap goes to the box with the gap chosen, to be filled in before it is said.
  await page.getByRole("button", { name: /^Commit to a date/ }).click();
  expect(await page.evaluate("(() => { const l = document.querySelector('#line'); return l.value.slice(l.selectionStart, l.selectionEnd); })()")).toBe("[the new date]");
  await page.keyboard.type("the 24th");
  await expect(page.getByLabel("Say it your way")).toHaveValue("It's the 24th, and you'll have that in writing from me this afternoon.");
});

test("an answer in another language is asked for once more, and never shown", async ({ page }) => {
  await openWith(page, "/?spanish&ms=40");
  await page.getByLabel("Say it your way").fill("The date has moved and I want to tell you why.");
  await page.getByRole("button", { name: "Say", exact: true }).click();
  await page.waitForTimeout(500);
  await expect(page.locator("#say")).not.toContainText("fecha");
  await expect(page.locator("#coach")).toContainText("The news came first");
  const t = await tasks(page);
  expect(t).toHaveLength(2);
  expect(t[0]!.prompt).toMatch(/Write every other value in English\.$/);
  expect(t[1]!.of).toBe("t0");
});

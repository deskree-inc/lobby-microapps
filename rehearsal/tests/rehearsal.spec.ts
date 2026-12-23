import { expect, test, type Page } from "@playwright/test";

const quiet = (page: Page) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(String(e)));
  page.on("console", (m) => m.type() === "error" && errors.push(m.text()));
  return errors;
};
const setScene = async (page: Page) => {
  await page.getByRole("button", { name: "New conversation" }).click();
  await page.getByLabel("What it is about").fill("I have to tell Sam that the project is late.");
  await page.getByRole("button", { name: "Set the scene", exact: true }).click();
  await expect(page.locator("#goal")).toHaveText("Your goal: agree on a new date today");
};
const moments = (page: Page) => page.locator("#tree g[role=button]");
const tasks = (page: Page) => page.evaluate("window.tasks.map((t) => ({ prompt: t.req.prompt, data: t.req.data, keep: !!t.req.keep, of: t.of }))") as Promise<{ prompt: string; data: string; keep: boolean; of?: string }[]>;

test("opens on an example already in play, and its lines need no agent", async ({ page }) => {
  const errors = quiet(page);
  await page.goto("/?off");
  await expect(page.locator("#say")).toContainText("You did. I noticed that");
  await expect(moments(page)).toHaveCount(4);
  const room = () => page.evaluate("getComputedStyle(document.body).backgroundColor");
  const before = await room();
  await page.locator("#opts").getByRole("button", { name: /Whatever you think is fair/ }).click();
  await expect(page.locator("#say")).toContainText("standard rise is three percent");
  await expect(moments(page)).toHaveCount(5);
  await expect.poll(room).not.toBe(before);
  await page.locator("#opts").getByRole("button", { name: /15 January/ }).click();
  expect(await tasks(page)).toHaveLength(0);
  expect(errors).toEqual([]);
});

test("going back to a moment and saying something else starts a new try", async ({ page }) => {
  await page.goto("/");
  await moments(page).first().click();
  await expect(page.locator("#say")).toContainText("ten minutes before the budget call");
  await expect(page.locator("#opts button").first()).toContainText("already tried");
  await page.locator("#opts").getByRole("button", { name: /I have another offer/ }).click();
  await expect(page.locator("#say")).toContainText("think about which one you want");
  await expect(moments(page)).toHaveCount(5);
  // The same line from the same moment goes to the try that is there.
  await moments(page).first().press("Enter");
  await page.locator("#opts").getByRole("button", { name: /I have another offer/ }).click();
  await expect(moments(page)).toHaveCount(5);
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
  await page.goto("/?wait=5000");
  await page.getByLabel("Say it your way").fill("Hmm, wait");
  await page.getByRole("button", { name: "Say", exact: true }).click();
  await page.getByRole("button", { name: "Take it back" }).click();
  await expect(page.getByLabel("Say it your way")).toHaveValue("Hmm, wait");
  await expect(moments(page)).toHaveCount(4);
  await expect(page.locator("#problem")).toBeHidden();
});

test("an answer to a line that was left is dropped", async ({ page }) => {
  await page.goto("/?wait=400");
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
  await page.goto("/?off");
  await page.getByLabel("Say it your way").fill("My own words");
  await page.getByRole("button", { name: "Say", exact: true }).click();
  await expect(page.getByRole("alert").first()).toContainText("that switch is off");
  await page.getByRole("button", { name: "Let my agent play" }).click();
  await expect(page.locator("#coach")).toContainText("The news came first");
  await page.goto("/?fail");
  await page.getByLabel("Say it your way").fill("Again");
  await page.getByRole("button", { name: "Say", exact: true }).click();
  await expect(page.locator("#problemText")).toContainText("usage limit is reached");
  await page.goto("/?garbled");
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
  await page.goto("/");
  await expect(page.locator("#thought")).toBeHidden();
  await page.getByRole("button", { name: "Read Dana's mind" }).click();
  await expect(page.locator("#thought")).toHaveText("Good. That's something I can repeat upstairs.");
});

test("deletes a rehearsal on a second press, and keeps the examples", async ({ page }) => {
  await page.goto("/");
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
  await page.goto("/?long");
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
  await page.goto("/?spanish&ms=40");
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

import { expect, test, type Page } from "@playwright/test";

// The page and the widget in the preview (dev/preview.mjs), with a stand-in agent that answers for a made-up project.
type W = { tasks: { req: { prompt: string; data: string; project?: string; mode?: string } }[]; asked: string[]; lobby: { state: { get(k: string): Promise<unknown>; keys(): Promise<string[]> } } };
let errors: string[] = [], n = 0;
test.beforeEach(({ page }) => {
  errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (m) => { if (m.type() === "error") errors.push(m.text()); });
});
test.afterEach(() => expect(errors).toEqual([]));
const fresh = (q = "") => `/?store=${test.info().testId}-${n++}${q}`;
const read = async (page: Page, url: string) => { await page.goto(url); await page.getByRole("button", { name: "Read this project" }).click(); await expect(page.locator("#want")).toBeVisible(); };
const kept = (page: Page) => page.evaluate(async () => { const s = (window as unknown as W).lobby.state; return JSON.stringify(await Promise.all((await s.keys()).map((k) => s.get(k)))); });
const logins = (page: Page) => page.locator("#list > .account .login");

test("opens empty, reads the accounts once, and finds one as you type", async ({ page }) => {
  const url = fresh();
  await page.goto(url);
  await expect(page.locator("#start h1")).toContainText("Say what you want to test");
  expect(await kept(page)).toBe("[]");
  await read(page, url);
  await expect(logins(page)).toHaveCount(5);
  await page.locator("#want").fill("trial expired");
  await expect(logins(page)).toHaveText(["tomas@lantern.test"]);
  await expect(page.locator(".facts .hit")).toHaveText(["trial expired"]);
  await expect(page.locator("#list")).toContainText("SEED_PASSWORD in db/seed/people.ts, line 9");
  await page.getByRole("button", { name: "Copy login" }).first().click();
  await expect(page.getByRole("button", { name: "Copied" })).toBeVisible();
  const tasks = await page.evaluate(() => (window as unknown as W).tasks.map((t) => t.req));
  expect(tasks).toHaveLength(1);
  expect(tasks[0]!.project).toBe("/Users/you/code/lantern-books");
  expect(tasks[0]!.mode).toBeUndefined();
  // No password got in, though the agent said one.
  expect(await kept(page)).not.toContain("hunter2");
  await page.goto(url);
  await expect(logins(page)).toHaveCount(5);
});
test("the agent picks from the list alone, and says how to add the one that's missing", async ({ page }) => {
  await read(page, fresh());
  await page.locator("#want").fill("expired trial with two shops");
  await expect(page.locator("#verdict")).toContainText("No account has all of that.");
  await page.getByRole("button", { name: "Ask your agent to pick" }).click();
  await expect(page.locator(".account.best .login")).toHaveText("tomas@lantern.test");
  await expect(page.locator("#verdict")).toContainText("The closest one has 1 shop, not 2.");
  const task = await page.evaluate(() => (window as unknown as W).tasks[1]!.req);
  expect(task.project).toBeUndefined();
  expect(task.prompt).not.toContain("two shops");
  expect(task.data).toContain("two shops");
  expect(task.data).not.toContain("SEED_PASSWORD");
  await page.getByRole("button", { name: "Show how to add one" }).click();
  await expect(page.locator(".made pre").first()).toContainText("trialEndsAt: daysAgo(7)");
  await expect(page.locator(".made")).toContainText("In db/seed/people.ts, after line 44");
  // Another question starts again.
  await page.locator("#want").fill("clerk");
  await expect(page.locator(".made")).toHaveCount(0);
  await expect(logins(page)).toHaveText(["wen@lantern.test"]);
});
test("an account can be added by hand, but not its password", async ({ page }) => {
  const url = fresh();
  await read(page, url);
  await page.getByRole("button", { name: "Add one by hand" }).click();
  await page.getByLabel("Login", { exact: true }).fill("qa+vip@staging.lantern.dev");
  await page.getByLabel("What makes it different").fill("VIP, 3 shops");
  await page.getByLabel("Where its password is kept").fill("Tr0ub4dor&3");
  await page.locator("dialog").getByRole("button", { name: "Add" }).click();
  await expect(page.locator("dialog .problem")).toContainText("looks like the password itself");
  await page.getByLabel("Where its password is kept").fill("The team vault, under Staging");
  await page.getByLabel("Sign-in address").fill("staging.lantern.dev");
  await page.locator("dialog").getByRole("button", { name: "Add" }).click();
  await expect(page.locator("dialog .problem")).toContainText("has to start with http");
  await page.getByLabel("Sign-in address").fill("https://staging.lantern.dev/login");
  await page.locator("dialog").getByRole("button", { name: "Add" }).click();
  await expect(logins(page).first()).toHaveText("qa+vip@staging.lantern.dev");
  expect(await kept(page)).not.toContain("Tr0ub4dor");
  // It stays when the project is read again, and so does a note.
  await page.locator("[data-key='wen@lantern.test | local']").getByRole("button", { name: "Add a note" }).click();
  await page.getByLabel("Your note").fill("Used in the Friday demo");
  await page.locator("dialog").getByRole("button", { name: "Save" }).click();
  await page.getByRole("button", { name: "Read again" }).click();
  await expect(page.locator("#notice")).toContainText("Nothing changed since last time.");
  await expect(logins(page)).toHaveCount(6);
  await page.locator("#want").fill("friday");
  await expect(logins(page)).toHaveText(["wen@lantern.test"]);
});
test("hidden accounts stay hidden, and come back when asked", async ({ page }) => {
  await read(page, fresh());
  await page.locator("[data-key='empty@lantern.test | tests']").getByRole("button", { name: "Hide" }).click();
  await expect(logins(page)).toHaveCount(4);
  await page.getByRole("button", { name: "Read again" }).click();
  await expect(logins(page)).toHaveCount(4);
  await page.getByRole("button", { name: "Show 1 hidden" }).click();
  await expect(logins(page)).toHaveCount(5);
});
test("switched off, it asks for what it needs", async ({ page }) => {
  await page.goto(fresh("&off"));
  await page.getByRole("button", { name: "Show my projects" }).click();
  expect(await page.evaluate(() => (window as unknown as W).asked)).toEqual(["agent-read", "agent-projects"]);
  await expect(page.getByRole("button", { name: "Read this project" })).toBeVisible();
});
test("a task that fails says why, and one that is stopped keeps what it found", async ({ page }) => {
  await page.goto(fresh("&fail"));
  await page.getByRole("button", { name: "Read this project" }).click();
  await expect(page.locator("#notice")).toContainText("usage limit is reached");
  await page.goto(fresh("&pace=110"));
  await page.getByRole("button", { name: "Read this project" }).click();
  await expect(page.locator("#count")).toContainText(/[12] accounts?/);
  await page.getByRole("button", { name: "Stop" }).click();
  await expect(page.locator("#foot")).toContainText(/^[1-4] accounts?/);
});
test("the widget gives the login that fits", async ({ page }) => {
  const url = fresh(), widget = url.replace("/?", "/widget.html?");
  await page.goto(widget);
  await expect(page.locator("#login")).toHaveText("Which test account?");
  await read(page, url);
  await page.setViewportSize({ width: 150, height: 150 });
  await page.goto(widget);
  await page.locator("#want").fill("declined");
  await expect(page.locator("#login")).toHaveText("noor@lantern.test");
  await page.locator("#answer").click();
  await expect(page.locator("#why")).toHaveText("Copied");
});

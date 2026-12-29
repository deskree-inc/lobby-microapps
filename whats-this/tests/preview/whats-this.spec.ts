import fs from "node:fs";
import { expect, test, type Page } from "@playwright/test";

// The page and the widget in the preview (dev/preview.mjs), with a stand-in agent that answers for a made-up project.
const log = fs.readFileSync(new URL("../../dev/log.txt", import.meta.url), "utf8"), ORDER = log.match(/ord_\w+/)![0];
type W = { tasks: { req: { prompt: string; data: string; project: string; mode?: string } }[]; asked: string[]; links: string[]; lobby: { state: { get(k: string): Promise<unknown>; keys(): Promise<string[]> } } };
let errors: string[] = [], n = 0;
test.beforeEach(({ page }) => {
  errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (m) => { if (m.type() === "error") errors.push(m.text()); });
});
test.afterEach(() => expect(errors).toEqual([]));
const fresh = (q = "") => `/?store=${test.info().workerIndex}-${test.info().testId}-${n++}${q}`;
const read = async (page: Page, url: string) => { await page.goto(url); await page.getByRole("button", { name: "Read this project" }).click(); await expect(page.locator("#paste")).toBeVisible(); };
const kept = (page: Page) => page.evaluate(async () => { const s = (window as unknown as W).lobby.state; return JSON.stringify(await Promise.all((await s.keys()).map((k) => s.get(k)))); });

test("opens empty, reads a project once, and names an id at once, with nothing pasted kept", async ({ page }) => {
  const url = fresh();
  await page.goto(url);
  await expect(page.locator("h1").first()).toHaveText("Paste an id. See what it is.");
  expect(await kept(page)).toBe("[]");
  await read(page, url);
  const task = await page.evaluate(() => (window as unknown as W).tasks.map((t) => t.req));
  expect(task).toHaveLength(1);
  expect(task[0]!.project).toBe("/Users/you/code/lantern-books");
  expect(task[0]!.prompt).not.toContain("lantern-books");
  expect(task[0]!.mode).toBeUndefined();
  await page.locator("#paste").fill(ORDER);
  await expect(page.locator(".card h2")).toHaveText("Orderid");
  await expect(page.locator(".card")).toContainText("src/orders/ids.ts:7");
  await expect(page.locator(".card")).toContainText("going by the id itself");
  await expect(page.locator(".card code").last()).toHaveText(`SELECT * FROM orders WHERE id = '${ORDER}';`);
  await page.getByRole("button", { name: "Open on admin.lanternbooks.shop" }).click();
  expect(await page.evaluate(() => (window as unknown as W).links)).toEqual([`https://admin.lanternbooks.shop/orders/${ORDER}`]);
  expect(await kept(page)).not.toContain(ORDER);
  // Opened again, the guide is still there and no task is started.
  await page.goto(url);
  await page.locator("#paste").fill("PAY_042");
  await expect(page.locator(".card h2")).toHaveText("PAY_042code");
  expect(await page.evaluate(() => (window as unknown as W).tasks.length)).toBe(0);
});
test("marks every value in a log, and learns one it didn't know by asking", async ({ page }) => {
  await read(page, fresh());
  await page.locator("#paste").fill(log);
  await expect(page.locator(".card h2")).toHaveText(["Requestid", "Orderid", "Customerid", "Stripe paymentid", "One of 3 kinds that look the same", "PAY_042code"]);
  await expect(page.locator("mark.sure")).toHaveCount(6);
  await expect(page.locator("mark.maybe")).toHaveCount(1);
  const other = page.locator(".card.unknown");
  await expect(other).toContainText("PJ-Q7XA-0231");
  await other.getByRole("button", { name: "Ask your agent" }).click();
  await expect(page.locator(".card h2").filter({ hasText: "Print job" })).toBeVisible();
  await expect(page.locator(".card.unknown")).toHaveCount(0);
  // Only its own line went to the agent, and as data.
  const asked = await page.evaluate(() => (window as unknown as W).tasks[1]!.req);
  expect(asked.data).toContain("Value: PJ-Q7XA-0231");
  expect(asked.data).not.toContain("PAY_042");
  expect(asked.prompt).not.toContain("PJ-Q7XA");
  await page.locator("#paste").fill("PJ-AAAA-9999");
  await expect(page.locator(".card h2")).toHaveText("Print jobid");
});
test("says so when the project doesn't make a value", async ({ page }) => {
  const url = fresh();
  await read(page, url);
  await page.goto(`${url}&none`);
  await page.locator("#paste").fill("parcel 1Z999AA10123456784");
  await page.getByRole("button", { name: "Ask your agent" }).click();
  await expect(page.locator(".card h2")).toHaveText("Not made by this project");
  await expect(page.locator(".card")).toContainText("parcel service");
});
test("a kind can be taken out of the guide, and put back", async ({ page }) => {
  await read(page, fresh());
  await page.locator("#paste").fill("PAY_042");
  await page.getByRole("button", { name: "Not right? Remove it" }).click();
  await expect(page.locator(".card.unknown")).toBeVisible();
  await page.getByRole("button", { name: "Undo" }).click();
  await expect(page.locator(".card h2")).toHaveText("PAY_042code");
});
test("warns about a value that lets someone in, and never offers to send it to the agent", async ({ page }) => {
  await read(page, fresh());
  await page.locator("#paste").fill(`Authorization: Bearer lb_live_${"aB3".repeat(10)}xY`);
  await expect(page.locator(".card .secret")).toBeVisible();
  await expect(page.locator(".card").getByRole("button", { name: "Ask your agent" })).toHaveCount(0);
});
test("the guide can be searched, and forgotten", async ({ page }) => {
  await read(page, fresh());
  await page.locator("#guide > summary").click();
  await expect(page.locator(".kinds li")).toHaveCount(12);
  await page.getByPlaceholder("Find in the guide").fill("stripe");
  await expect(page.locator(".kinds li b")).toHaveText(["Stripe payment", "PAY_017"]);
  await page.getByRole("button", { name: "Forget" }).click();
  await expect(page.locator("#start h1")).toBeVisible();
  await page.getByRole("button", { name: "Undo" }).click();
  await expect(page.locator("#paste")).toBeVisible();
});
test("switched off, it asks for what it needs; refused, it says so and stays", async ({ page }) => {
  await page.goto(fresh("&off"));
  await page.getByRole("button", { name: "Show my projects" }).click();
  expect(await page.evaluate(() => (window as unknown as W).asked)).toEqual(["agent-read", "agent-projects"]);
  await expect(page.getByRole("button", { name: "Read this project" })).toBeVisible();
  await page.goto(fresh("&off&refuse"));
  await page.getByRole("button", { name: "Show my projects" }).click();
  await expect(page.locator("#notice")).toContainText("No projects yet");
});
test("a task that fails says why, in Lobby's words, and one that is stopped keeps what it found", async ({ page }) => {
  await page.goto(fresh("&fail"));
  await page.getByRole("button", { name: "Read this project" }).click();
  await expect(page.locator("#notice")).toContainText("usage limit is reached");
  await page.goto(fresh("&pace=40"));
  await page.getByRole("button", { name: "Read this project" }).click();
  await expect(page.locator("#count")).toContainText("3 kinds");
  await page.getByRole("button", { name: "Stop" }).click();
  await expect(page.locator("#guide > summary")).toContainText(/The guide: [3-5] kinds/);
});
test("the widget names a value, and hands it to the page without keeping it", async ({ page }) => {
  const url = fresh();
  await page.setViewportSize({ width: 150, height: 150 });
  await page.goto(url.replace("/?", "/widget.html?"));
  await expect(page.locator("#name")).toHaveText("What does this id mean?");
  await page.setViewportSize({ width: 1200, height: 800 });
  await read(page, url);
  await page.goto(url.replace("/?", "/widget.html?"));
  await page.locator("#paste").fill(`order ${ORDER}`);
  await expect(page.locator("#name")).toHaveText("Order");
  await page.locator("#answer").click();
  await expect.poll(() => kept(page)).toContain(`order ${ORDER}`);
  await page.goto(url);
  await expect(page.locator(".card h2")).toHaveText("Orderid");
  await expect.poll(() => kept(page)).not.toContain(`order ${ORDER}`);
});

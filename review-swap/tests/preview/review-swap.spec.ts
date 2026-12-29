import { expect, test, type Page } from "@playwright/test";

// The page and the widget in the preview (dev/preview.mjs), with the real host.js and two made-up people.
type W = { sent: { t: string; prs?: { number: number }[]; repos?: string[]; on?: boolean }[]; links: string[]; notes: { title: string; body: string }[]; as(p: number, d: unknown): void; goes(p: number): void };
let errors: string[] = [], n = 0;
test.beforeEach(({ page }) => {
  errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (m) => { if (m.type() === "error") errors.push(m.text()); });
});
test.afterEach(() => expect(errors).toEqual([]));
const at = (q = "") => `/?store=${test.info().workerIndex}-${test.info().testId}-${n++}${q}`;
const w = <T>(page: Page, f: (w: W) => T) => page.evaluate(f as never) as Promise<T>;
const mine = (page: Page) => page.getByRole("checkbox", { name: /Keep the basket/ });

test("opens on two choices, with nothing made up in it", async ({ page }) => {
  await page.goto(at("&relay=none"));
  await expect(page.getByRole("heading", { level: 1 }).first()).toHaveText("I review yours. You review mine. Now.");
  await page.getByRole("button", { name: "Open a room" }).click();
  await expect(page.locator("#notice")).toContainText("Set a relay in settings first.");
  await page.getByRole("button", { name: "Join a room" }).click();
  await expect(page.locator("#room")).toBeHidden();
  expect(await w(page, () => (window as unknown as W).sent)).toEqual([]);
});
test("nothing is shown to the room until it is switched on, then a swap goes all the way", async ({ page }) => {
  await page.goto(at("&as=host"));
  await expect(mine(page)).toBeVisible();
  await expect(page.locator("#mine li")).toHaveCount(2);
  await expect(page.locator("#others li")).toHaveCount(2);
  expect((await w(page, () => (window as unknown as W).sent)).filter((m) => m.t === "offer")).toEqual([]);
  await mine(page).check();
  await expect(page.locator("#deal h2")).toHaveText("Swap reviews with Ana?");
  await expect(page.locator("#deal")).toContainText("95 lines");
  await expect(page.locator("#deal")).toContainText("80 lines");
  expect(await w(page, () => (window as unknown as W).notes[0])).toEqual({ title: "Swap reviews with Ana?", body: "Theirs: Show delivery days in the basket, 95 lines. Yours: Keep the basket when someone signs in, 80 lines." });
  await page.getByRole("button", { name: "Swap", exact: true }).click();
  await expect(page.locator("#deal h2")).toHaveText("Review Ana's now");
  await page.getByRole("button", { name: "Open their change" }).click();
  expect(await w(page, () => (window as unknown as W).links)).toEqual(["https://github.com/lantern/shop/pull/418/files"]);
  await page.getByRole("button", { name: "I've reviewed it" }).click();
  await expect(page.locator("#deal h2")).toHaveText("You and Ana are done. Both reviewed.", { timeout: 15_000 });
  await expect(page.locator("#others")).toContainText("1 swap finished here.");
});
test("Not this one, and asking for a swap yourself", async ({ page }) => {
  await page.goto(at("&as=host&still=1"));
  await mine(page).check();
  await page.getByRole("button", { name: "Not this one" }).click();
  await expect(page.locator("#deal h2")).toHaveText("No swap with Ana: You said no.");
  await page.locator("#others li", { hasText: "Ben" }).getByRole("button", { name: "Ask to swap" }).click();
  await expect(page.locator("#deal h2")).toHaveText("Waiting for Ben");
  await page.getByRole("button", { name: "Take it back" }).click();
  await expect(page.locator("#deal h2")).toContainText("No swap with Ben");
});
test("what others wrote is only text", async ({ page }) => {
  await page.goto(at("&as=host&still=1"));
  await expect(page.locator("#others li")).toHaveCount(2);
  await w(page, () => (window as unknown as W).as(1, { t: "offer", prs: [{ repo: "lantern/shop", number: 7, title: "<img src=x onerror=alert(1)><b>hi</b>", lines: 5 }] }));
  await expect(page.locator("#others")).toContainText("<img src=x onerror=alert(1)><b>hi</b>");
  await expect(page.locator("#others img")).toHaveCount(0);
});
test("while my agent works: asks to see that first, and only then says ready", async ({ page }) => {
  await page.goto(at("&as=host&still=1&agent=ask"));
  await mine(page).check();
  await page.getByRole("button", { name: "Not now", exact: true }).click();
  await expect(page.locator("#deal")).toContainText("No swap");
  await page.getByRole("button", { name: "While my agent works" }).click();
  await expect(page.getByRole("button", { name: "While my agent works" })).toHaveAttribute("aria-pressed", "true");
  await page.goto(at("&as=host&still=1&agent=ask&say=no"));
  await page.getByRole("button", { name: "While my agent works" }).click();
  await expect(page.locator("#notice")).toContainText("can't tell when your agent is working");
  await expect(page.getByRole("button", { name: "Ready now" })).toHaveAttribute("aria-pressed", "true");
});
test("the choices are kept", async ({ page }) => {
  const url = at("&as=host&still=1&agent=running");
  await page.goto(url);
  await mine(page).check();
  await page.getByRole("button", { name: "While my agent works" }).click();
  await expect(page.locator("#deal h2")).toHaveText("Swap reviews with Ana?");
  await page.goto(url);
  await expect(mine(page)).toBeChecked();
  await expect(page.locator("#deal h2")).toHaveText("Swap reviews with Ana?");
});
test("says what to do when PR radar can't help", async ({ page }) => {
  for (const [radar, says] of [["missing", "Add PR radar from Community apps"], ["off", "switched off for it"], ["empty", "hasn't read any yet"], ["old", "didn't say how big they are"]]) {
    await page.goto(at(`&as=host&still=1&radar=${radar}`));
    await expect(page.locator("#mine")).toContainText(says!);
  }
});
test("leaving, and being alone", async ({ page }) => {
  await page.goto(at("&as=alone"));
  await expect(page.locator("#deal h2")).toHaveText("Waiting for your team");
  await page.getByRole("button", { name: "Copy invitation" }).click();
  await expect(page.getByRole("button", { name: "Copied" })).toBeVisible();
  await page.getByRole("button", { name: "End the room" }).click();
  await expect(page.locator("#start")).toBeVisible();
});
test("fits a narrow window, and the widget says what waits", async ({ page }) => {
  await page.setViewportSize({ width: 480, height: 800 });
  await page.goto(at("&as=host&still=1"));
  await mine(page).check();
  await expect(page.locator("#deal h2")).toHaveText("Swap reviews with Ana?");
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(480);
  await page.setViewportSize({ width: 150, height: 150 });
  await page.goto("/widget.html");
  await expect(page.locator("#big")).toHaveText("Swap reviews");
  expect(await page.evaluate(() => document.documentElement.scrollHeight)).toBeLessThanOrEqual(150);
});

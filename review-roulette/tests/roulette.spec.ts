import { expect, test, type Page } from "@playwright/test";

// The page against the preview's stand-in: real git on a throwaway "shop" repository, and an agent that says NEEDS
// WORK for a hunk with a TODO in it, SHIP otherwise.
async function hasTodo(page: Page) {
  await expect(page.locator(".card")).toBeVisible();
  await expect(page.locator(".call.ship")).toBeEnabled();
  return page.locator(".hunk").evaluate((e) => /TODO/.test(e.textContent ?? ""));
}

test("shuffling reads the agent's commits and the change not committed yet, without lockfiles", async ({ page }) => {
  await page.goto("/page.html");
  await page.locator(".shuffle").click();
  await expect(page.locator(".deck-info")).toHaveText(/6 hunks left/);
  const ran = await page.evaluate(() => (window as any).ran.map((r: any) => r.argv.slice(3, 5).join(" ")));
  expect(ran).toEqual(["log --since=3.days.ago", "diff HEAD"]);
  const deck = await page.evaluate(() => JSON.parse(sessionStorage.getItem("state")!).deck.hunks.map((h: any) => h.path));
  expect(deck).not.toContain("package-lock.json");
  expect(deck.filter((p: string) => p === "src/cart.ts")).toHaveLength(3);
});

test("a round: the deal starts the agent, the call reveals its verdict, and the score and history update", async ({ page }) => {
  await page.goto("/page.html");
  await page.locator(".deal").click();
  await expect(page.locator(".card")).toBeVisible();
  await expect(page.locator(".c-clock")).toHaveText(/^(30|29|28)$/);
  const run = await page.evaluate(() => (window as any).runs[0]);
  expect(run.project).toMatch(/shop$/);
  expect(JSON.parse(run.data).hunk).toBeTruthy();
  expect(run.prompt).not.toContain(JSON.parse(run.data).hunk);
  // (the verdict stays hidden until the call)
  await page.waitForTimeout(500);
  await expect(page.locator(".reveal")).toBeHidden();
  const todo = await hasTodo(page);
  await page.keyboard.press(todo ? "n" : "s");
  await expect(page.locator(".outcome")).toHaveText(/You agree\. \+\d+/);
  await expect(page.locator(".v-agent .v-call")).toHaveText(todo ? "Needs work" : "Ship it");
  await expect(page.locator(".s-score .score-n")).not.toHaveText("0");
  await expect(page.locator(".s-streak .score-n")).toHaveText("1");
  await expect(page.locator(".played .pl")).toHaveCount(1);
  await expect(page.locator(".deck-info")).toHaveText(/5 hunks left/);
});

test("a disagreement becomes a Handoff note and a dispute event", async ({ page }) => {
  await page.goto("/page.html");
  await page.locator(".deal").click();
  const todo = await hasTodo(page);
  await page.locator(todo ? ".call.ship" : ".call.work").click();
  await expect(page.locator(".outcome")).toHaveText(/disagree/);
  await expect(page.locator(".noted")).toHaveText(/Left a note in Handoff notes for shop/);
  const logged = await page.evaluate(() => (window as any).logged.filter((l: any) => l.microapp === "handoff-notes"));
  expect(logged).toHaveLength(1);
  expect(logged[0].input.kind).toBe("next");
  expect(logged[0].input.project).toMatch(/shop$/);
  expect(logged[0].input.text).toMatch(/^Review roulette: /);
  expect(await page.evaluate(() => (window as any).published[0].event)).toBe("dispute");
  await expect(page.locator(".played .pl.split")).toHaveCount(1);
  // Code city flies to the file.
  await page.locator(".to-city").click();
  const city = await page.evaluate(() => (window as any).logged.find((l: any) => l.microapp === "code-city"));
  expect(city.tool).toBe("go_to_file");
  expect(city.input.path).toMatch(/^src\//);
  // list_calls has it.
  const listed = await page.evaluate(() => (window as any).tools.list_calls({ disputes_only: true }));
  expect(listed.calls).toHaveLength(1);
  expect(listed.calls[0].disagreed).toBe(true);
});

test("without Handoff notes, a disagreement says how to keep it", async ({ page }) => {
  await page.goto("/page.html?nohandoff");
  await page.locator(".deal").click();
  const todo = await hasTodo(page);
  await page.keyboard.press(todo ? "s" : "n");
  await expect(page.locator(".noted")).toHaveText(/Add Handoff notes/);
});

test("the clock runs out after 30 seconds and the round scores nothing", async ({ page }) => {
  await page.clock.install();
  await page.goto("/page.html");
  await page.locator(".deal").click();
  await expect(page.locator(".card")).toBeVisible();
  await page.clock.runFor(31_000);
  await expect(page.locator(".v-you .v-call")).toHaveText("Time ran out");
  await expect(page.locator(".outcome")).toHaveText(/Time ran out/);
  await expect(page.locator(".s-streak .score-n")).toHaveText("0");
});

test("an agent that fails still settles the round, scoring the call's speed", async ({ page }) => {
  await page.goto("/page.html?agent=fail");
  await page.locator(".deal").click();
  await expect(page.locator(".card")).toBeVisible();
  await expect(page.locator(".call.ship")).toBeEnabled();
  await page.keyboard.press("s");
  await expect(page.locator(".v-agent .v-call")).toHaveText("No verdict");
  await expect(page.locator(".why")).toHaveText(/couldn't start/);
  await expect(page.locator(".outcome")).toHaveText(/^\+\d+ for a call in/);
});

test("Space deals the next hunk, and every hunk is dealt once", async ({ page }) => {
  await page.goto("/page.html?think=0");
  await page.locator(".deal").click();
  const seen = new Set<string>();
  for (let i = 0; i < 6; i++) {
    await expect(page.locator(".card")).toBeVisible();
  await expect(page.locator(".call.ship")).toBeEnabled();
    seen.add(`${await page.locator(".c-file").textContent()} ${await page.locator(".c-meta").textContent()}`);
    await page.keyboard.press("s");
    await expect(page.locator(".next")).toBeEnabled();
    await page.keyboard.press("Space");
  }
  expect(seen.size).toBe(6);
  await expect(page.locator(".notice")).toHaveText(/called every hunk/);
});

test("without sessions, the page asks for them and then deals", async ({ page }) => {
  await page.goto("/page.html?nosessions");
  await expect(page.locator(".notice")).toHaveText(/needs to see your agent sessions/);
  await page.locator(".notice .c-btn.primary").click();
  expect(await page.evaluate(() => (window as any).asked)).toEqual(["sessions"]);
  await page.locator(".deal").click();
  await expect(page.locator(".card")).toBeVisible();
});

test("the widget shows today's score and the last call, and opens the page", async ({ page }) => {
  await page.goto("/page.html?think=0");
  await page.locator(".deal").click();
  const todo = await hasTodo(page);
  await page.keyboard.press(todo ? "s" : "n");
  await expect(page.locator(".noted")).toHaveText(/Left a note/);
  await page.setViewportSize({ width: 340, height: 160 });
  await page.goto("/widget.html");
  await expect(page.locator(".count")).toHaveText("50");
  await expect(page.locator(".sub")).toHaveText("1 disagreement today");
  await expect(page.locator(".last-text")).toContainText("You:");
  await page.locator(".widget").click();
  expect(await page.evaluate(() => (window as any).opened)).toBe(true);
});

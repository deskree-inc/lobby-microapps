// End-to-end tests of the page, the widget and the tool in the preview (dev/preview.mjs), with a stand-in for Lobby.
import { expect, test } from "@playwright/test";

type Win = { ran: { argv: string[]; opts: { purpose?: string } }[]; opened?: boolean; tools: Record<string, (input: unknown) => Promise<any>> };

test("the first visit explains, and Read my usage runs the perl scan with a purpose, then shows the report", async ({ page }) => {
  await page.goto("/page.html");
  await expect(page.locator(".intro")).toBeVisible();
  await expect(page.locator(".report")).toBeHidden();
  await page.getByRole("button", { name: "Read my usage" }).click();
  await expect(page.locator(".report")).toBeVisible();
  const ran = await page.evaluate(() => (window as unknown as Win).ran);
  expect(ran).toHaveLength(1);
  expect(ran[0].argv[0]).toBe("/usr/bin/perl");
  expect(ran[0].opts.purpose).toMatch(/Claude Code's logs/);
  await expect(page.locator(".status")).toHaveText(/Read just now/);
  await expect(page.locator(".t-today")).toHaveText(/^\$/);
});

test("a declined command leaves the page as it was, without an error", async ({ page }) => {
  await page.goto("/page.html?decline");
  await page.getByRole("button", { name: "Read my usage" }).click();
  await expect(page.locator(".intro")).toBeVisible();
  await expect(page.locator(".problem")).toBeHidden();
});

test("the report: totals, a bar per day, projects with worktrees folded in, models, and a range", async ({ page }) => {
  await page.goto("/page.html?seed");
  await expect(page.locator(".bar")).toHaveCount(30);
  await expect(page.locator(".bar.today")).toHaveCount(1);
  const names = await page.locator(".projects tbody .name").allTextContents();
  expect(names.sort()).toEqual(["docs-site", "relay", "storefront"]);
  await expect(page.locator(".models tbody tr")).toHaveCount(3);
  await page.getByRole("button", { name: "60 days" }).click();
  await expect(page.getByRole("button", { name: "60 days" })).toHaveClass(/on/);
  await expect(page.locator(".foot")).toContainText("API list prices");
});

test("a daily budget fills the meter and reaches the tool", async ({ page }) => {
  await page.goto("/page.html?seed");
  await page.locator("#budget").fill("1");
  await page.locator("#budget").press("Enter");
  await page.locator(".title").click();
  await expect(page.locator(".budget-text")).toHaveText(/over today|left today/);
  await expect(page.locator(".budget-line")).toHaveCount(1);
  const out = await page.evaluate(() => (window as unknown as Win).tools.get_spend({}));
  expect(out.budget.dailyUsd).toBe(1);
  expect(typeof out.budget.over).toBe("boolean");
});

test("get_spend gives today, the period, and the spend per project, day and model; a project narrows it", async ({ page }) => {
  await page.goto("/page.html?seed");
  await expect(page.locator(".report")).toBeVisible();
  const all = await page.evaluate(() => (window as unknown as Win).tools.get_spend({ days: 14 }));
  expect(all.currency).toBe("USD");
  expect(all.period.days).toBe(14);
  expect(all.byDay).toHaveLength(14);
  expect(all.byProject.map((p: { name: string }) => p.name).sort()).toEqual(["docs-site", "relay", "storefront"]);
  expect(all.byModel.length).toBe(3);
  expect(all.period.costUsd).toBeGreaterThan(0);
  const one = await page.evaluate(() => (window as unknown as Win).tools.get_spend({ project: "/Users/you/Projects/relay/src" }));
  expect(one.byProject.map((p: { name: string }) => p.name)).toEqual(["relay"]);
  const none = await page.evaluate(() => (window as unknown as Win).tools.get_spend({ project: "nothing-here" }));
  expect(none.period.tokens).toBe(0);
  expect(none.knownProjects).toContain("storefront");
});

test("get_spend before any scan says how to get one", async ({ page }) => {
  await page.goto("/widget.html");
  const out = await page.evaluate(() => (window as unknown as Win).tools.get_spend({}));
  expect(out.asOf).toBeNull();
  expect(out.note).toMatch(/Read my usage/);
});

test("the widget shows today's cost, never runs the scan unasked, and opens the page on a click", async ({ page }) => {
  await page.goto("/widget.html?seed&size=medium&budget=50");
  await expect(page.locator(".cost")).toHaveText(/^\$/);
  await expect(page.locator(".wbar")).toHaveCount(7);
  await expect(page.locator(".budget")).toHaveClass(/on/);
  expect(await page.evaluate(() => (window as unknown as Win).ran.length)).toBe(0);
  await page.locator(".widget").click();
  expect(await page.evaluate(() => (window as unknown as Win).opened)).toBe(true);
});

test("with Keep it current on, the widget reads the logs again when the last read is old", async ({ page }) => {
  await page.goto("/page.html?seed");
  await page.locator(".auto-box").check();
  await page.evaluate(() => {
    const s = JSON.parse(sessionStorage.getItem("state")!);
    s.snapshot.at -= 60 * 60_000;
    sessionStorage.setItem("state", JSON.stringify(s));
  });
  await page.goto("/widget.html?size=small");
  await expect.poll(() => page.evaluate(() => (window as unknown as Win).ran.length)).toBe(1);
});

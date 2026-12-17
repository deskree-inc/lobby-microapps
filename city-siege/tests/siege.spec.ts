import { expect, test, type Page } from "@playwright/test";

// The preview's stand-in plays the other microapps (see dev/preview.mjs): ?seed gives each a few real-looking problems.
type W = { tools: Record<string, (i: unknown) => Promise<any>>; called: { app: string; tool: string; input: any }[]; tasks: any[]; asked: string[]; opened: string[]; published: { event: string; data: any }[];
  fake: { set: (app: string, v: unknown) => void; fail: (app: string, reason: string) => void }; emit: (app: string, event: string, data: unknown) => void; siegeSpot: (id: string) => { x: number; y: number } | undefined };
const win = <T>(page: Page, fn: (w: W) => T | Promise<T>): Promise<T> => page.evaluate(`(${fn.toString()})(window)`) as Promise<T>;

test("every app's problems land as monsters, and the oldest is the boss", async ({ page }) => {
  await page.goto("/page.html?seed");
  await expect(page.locator(".monsters-title")).toHaveText("6 monsters");
  await expect(page.locator(".monster").first()).toContainText("Boss, level 5");
  await expect(page.locator(".sources")).toContainText("2 Redcaps");
  await expect(page.locator(".sources")).toContainText("1 Twinhorn");
  // each source was asked through its own tool
  const asked = await win(page, (w) => w.called.map((c) => `${c.app}:${c.tool}`));
  expect(asked).toEqual(expect.arrayContaining(["pr-radar:list_prs", "handoff-notes:list_notes", "ask-me-desk:list_questions", "crew-radio:who_is_touching", "code-city:list_hotspots"]));

  const listed = await win(page, (w) => w.tools.list_monsters({}));
  expect(listed.total).toBe(6);
  expect(listed.monsters.find((m: any) => m.boss)).toMatchObject({ kind: "Wallbug", file: "src/sync/relay.ts", level: 5 });
  expect((await win(page, (w) => w.tools.list_monsters({ project: "storefront" }))).total).toBe(2);
  expect(listed.cityHealth).toBeLessThan(100);
});

test("a monster falls when the real problem is fixed, and the kill scores", async ({ page }) => {
  await page.goto("/page.html?seed");
  await expect(page.locator(".monsters-title")).toHaveText("6 monsters");
  // the blocker note is closed in Handoff notes, which says so with its event
  await win(page, (w) => {
    w.fake.set("handoff-notes", { notes: [{ id: "n2", project: "/Users/you/Projects/storefront", kind: "blocker", text: "Stripe test keys expired.", written: new Date(Date.now() - 3 * 3600000).toISOString() }] });
    w.emit("handoff-notes", "note-changed", { ids: ["n1"], change: "closed" });
  });
  await expect(page.locator(".monsters-title")).toHaveText("5 monsters");
  await expect(page.locator(".banner")).toContainText("The boss falls!");
  await expect(page.locator(".score")).toHaveText("150");
  await expect(page.locator(".today")).toHaveText("1");
  await expect(page.locator(".fallen-title")).toHaveText("Fallen (1)");
  await expect(page.locator(".bestiary")).toContainText("1 Wallbug");
  const slain = await win(page, (w) => w.published.filter((p) => p.event === "monster-slain").map((p) => p.data));
  expect(slain).toEqual([expect.objectContaining({ id: "note:n1", boss: true, points: 150 })]);
});

test("an app that cannot be read leaves its monsters standing", async ({ page }) => {
  await page.goto("/page.html?seed");
  await expect(page.locator(".monsters-title")).toHaveText("6 monsters");
  await win(page, (w) => w.fake.fail("pr-radar", "The calling microapp may not use that tool."));
  await page.locator(".scan").click();
  await expect(page.locator(".sources")).toContainText('Switched off: allow "PR radar"');
  await expect(page.locator(".monsters-title")).toHaveText("6 monsters");
  await expect(page.locator(".score")).toHaveText("0");
});

test("the card points Code city at the file, opens the pull request, and sends a scout", async ({ page }) => {
  await page.goto("/page.html?seed");
  await page.locator(".monster", { hasText: "sync test" }).click();
  await expect(page.locator(".card-kind")).toHaveText("Boss Wallbug, level 5");
  await expect(page.locator(".card-meta")).toContainText("src/sync/relay.ts");
  await expect(page.locator(".open-pr")).toBeHidden();
  await page.locator(".goto").click();
  await expect(page.locator(".card-status")).toContainText("Code city points at src/sync/relay.ts");
  const goto = await win(page, (w) => w.called.find((c) => c.tool === "go_to_file")!.input);
  expect(goto).toMatchObject({ path: "src/sync/relay.ts", project: "/Users/you/Projects/clipdeck" });

  // The scout: the first click asks to read projects, the next sends it to read this one.
  await page.locator(".scout").click();
  await expect(page.locator(".card-status")).toHaveText("Allowed. Press Send a scout to send it.");
  expect(await win(page, (w) => w.asked)).toEqual(["agent-read", "agent-projects"]);
  await page.locator(".scout").click();
  await expect(page.locator(".plan-text")).toHaveText("Start in src/sync/relay.ts: the cold start waits on a socket that never opens.");
  const task = await win(page, (w) => w.tasks[0]);
  expect(task.project).toBe("/Users/you/Projects/clipdeck");
  expect(task.prompt).not.toContain("sync test");
  expect(JSON.parse(task.data)).toMatchObject({ title: expect.stringContaining("sync test"), file: "src/sync/relay.ts" });

  // A Redcap opens its pull request.
  await page.locator(".monster", { hasText: "#41" }).click();
  await expect(page.locator(".plan")).toBeHidden();
  await page.locator(".open-pr").click();
  expect(await win(page, (w) => w.opened)).toContain("https://github.com/you/clipdeck/pull/41");
});

test("clicking a monster on the city picks it", async ({ page }) => {
  await page.goto("/page.html?seed");
  await expect(page.locator(".monsters-title")).toHaveText("6 monsters");
  await page.waitForTimeout(1000); // (the monsters drop in)
  const spot = await win(page, (w) => w.siegeSpot("question:q1"));
  const box = (await page.locator(".city").boundingBox())!;
  await page.mouse.click(box.x + spot!.x, box.y + spot!.y);
  await expect(page.locator(".card-title")).toHaveText("Should pinned items survive a restart, or reset each launch?");
  await expect(page.locator(".card-detail")).toContainText("Meanwhile: Keep them across restarts.");
});

test("the widget counts the monsters, names the boss and opens the page", async ({ page }) => {
  await page.setViewportSize({ width: 316, height: 152 });
  await page.goto("/widget.html?seed");
  await expect(page.locator(".count")).toHaveText("6");
  await expect(page.locator(".sub")).toContainText("Boss: The sync test");
  await page.locator(".widget").click();
  expect(await win(page, (w) => w.opened)).toEqual(["page"]);
  expect((await win(page, (w) => w.tools.list_monsters({}))).total).toBe(6);
});

test("with no apps to read, the city is at peace and says why", async ({ page }) => {
  await page.goto("/page.html");
  await expect(page.locator(".sources")).toContainText("PR radar is not installed.");
  await expect(page.locator(".empty")).toContainText("No monsters.");
  await expect(page.locator(".health-num")).toHaveText("100");
});

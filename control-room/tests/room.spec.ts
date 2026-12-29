import { expect, test, type Page } from "@playwright/test";

// The page and the widget in the preview (dev/preview.mjs), with a stand-in for Lobby that starts with eight made-up
// sessions: two waiting, three working, one idle, one finished and one gone quiet.
const calls = (page: Page) => page.evaluate(() => (window as unknown as { calls: unknown[][] }).calls);
const record = (key: string, status: string, extra: Record<string, unknown> = {}) =>
  ({ key, harness: "claude-code", sessionId: key, cwd: `/Users/you/Projects/${key}`, origin: "outside", status, lastEventAt: Date.now(), ...extra });

test("each live session takes a desk, those that need you first, and the room keeps drawing", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(String(e)));
  await page.goto("/page.html");
  await expect(page.locator(".room-canvas")).toBeVisible();
  await expect(page.locator(".label")).toHaveCount(6);
  await expect(page.locator(".tally")).toHaveText("2 need you · 3 working · 1 idle");
  await expect(page.locator(".group")).toHaveText(["Needs you", "Working", "Idle"]);
  await expect(page.locator(".item").first()).toContainText("Checkout refactor");
  await expect(page.locator(".label", { hasText: "Checkout refactor" })).toContainText("Needs you: Bash");
  const drawn = () => page.evaluate(() => (window as unknown as { room: { framesDrawn: number } }).room.framesDrawn);
  const before = await drawn();
  await expect.poll(drawn).toBeGreaterThan(before + 5);
  await expect(page.locator(".gate")).toBeHidden();
  expect(errors).toEqual([]);
});

test("Finished too adds the finished and quiet sessions, and is remembered", async ({ page }) => {
  await page.goto("/page.html");
  await page.locator(".with-finished").check();
  await expect(page.locator(".label")).toHaveCount(8);
  await expect(page.locator(".group")).toHaveText(["Needs you", "Working", "Idle", "Finished", "Gone quiet"]);
  await page.reload();
  await expect(page.locator(".with-finished")).toBeChecked();
  await expect(page.locator(".label")).toHaveCount(8);
});

test("picking a session shows it and offers to resume it or show its folder", async ({ page }) => {
  await page.goto("/page.html");
  await page.locator(".label", { hasText: "Checkout refactor" }).click();
  await expect(page.locator(".detail")).toBeVisible();
  await expect(page.locator(".detail-name")).toHaveText("Checkout refactor");
  await expect(page.locator(".detail-status")).toHaveText("Needs you: Bash is waiting for your answer.");
  await expect(page.locator(".fact-folder")).toHaveText("/Users/you/Projects/storefront");
  await expect(page.locator(".item.on")).toContainText("Checkout refactor");
  await expect(page.locator(".label.on")).toContainText("Checkout refactor");
  await page.locator(".resume").click();
  await expect(page.locator(".detail-note")).toContainText("Copied.");
  await page.locator(".show-folder").click();
  expect(await calls(page)).toEqual([["copyResumeCommand", "a"], ["showFolder", "/Users/you/Projects/storefront"]]);

  // Lobby has a resume command for Claude Code sessions only.
  await page.locator(".item", { hasText: "relay" }).click();
  await expect(page.locator(".detail-name")).toHaveText("relay");
  await expect(page.locator(".resume")).toBeHidden();
  await expect(page.locator(".detail-note")).toHaveText("");

  await page.keyboard.press("Escape");
  await expect(page.locator(".detail")).toBeHidden();
  await expect(page.locator(".label.on")).toHaveCount(0);
});

test("every agent has a name and a colour, and one this version doesn't know breaks nothing", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(String(e)));
  await page.goto("/page.html");
  const set = (r: unknown[]) => page.evaluate((r) => (window as unknown as { setSessions(r: unknown[]): void }).setSessions(r), r);
  const agents = [["claude-code", "Claude Code"], ["codex", "Codex"], ["cursor", "Grok Build"], ["opencode", "OpenCode"], ["antigravity", "Antigravity"], ["made-up-agent", "made-up-agent"]] as const;
  await set(agents.map(([harness]) => record(`p-${harness}`, "running", { harness })));
  await expect(page.locator(".label")).toHaveCount(agents.length);
  for (const [harness, name] of agents) {
    await page.locator(".item", { hasText: `p-${harness}` }).click();
    await expect(page.locator(".fact-harness")).toHaveText(name);
    await expect(page.locator(".resume")).toBeVisible({ visible: harness === "claude-code" });
  }
  for (const [, name] of agents.slice(0, 5)) await expect(page.locator(".legend")).toContainText(name);
  expect(errors).toEqual([]);
});

test("a Codex or OpenCode session whose turn has ended keeps its desk, idle, for a while", async ({ page }) => {
  await page.goto("/page.html");
  const set = (r: unknown[]) => page.evaluate((r) => (window as unknown as { setSessions(r: unknown[]): void }).setSessions(r), r);
  await set([
    record("kept", "finished", { harness: "codex" }), record("kept-too", "finished", { harness: "opencode" }),
    record("old", "finished", { harness: "codex", lastEventAt: Date.now() - 2 * 3600_000 }), record("done", "finished"),
  ]);
  await expect(page.locator(".label")).toHaveCount(2);
  await expect(page.locator(".tally")).toHaveText("2 idle");
  await page.locator(".with-finished").check();
  await expect(page.locator(".group")).toHaveText(["Idle", "Finished"]);
});

test("folders on Windows name their project", async ({ page }) => {
  await page.goto("/page.html");
  await page.evaluate((r) => (window as unknown as { setSessions(r: unknown[]): void }).setSessions(r), [record("w", "running", { cwd: "C:\\Users\\you\\code\\storefront" })]);
  await expect(page.locator(".item-name")).toHaveText("storefront");
});

test("a click on a robot in the room picks its session", async ({ page }) => {
  await page.goto("/page.html");
  await page.evaluate(() => (window as unknown as { setSessions(r: unknown[]): void }).setSessions([]));
  await page.evaluate((r) => (window as unknown as { setSessions(r: unknown[]): void }).setSessions(r), [record("solo", "running")]);
  await expect(page.locator(".label")).toHaveCount(1);
  // The robot sits under its label: click the canvas below the label, where its head is.
  await page.waitForTimeout(300);
  const box = (await page.locator(".label").boundingBox())!;
  await page.mouse.click(box.x + box.width / 2, box.y + box.height + 90);
  await expect(page.locator(".detail-name")).toHaveText("solo");
  // A click on the empty floor puts it down again.
  await page.mouse.click(30, 700);
  await expect(page.locator(".detail")).toBeHidden();
});

test("robots keep their desks as sessions come, change and go", async ({ page }) => {
  await page.goto("/page.html");
  const set = (r: unknown[]) => page.evaluate((r) => (window as unknown as { setSessions(r: unknown[]): void }).setSessions(r), r);
  await set([record("one", "running"), record("two", "running"), record("three", "idle")]);
  await expect(page.locator(".label")).toHaveCount(3);
  await page.locator(".label", { hasText: "two" }).click();
  await set([record("one", "running"), record("two", "waiting", { waitingTool: "Edit" }), record("three", "idle")]);
  await expect(page.locator(".label", { hasText: "two" })).toContainText("Needs you: Edit");
  await expect(page.locator(".detail-status")).toHaveText("Needs you: Edit is waiting for your answer.");
  await expect(page.locator(".tally")).toHaveText("1 needs you · 1 working · 1 idle");
  // A session leaving frees its desk, and the others stay where they were.
  await page.locator(".overview").click();
  await page.waitForTimeout(1200);
  const where = async () => (await page.locator(".label", { hasText: "three" }).boundingBox())!;
  const before = await where();
  await set([record("one", "running"), record("three", "idle")]);
  await expect(page.locator(".label")).toHaveCount(2);
  await page.waitForTimeout(300);
  const after = await where();
  expect(Math.abs(after.x - before.x)).toBeLessThan(2);
  expect(Math.abs(after.y - before.y)).toBeLessThan(2);
  // The picked session leaving closes its details.
  await page.locator(".item", { hasText: "one" }).click();
  await expect(page.locator(".detail-name")).toHaveText("one");
  await set([record("three", "idle")]);
  await expect(page.locator(".detail")).toBeHidden();
  await expect(page.locator(".detail")).toBeHidden();
});

test("without the permission, the gate asks for it", async ({ page }) => {
  await page.goto("/page.html?denied");
  await expect(page.locator(".gate-title")).toHaveText("Who's at work?");
  await expect(page.locator(".label")).toHaveCount(0);
  await page.locator(".allow").click();
  await expect(page.locator(".gate")).toBeHidden();
  await expect(page.locator(".label")).toHaveCount(6);
  expect(await calls(page)).toEqual([["request", ["sessions"]]]);
});

test("an empty room says so", async ({ page }) => {
  await page.goto("/page.html?empty");
  await expect(page.locator(".gate-title")).toHaveText("The room is empty");
  await expect(page.locator(".empty")).toHaveText("No session is working, waiting or idle.");
});

test("the widget counts who needs you and opens the room", async ({ page }) => {
  await page.setViewportSize({ width: 316, height: 152 });
  await page.goto("/widget.html");
  await expect(page.locator(".seat")).toHaveCount(6);
  await expect(page.locator(".count")).toHaveText("2");
  await expect(page.locator(".sub")).toHaveText("need you");
  await expect(page.locator(".w-name")).toHaveText(["Checkout refactor", "infra"]);
  await expect(page.locator(".w-tool")).toHaveText(["waiting on Bash", "waiting on Edit"]);
  await page.evaluate(() => (window as unknown as { setSessions(r: unknown[]): void }).setSessions([]));
  await expect(page.locator(".sub")).toHaveText("Nobody at a desk");
  await page.locator(".widget").click();
  expect(await calls(page)).toEqual([["openPage"]]);
});

test("the widget without the permission asks to open the room", async ({ page }) => {
  await page.goto("/widget.html?denied");
  await expect(page.locator(".sub")).toHaveText("Open to let it see your sessions");
});

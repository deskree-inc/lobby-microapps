import { expect, test, type Page } from "@playwright/test";

const open = async (page: Page, kind: string) => { await page.goto(`/page.html?case=${kind}`); await page.waitForFunction(() => !document.getElementById("app")!.hidden || !document.getElementById("only")!.hidden); };
type Desk = { calls: unknown[][]; now: { on: boolean; computers: { id: string; at: { x: number; y: number }; swap: boolean }[]; main?: unknown }; set(c: object): void; each(id: string, c: object): void; refuse?: string };
const calls = (page: Page) => page.evaluate(() => (window as unknown as { desk: Desk }).desk.calls);
const at = (page: Page, id: string) => page.evaluate((i) => (window as unknown as { desk: Desk }).desk.now.computers.find((c) => c.id === i)?.at, id);
const screen = (page: Page, id: string) => page.locator(`.screen[data-id="${id}"]`);

test("the first start asks which computer this is, and adds one", async ({ page }) => {
  await open(page, "new");
  await expect(page.locator("#start")).toBeVisible();
  await page.click("#startAdd");
  await expect(screen(page, "a")).toContainText("Studio PC");
  await expect(page.locator("#start")).toBeHidden();
  await expect(page.locator("#say")).toHaveText("Push the pointer off the edge to reach Studio PC.");
});

test("joining shows the computer it follows, and leaving goes back", async ({ page }) => {
  await open(page, "new");
  await page.click("#startJoin");
  await expect(page.locator("#say")).toHaveText("Follows MacBook Pro's mouse and keyboard.");
  await page.evaluate(() => (window as unknown as { desk: Desk }).desk.set({ main: { name: "MacBook Pro", os: "mac", connected: true, moving: true } }));
  await expect(screen(page, "here")).toHaveClass(/mouse/u);
  await page.getByRole("button", { name: "Leave MacBook Pro" }).click();
  await expect(page.locator("#start")).toBeVisible();
});

test("a screen dragged to the other side moves there, and arrow keys do the same", async ({ page }) => {
  await open(page, "two");
  const pc = (await screen(page, "a").boundingBox())!, mac = (await screen(page, "here").boundingBox())!;
  await page.mouse.move(pc.x + 60, pc.y + 60);
  await page.mouse.down();
  await page.mouse.move(mac.x, mac.y + 60, { steps: 6 });
  await expect(page.locator(".slot")).toHaveCount(4);
  await page.mouse.move(mac.x - pc.width + 60, mac.y + 60, { steps: 6 });
  await expect(page.locator(".slot.over")).toHaveCount(1);
  await page.mouse.up();
  await expect.poll(() => at(page, "a")).toEqual({ x: -1, y: 0 });
  await expect(page.locator(".slot")).toHaveCount(0);
  await screen(page, "a").focus();
  await page.keyboard.press("ArrowRight");
  await expect.poll(() => at(page, "a")).toEqual({ x: 1, y: 0 });
});

test("two computers trade places", async ({ page }) => {
  await open(page, "three");
  const a = (await screen(page, "a").boundingBox())!, b = (await screen(page, "b").boundingBox())!;
  await page.mouse.move(a.x + 40, a.y + 40);
  await page.mouse.down();
  await page.mouse.move(b.x + 40, b.y + 40, { steps: 8 });
  await page.mouse.up();
  await expect.poll(() => at(page, "a")).toEqual({ x: 0, y: -1 });
  expect(await at(page, "b")).toEqual({ x: 1, y: 0 });
});

test("the swap, the clipboard, sharing and removing reach Lobby", async ({ page }) => {
  await open(page, "two");
  await page.getByRole("button", { name: "Settings for Studio PC" }).click();
  await expect(page.locator("#swap")).toHaveAttribute("aria-checked", "true");
  await page.click("#swap");
  await expect(page.locator("#swap")).toHaveAttribute("aria-checked", "false");
  await page.click("#cardOk");
  await page.click("#clip");
  await page.click("#share");
  await expect(page.locator("#say")).toHaveText("Sharing is off. Each computer uses its own mouse.");
  await page.click("#share");
  await page.getByRole("button", { name: "Settings for Studio PC" }).click();
  await page.click("#remove");
  await expect(page.locator("#start")).toBeVisible();
  await expect(page.locator("#card")).toBeHidden();
  expect(await calls(page)).toEqual([["change", "a", { swap: false }], ["setClipboard", false], ["turn", false], ["turn", true], ["remove", "a"]]);
});

test("it says what is wrong and what to do", async ({ page }) => {
  await open(page, "access");
  await page.getByRole("button", { name: "Open System Settings" }).click();
  expect(await calls(page)).toEqual([["openAccess"]]);
  await open(page, "two");
  await page.evaluate(() => (window as unknown as { desk: Desk }).desk.set({ trouble: "Another program is using the port." }));
  await expect(page.locator("#notice")).toContainText("Another program is using the port.");
  await page.getByRole("button", { name: "Try again" }).click();
  expect(await calls(page)).toEqual([["turn", false], ["turn", true]]);
  await page.evaluate(() => { const d = (window as unknown as { desk: Desk }).desk; d.set({ trouble: undefined }); d.refuse = "No room."; });
  await page.click("#add");
  await expect(page.locator("#notice")).toContainText("No room.");
  await page.evaluate(() => { (window as unknown as { desk: Desk }).desk.refuse = "The person closed Lobby's dialog."; });
  await page.click("#add");
  await expect(page.locator("#notice")).toBeHidden();
});

test("a Lobby without it, a switch that is off, and a computer that cannot", async ({ page }) => {
  await open(page, "old");
  await expect(page.locator("#onlyTitle")).toHaveText("Update Lobby to use One desk");
  await open(page, "unavailable");
  await expect(page.locator("#onlyText")).toHaveText("This copy of Lobby cannot share a mouse and keyboard.");
  await open(page, "wayland");
  await expect(page.locator("#startAdd")).toBeDisabled();
  await open(page, "off");
  await page.getByRole("button", { name: "Turn it on" }).click();
  await expect(page.locator("#start")).toBeVisible();
});

test("nothing is cut off in a small window", async ({ page }) => {
  await page.setViewportSize({ width: 560, height: 520 });
  for (const kind of ["new", "three", "access"]) {
    await open(page, kind);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth && [...document.querySelectorAll("button, .screen")].every((b) => { const r = b.getBoundingClientRect(); return r.width === 0 || (r.left >= 0 && r.right <= innerWidth && r.bottom <= innerHeight); })), kind).toBe(true);
  }
});

test("the widget shows the desk and opens the page", async ({ page }) => {
  await page.goto("/widget.html?case=three");
  await expect(page.locator("#mini rect")).toHaveCount(4);
  await page.evaluate(() => (window as unknown as { desk: Desk }).desk.each("a", { active: true }));
  await expect(page.locator("#say")).toHaveText("Your mouse and keyboard are on Studio PC.");
  await page.click("#widget");
  expect(await calls(page)).toEqual([["openPage"]]);
});

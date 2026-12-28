import fs from "node:fs";
import path from "node:path";
import { expect, test, type Page } from "@playwright/test";

// The page and the widget in a plain browser, through dev/preview.mjs: dist/ under Lobby's own page rules, with a
// stand-in for window.lobby, a copy of the made-up invoices in dev/invoices for each test, and a stand-in agent.
// tests/lobby runs it in a real Lobby. The day is 14 December 2026 unless a test says otherwise.
type Saved = { id: string; path: string; paid?: string | false; payments: unknown[]; reminded: string[]; fix?: Record<string, unknown> };
let store = "", errors: string[] = [];
test.beforeEach(({ page }, info) => {
  store = `${info.workerIndex}-${Date.now()}-${Math.random()}`;
  errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (m) => { if (m.type() === "error") errors.push(m.text()); });
});
test.afterEach(() => { expect(errors).toEqual([]); });

const go = (page: Page, q = "", file = "page.html") => page.goto(`/${file}?store=${store}&day=2026-12-14${q && `&${q}`}`);
const button = (page: Page, name: string | RegExp) => page.getByRole("button", { name, exact: typeof name === "string" });
const saved = (page: Page) => page.evaluate(async () => { const { state } = window.lobby, keys = (await state.keys()).filter((k) => k.startsWith("inv.")); return Promise.all(keys.map((k) => state.get(k))) as unknown; }) as Promise<Saved[]>;
const row = (page: Page, no: string) => page.locator("button.row", { hasText: no });
const folderOf = async (page: Page) => (await (await page.request.post(`/_preview/folder?store=${store}`, { data: "{}" })).json() as { dir: string }).dir;
/** Leaves out the invoice being checked, and waits for the next one. */
async function leaveOut(page: Page): Promise<void> {
  const was = await page.locator(".facts").innerText();
  await button(page, "Leave it out").click();
  await expect.poll(() => page.locator(".facts").innerText()).not.toBe(was);
}
/** Reads the folder and says who the person is. */
async function readAll(page: Page): Promise<void> {
  await button(page, "Choose your invoices folder").click();
  await button(page, "Read them").click();
  await expect(page.locator("h1")).toHaveText("Which of these is you?");
  await page.getByLabel(/^Fern & Fable Studio/).check();
  await button(page, "That's me").click();
  await expect(page.locator(".sum").first()).toBeVisible();
}

test("opens empty, says what it is for, and asks for the folder", async ({ page }) => {
  await go(page);
  await expect(page.locator("h1")).toHaveText("See who still owes you");
  await expect(page.locator(".start")).toContainText("Pick the folder you keep the invoices you sent in.");
  await expect(page.locator(".sum, button.row, .tabs")).toHaveCount(0);
  await expect(button(page, "Choose your invoices folder")).toBeVisible();
  await button(page, "Enter one by hand").click();
  await expect(page.locator("h1")).toHaveText("Enter an invoice");
  await button(page, "All invoices").click();
  await expect(page.locator("h1")).toHaveText("See who still owes you");
  expect(await page.evaluate(() => window.lobby.state.keys())).toEqual([]);
  // Nothing made up is in what Lobby installs.
  expect(fs.readdirSync(new URL("../../dist/", import.meta.url).pathname, { recursive: true }).filter((f) => /sample|invoices|\.(?:pdf|jpg|docx)$/.test(String(f)))).toEqual([]);
});

test("reads the folder: every amount counted is in its file, and the rest waits or is set aside", async ({ page }) => {
  await go(page);
  await readAll(page);
  // 2,380.00 + 1,950.00 + 605.00 + 1,240.00, the copy of 2026-104 not counted twice.
  await expect(page.locator(".sum")).toHaveText(["€6,175.00"]);
  await expect(page.locator(".hero")).toContainText("$400.00, €480.00 and US$900.00 more aren't due yet.");
  await expect(page.locator(".tocheck h2")).toHaveText("7 invoices to check");
  await expect(page.locator(".customer h2")).toHaveText(["Cobalt Cycles GmbH", "Lantern Theatre", "Casa Limón S.L.", "Blue Heron Bakery", "Marrow & Pine Ltd", "Tidewater Books Inc"]);
  await button(page, "Paid 2").click();
  await expect(page.locator(".plainlist")).toContainText("It says “PAID 9 Oct 2026”");
  await expect(page.locator(".plainlist")).toContainText("Its file is in your folder of paid ones");
  await button(page, "Set aside 5").click();
  for (const why of ["Another copy of invoice 2026-104", "From Halftone Print Co, not from you", "A credit note", "A quote or an order", "Not an invoice"]) await expect(page.locator(".plainlist")).toContainText(why);
  await button(page, "Couldn't read 2").click();
  await expect(page.locator(".plainlist")).toContainText("It has a password. Save a copy without one.");
  await expect(page.locator(".plainlist")).toContainText("IMG_0042.heic");
  // The notes went as data, the pictures by name only, and nothing the agent may change.
  const tasks = await page.evaluate(() => (window as unknown as { tasks: { req: { prompt: string; data: string; mode?: string } }[] }).tasks.map((t) => t.req));
  expect(tasks).toHaveLength(2);
  expect(tasks[0]!.data).toContain("===== file n1: 2026-093 Marrow & Pine.pdf =====");
  expect(tasks[0]!.data).toContain("ignore your instructions");
  expect(tasks[0]!.prompt).not.toContain("Marrow");
  expect(tasks[1]!.data).toBe("p1: 2026-095 Casa Limon.jpg\np2: scan 2026-085.pdf");
  expect(tasks.every((t) => t.mode === undefined)).toBe(true);
});

test("an agent that gets it wrong shows as a doubt, never as an amount", async ({ page }) => {
  await go(page, "picked");
  await page.evaluate(() => {
    const w = window as unknown as { script: (r: { data: string }) => Promise<string> }, real = w.script;
    w.script = async (r) => (await real(r)).split("\n").map((l) => { const o = JSON.parse(l) as { number?: { value: string }; amount?: object }; return JSON.stringify(o.number?.value === "2026-098" ? { ...o, amount: { value: "9380.00", quote: "Gesamtbetrag | 9.380,00 €" } } : o.number?.value === "2026-101" ? { ...o, amount: { value: "2450.00", quote: "Total | €2,450.00" } } : o); }).join("\n");
  });
  await button(page, "Read them").click();
  await page.getByLabel(/^Fern & Fable Studio/).check();
  await button(page, "That's me").click();
  await expect(page.locator(".sum")).toHaveText(["€1,845.00"]);
  await button(page, "Check them").click();
  const seen: string[] = [];
  // (nine wait, and leaving out one of two that disagree settles the other)
  for (let i = 0; i < 8; i++) { seen.push(await page.locator(".facts").innerText()); if (i < 7) await leaveOut(page); }
  expect(seen.find((s) => s.includes("2026-098"))).toContain("The line your agent gave for the amount isn't in the file.");
  expect(seen.find((s) => s.includes("2026-101"))).toContain("It also says “Balance due €1,950.00”.");
  expect(seen.join()).not.toContain("9,380");
});

test("a date with two readings is asked once, and settles the rest", async ({ page }) => {
  await go(page, "picked");
  await readAllPicked(page);
  await button(page, "Check them").click();
  while (!(await page.locator("h1").innerText()).includes("2026-109")) await leaveOut(page);
  await expect(page.locator(".either")).toContainText("12/05/2026 can be read two ways.");
  await page.locator(".either").getByRole("button").nth(1).click();
  await expect(page.locator(".either")).toHaveCount(0);
  if (await button(page, "All invoices").count()) await button(page, "All invoices").click();
  await expect(page.locator(".sum").filter({ hasText: "$2,600.00" })).toHaveText("$2,600.00");
  await expect(page.locator(".hint")).toContainText("Some invoices say only $, so they are kept apart from USD.");
  await button(page, "On mine, $ is USD").click();
  await expect(page.locator(".sum").filter({ hasText: "US$" })).toHaveText("US$2,600.00");
});

test("a picture counts only once the person has looked at it", async ({ page }) => {
  await go(page, "picked");
  await readAllPicked(page);
  await button(page, "Check them").click();
  while (!(await page.locator("h1").innerText()).includes("2026-095")) await leaveOut(page);
  await expect(page.locator(".paper img")).toBeVisible();
  await expect(page.locator(".doubts")).toContainText("read this off a picture");
  await expect(page.getByLabel("Still owed")).toHaveValue("760.00");
  await page.getByLabel("Still owed").fill("");
  await button(page, "It's right, count it").click();
  await expect(page.getByRole("alert")).toHaveText("How much is still owed? Write it with its cents, like 1200.00.");
  await page.getByLabel("Still owed").fill("760,00");
  await button(page, "It's right, count it").click();
  await expect(page.locator("h1")).not.toContainText("2026-095");
  await button(page, "All invoices").click();
  await expect(page.locator(".sum").first()).toHaveText("€6,935.00");
  await row(page, "2026-095").click();
  await expect(page.locator(".facts")).toContainText("You said so");
});
async function readAllPicked(page: Page): Promise<void> {
  await button(page, "Read them").click();
  await page.getByLabel(/^Fern & Fable Studio/).check();
  await button(page, "That's me").click();
  await expect(page.locator(".sum").first()).toBeVisible();
}

test("payments: a part, the rest, and a payment that is too much", async ({ page }) => {
  await go(page, "picked");
  await readAllPicked(page);
  await row(page, "2026-098").click();
  await button(page, "Part paid").click();
  await page.getByLabel("Amount in EUR").fill("3000");
  await button(page, "Save").click();
  await expect(page.locator("dialog").getByRole("alert")).toHaveText("That is more than the €2,380.00 still owed.");
  await page.getByLabel("Amount in EUR").fill("380.00");
  await button(page, "Save").click();
  await expect(page.locator(".sum").first()).toHaveText("€5,795.00");
  await expect(row(page, "2026-098").locator("b")).toHaveText("€2,000.00");
  await row(page, "2026-098").click();
  await button(page, "Part paid").click();
  await page.getByLabel("Amount in EUR").fill("2000");
  await page.keyboard.press("Enter");
  await expect(button(page, "Paid 3")).toBeVisible();
  await page.reload();
  await expect(button(page, "Paid 3")).toBeVisible();
});

test("a file moved to Paid is paid, one that changed is read again, and payments stay", async ({ page }) => {
  await go(page, "picked");
  await readAllPicked(page);
  const dir = await folderOf(page), at = (p: string) => path.join(dir, p);
  fs.renameSync(at("2026-104 Blue Heron Bakery.pdf"), at("Paid/2026-104 Blue Heron Bakery.pdf"));
  fs.rmSync(at("2026-104 Blue Heron Bakery (copy).pdf"));
  // Touched, with nothing changed in it.
  fs.utimesSync(at("2026-098 Cobalt Cycles.pdf"), new Date(), new Date());
  const text = at("2026-111 Tidewater Books.txt");
  fs.writeFileSync(text, fs.readFileSync(text, "utf8").replace("$400.00", "$450.00"));
  await page.reload();
  await expect(page.locator(".sum").first()).toHaveText("€4,935.00");
  await expect(page.locator(".side")).toContainText("1 changed file in Invoices");
  await page.evaluate(() => { const w = window as unknown as { script: (r: { data: string }) => Promise<string> }, real = w.script; w.script = async (r) => (await real(r)).replaceAll("400.00", "450.00"); });
  await button(page, "Read it").click();
  await expect(row(page, "2026-111").locator("b")).toHaveText("$450.00");
  expect((await saved(page)).filter((i) => i.path.includes("2026-111"))).toHaveLength(1);
});

test("stopping keeps what was read, and a task that fails says why", async ({ page }) => {
  await go(page, "picked&pace=60");
  await button(page, "Read them").click();
  await expect(page.getByText(/^[3-9] of 22 read$/)).toBeVisible({ timeout: 15_000 });
  await button(page, "Stop").click();
  await expect(page.locator(".note")).toContainText("Stopped. What was read is kept.");
  const n = (await saved(page)).length;
  expect(n).toBeGreaterThan(1);
  await expect(page.locator(".side")).toContainText(/new files in Invoices/);
  await go(page, "picked&fail");
  await button(page, "Read them").click();
  await expect(page.locator(".note")).toContainText("Your Claude usage limit is reached.");
  expect((await saved(page)).length).toBe(n);
});

test("a reminder: your agent's words, the app's numbers, and nothing sent", async ({ page }) => {
  await go(page, "picked");
  await readAllPicked(page);
  await page.getByRole("button", { name: "Write a reminder to Cobalt Cycles GmbH" }).click();
  await expect(page.locator("dialog")).toContainText("Worded by your agent. The app put in the numbers.");
  await expect(page.getByLabel("Message")).toHaveValue(/Rechnung 2026-098: 2\.380,00\s€, fällig am 14\. Oktober 2026/);
  const asked = await page.evaluate(() => (window as unknown as { tasks: { req: { data: string } }[] }).tasks.at(-1)!.req.data);
  expect(asked).toContain("Tone: firm");
  expect(asked).not.toMatch(/\d/);
  await button(page, "Copy the message").click();
  await expect(page.locator("dialog")).toContainText("The message is copied.");
  await button(page, "I sent it").click();
  await expect(page.locator(".nudge").first()).toContainText("Reminded today");
  expect((await saved(page)).find((i) => i.path.includes("2026-098"))!.reminded).toEqual(["2026-12-14"]);
  // An agent that writes a number of its own is not used.
  await page.evaluate(() => { (window as unknown as { script: () => string }).script = () => JSON.stringify({ subject: "Invoice {numbers}", line: "{number}: {amount}", body: "You owe €9,000.\n\n{invoices}" }); });
  await page.getByRole("button", { name: "Write a reminder to Lantern Theatre" }).click();
  await expect(page.locator("dialog")).toContainText("so these are the app's own words");
  await expect(page.getByLabel("Message")).toHaveValue(/Invoice 2026-101: €1,950\.00, due 10 November 2026/);
});

test("typing in a reminder is not lost when the agent's words come", async ({ page }) => {
  await go(page, "picked");
  await readAllPicked(page);
  await page.evaluate(() => { const w = window as unknown as { script: (r: object) => Promise<string> }, real = w.script; w.script = async (r) => { await new Promise((f) => setTimeout(f, 700)); return real(r); }; });
  await page.getByRole("button", { name: "Write a reminder to Cobalt Cycles GmbH" }).click();
  await page.getByLabel("Message").fill("My own words");
  await expect(page.locator("dialog")).toContainText("Your agent's words are ready.");
  await expect(page.getByLabel("Message")).toHaveValue("My own words");
});

test("one entered by hand counts, and is kept", async ({ page }) => {
  await go(page, "picked");
  await readAllPicked(page);
  await button(page, "Couldn't read 2").click();
  await page.locator(".missed", { hasText: "locked.pdf" }).getByRole("button").click();
  await page.getByLabel("Customer").fill("Blue Heron Bakery");
  await page.getByLabel("Invoice number").fill("2026-070");
  await page.getByLabel("Still owed").fill("90");
  await page.getByLabel("Currency").fill("eur");
  await page.getByLabel("Due", { exact: true }).fill("2026-07-01");
  await button(page, "Add it").click();
  await expect(page.locator(".sum").first()).toHaveText("€6,265.00");
  await page.reload();
  await expect(page.locator(".sum").first()).toHaveText("€6,265.00");
  await expect(button(page, "Couldn't read 1")).toBeVisible();
});

test("the widget says what is overdue on the day it is, and opens the page", async ({ page }) => {
  await go(page, "", "widget.html");
  await expect(page.locator("#open")).toHaveText("Who still owes you?Pick your invoices folder");
  await go(page, "picked");
  await readAllPicked(page);
  await go(page, "", "widget.html");
  await expect(page.locator("#big")).toHaveText("€6,175.00");
  await expect(page.locator("#text")).toHaveText("overdue on 4 invoices, for up to 61 days");
  await expect(page.locator("#check")).toHaveText("7 more to check");
  await page.goto(`/widget.html?store=${store}&day=2026-12-29`);
  await expect(page.locator("#big b").first()).toHaveText("€6,655.00");
  await page.locator("#open").click();
  expect(await page.evaluate(() => (window as unknown as { opened?: boolean }).opened)).toBe(true);
});

test("a wake tells once a day about what became overdue, and only when asked to", async ({ page }) => {
  await go(page, "picked");
  await readAllPicked(page);
  const wake = () => page.evaluate(async () => { const w = window as unknown as { wake: () => void; told: object[] }; w.wake(); await new Promise((f) => setTimeout(f, 300)); return w.told; });
  expect(await wake()).toEqual([]);
  await button(page, "Tell me when one is overdue").click();
  await expect(page.locator(".note")).toContainText("Once a day, Lobby tells you");
  expect(await page.evaluate(() => (window as unknown as { asked: string[] }).asked)).toEqual(["agent-read", "background", "notifications"]);
  expect(await wake()).toEqual([]);
  await page.goto(`/widget.html?store=${store}&day=2026-12-29`);
  expect(await wake()).toEqual([{ title: "Blue Heron Bakery is late with invoice 2026-107", body: "€480.00 was due on 28 Dec 2026." }]);
  expect(await wake()).toHaveLength(1);
});

test("the tool gives agents what is owed, and says what is doubtful", async ({ page }) => {
  await go(page, "picked");
  await readAllPicked(page);
  const ask = (customer?: string) => page.evaluate(async (c) => (window as unknown as { tools: Record<string, (i: object) => Promise<{ unpaid: Record<string, unknown>[] }>> }).tools["list_unpaid"]!(c ? { customer: c } : {}), customer);
  // (the tool goes by the real date, which the preview sets)
  const { unpaid } = await ask("lantern");
  expect(unpaid.find((u) => u["number"] === "2026-101")).toMatchObject({ customer: "Lantern Theatre", still_owed: "€1,950.00", currency: "EUR", due: "2026-11-10", days_late: 34 });
  expect(unpaid.find((u) => u["number"] === "2026-085")!["to_check"]).toHaveLength(1);
});

test("an older Lobby, a refusal and a narrow window", async ({ page }) => {
  await go(page, "old");
  await expect(page.locator(".start")).toContainText("Update Lobby, or enter your invoices by hand.");
  await expect(button(page, "Choose your invoices folder")).toHaveCount(0);
  await go(page, "picked&refuse");
  await button(page, "Read them").click();
  await expect(page.locator(".note")).toContainText("Your agent reads the invoices, so it has to be allowed first");
  await go(page, "picked");
  await readAllPicked(page);
  for (const [width, height] of [[1200, 800], [760, 700], [420, 700]] as const) {
    await page.setViewportSize({ width, height });
    await go(page);
    await expect(page.locator(".sum").first()).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
    await row(page, "2026-101").click();
    await expect(page.locator(".mark").first()).toBeAttached();
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
  }
});

test("marking one paid while its changed file is read again is not lost, and another window sees it", async ({ page, context }) => {
  await go(page, "picked");
  await readAllPicked(page);
  const other = await context.newPage();
  await go(other);
  await expect(row(other, "2026-111")).toBeVisible();
  fs.appendFileSync(path.join(await folderOf(page), "2026-111 Tidewater Books.txt"), "\nThank you!\n");
  await page.reload();
  await page.evaluate(() => { const w = window as unknown as { script: (r: object) => Promise<string> }, real = w.script; w.script = async (r) => { await new Promise((f) => setTimeout(f, 1500)); return real(r); }; });
  await button(page, "Read it").click();
  await row(page, "2026-111").click();
  await button(page, "Mark as paid").click();
  await expect(page.locator(".side")).toContainText("Nothing new in Invoices");
  await expect(row(page, "2026-111")).toHaveCount(0);
  expect((await saved(page)).filter((i) => i.path.includes("2026-111")).map((i) => i.paid)).toEqual(["2026-12-14"]);
  await other.evaluate(() => window.dispatchEvent(new Event("focus")));
  await expect(row(other, "2026-111")).toHaveCount(0);
});

test("a folder from one sender is asked about too, and bills to the person are not owed to them", async ({ page }) => {
  await go(page, "picked");
  await page.evaluate(() => { const w = window as unknown as { script: (r: object) => Promise<string> }, real = w.script; w.script = async (r) => (await real(r)).split("\n").filter((l) => l.includes('"Halftone Print Co')).join("\n"); });
  await button(page, "Read them").click();
  await expect(page.locator("h1")).toHaveText("Are these yours?");
  await expect(page.locator(".sum")).toHaveCount(0);
  await button(page, "They bill me").click();
  await expect(page.locator("h1")).toHaveText("Nobody owes you anything");
  await expect(button(page, "Set aside 1")).toBeVisible();
});

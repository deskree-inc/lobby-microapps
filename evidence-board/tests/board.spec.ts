// The page and the widget as a person uses them, against the preview's stand-in for Lobby. Any error the page logs
// fails its test, which is how a break of Lobby's content security policy shows.
import { readFileSync } from "node:fs";
import { expect, test as base, type Page } from "@playwright/test";
import * as flood from "../dev/flood.mjs";

type Preview = Window & { tasks: { req: { prompt: string; data?: string; after?: string } }[]; asked: string[]; tools: Record<string, (i: unknown) => Promise<unknown>>; script: unknown; refuse?: boolean; pace?: number; opened?: boolean; settingsOpened: number };
const test = base.extend<{ quiet: void }>({
  quiet: [async ({ page }, use) => {
    const wrong: string[] = [];
    page.on("pageerror", (e) => wrong.push(e.message));
    page.on("console", (m) => { if (m.type() === "error") wrong.push(m.text()); });
    await use();
    expect(wrong).toEqual([]);
  }, { auto: true }],
});
const DOCS = new URL("../dev/sample-folder", import.meta.url).pathname;
let n = 0;
/** Puts this in the state Lobby keeps, and gives the name the preview keeps it under. */
async function kept(page: Page, state: object): Promise<string> {
  const store = `t${process.pid}-${n++}`;
  for (const [set, value] of Object.entries(state)) await page.request.post(`/_preview/state?store=${store}`, { data: JSON.stringify({ set, value }) });
  return store;
}
const keys = async (page: Page, store: string) => ((await (await page.request.post(`/_preview/state?store=${store}`, { data: "{}" })).json()) as { keys: string[] }).keys.sort();
/** Opens the page on the made-up case, or on what a store holds. */
async function go(page: Page, more = "", store?: string): Promise<string> {
  store ??= await kept(page, flood.state());
  await page.goto(`/page.html?store=${store}${more}`);
  await expect(page.locator(".fact").first()).toBeVisible();
  await page.waitForTimeout(500);
  return store;
}
const answers = (page: Page, rows: unknown[][], words: string[] = []) => page.evaluate(([r, w]) => {
  (window as unknown as Preview).script = (_: unknown, i: number) => [[0, "Let me look at these.\n"], [1, `${(r[i] ?? []).map((x) => JSON.stringify(x)).join("\n")}\n${w[i] ?? ""}`]];
}, [rows, words] as const);
const box = async (page: Page, text: string) => (await page.locator(".fact", { hasText: text }).boundingBox())!;
const drag = async (page: Page, from: [number, number], to: [number, number]) => { await page.mouse.move(...from); await page.mouse.down(); await page.mouse.move((from[0] + to[0]) / 2, (from[1] + to[1]) / 2); await page.mouse.move(...to); await page.mouse.up(); };
const READ = [
  { title: "Was the claim honest?" }, { doc: "d1", date: "2026-03-14" },
  { fact: "n1", doc: "d1", quote: "there is water on the floor by bay 4 again", date: "2026-03-03" },
  { fact: "n2", doc: "d2", quote: "Pipe checked, no fault found", date: "2026-03-05" },
  { fact: "n3", doc: "d2", quote: "Pipe checked, a fault was found" },
  { link: ["n1", "n2"], why: "answered by" }, { clash: ["n2", "n3"], ask: "Was there a fault?" },
  { question: "Who knew?", answer: "The landlord.", facts: ["n1"] },
];
async function read(page: Page): Promise<void> {
  await answers(page, [READ]);
  await page.click("#new");
  await page.setInputFiles("#pick", [`${DOCS}/Email from Priya.txt`, `${DOCS}/Maintenance log.xlsx`]);
  await page.fill("#focus", "Was the claim honest?");
  await page.click("#addGo");
  await expect(page.locator("#say")).toContainText("Pinned 3 facts from 2 documents");
  await page.waitForTimeout(600);
}

test("a new Evidence board holds nothing, says what it does and asks for documents", async ({ page }) => {
  const store = await kept(page, {});
  await page.goto(`/page.html?store=${store}`);
  await expect(page.locator("#intro")).toContainText("Find where your documents disagree");
  await expect(page.locator(".fact")).toHaveCount(0);
  for (const id of ["new", "docs", "settle", "question", "byTime", "time"]) await expect(page.locator(`#${id}`)).toBeHidden();
  await expect(page.locator("#boards")).toBeDisabled();
  expect(await page.evaluate(() => (window as unknown as Preview).tools["get_board"]!({}))).toMatchObject({ error: expect.stringContaining("no board yet") });
  // A note given up leaves nothing behind, and one that says something is the first board.
  await page.click("#note");
  await page.keyboard.press("Escape");
  await expect(page.locator("#intro")).toBeVisible();
  await page.waitForTimeout(600);
  expect(await keys(page, store)).toEqual([]);
  await page.click("#note");
  await page.fill("#cardNote", "Tom phoned me that night");
  await page.click("#cardOk");
  await expect(page.locator("#title")).toHaveText("New board");
  await expect(page.locator("#intro")).toBeHidden();
  await expect(page.locator("#question")).toBeVisible();
  await page.waitForTimeout(600);
  await go(page, "", store);
  await expect(page.locator(".fact.note")).toContainText("Tom phoned me that night");
  await page.click("#boards");
  await page.click("#delete");
  await page.click("#delete");
  await expect(page.locator("#intro")).toBeVisible();
});

test("a first read that fails leaves the wall as blank as it was, with the files still picked", async ({ page }) => {
  const store = await kept(page, {});
  await page.goto(`/page.html?store=${store}&fail`);
  await page.click("#first");
  await page.setInputFiles("#pick", `${DOCS}/Email from Priya.txt`);
  await page.click("#addGo");
  await expect(page.locator("#addSay")).toContainText("usage limit");
  await expect(page.locator("#files li")).toHaveCount(1);
  await page.click("#addNo");
  await expect(page.locator("#intro")).toBeVisible();
  await page.goto(`/page.html?store=${store}`);
  await expect(page.locator("#intro")).toBeVisible();
  await page.click("#first");
  await page.setInputFiles("#pick", `${DOCS}/Email from Priya.txt`);
  await page.click("#addGo");
  await expect(page.locator(".fact").first()).toBeVisible();
  await expect(page.locator("#say")).toContainText("from 1 document");
});

test("the made-up case of version 1.0.0 goes, unless the person changed it", async ({ page }) => {
  // As that version kept it: the board alone, marked, with its documents in the app.
  const old = (change: (b: ReturnType<typeof flood.board> & { sample: true }) => void) => {
    const b = { ...flood.board(), id: "sample", sample: true as const, updatedAt: 0 };
    change(b);
    return { current: "sample", boards: [{ id: "sample", title: b.title, updatedAt: b.updatedAt, facts: b.facts.length, open: 3, sample: true }], "board.sample": b };
  };
  for (const change of [() => {}, (b: ReturnType<typeof flood.board>) => { b.updatedAt = 5; b.facts[0]!.x += 60; }]) {
    const store = await kept(page, old(change));
    await page.goto(`/widget.html?store=${store}`);
    await expect(page.locator(".open")).toHaveText("Pin your documents");
    await page.goto(`/page.html?store=${store}`);
    await expect(page.locator("#intro")).toBeVisible();
    expect(await keys(page, store)).toEqual(["boards", "current"]);
  }
  const store = await kept(page, old((b) => { b.updatedAt = 5; b.links.find((l) => l.id === "l8")!.trust = "f6"; }));
  await go(page, "", store);
  await expect(page.locator("#settle")).toHaveText("2 disagreements to settle");
  await page.locator(".fact", { hasText: "Pipe checked" }).click();
  await expect(page.locator("#cardPlace")).toHaveText("Pipe checked, no fault found");
  await page.click("#cardOk");
  // It is a board like any other now: documents can be added to it, and it can be deleted.
  await page.click("#docs");
  await expect(page.locator("#more")).toHaveText("Add documents");
  await page.click("#boards");
  await expect(page.locator("#boardList li")).toHaveCount(1);
  await page.click("#delete");
  await page.click("#delete");
  await expect(page.locator("#intro")).toBeVisible();
  expect(await keys(page, store)).toEqual(["boards", "current"]);
});

test("a card is dragged, stays where it was put, and can be put back", async ({ page }) => {
  const store = await go(page), a = await box(page, "Pipe checked");
  await drag(page, [a.x + 60, a.y + 50], [a.x + 130, a.y + 120]);
  const b = await box(page, "Pipe checked");
  expect(Math.abs(b.x - a.x - 70)).toBeLessThan(4);
  await page.waitForTimeout(700);
  await go(page, "", store);
  const again = await page.locator(".fact", { hasText: "Pipe checked" }).evaluate((e) => (e as HTMLElement).style.left);
  expect(again).not.toBe("270px");
  await page.locator(".fact", { hasText: "Pipe checked" }).focus();
  await page.keyboard.press("ArrowRight");
  await page.click("#undo");
  await expect(page.locator(".fact", { hasText: "Pipe checked" })).toHaveCSS("left", again);
});

test("two quotes are compared in their documents and one is trusted", async ({ page }) => {
  await go(page);
  await page.locator('.tag.red[aria-label*="How much stock"]').click();
  await expect(page.locator("#compareTitle")).toHaveText("How much stock was really there?");
  await expect(page.locator("#sides mark")).toHaveText(["Total delivered to the storeroom: $48,200", "Value of stock lost in the flood: $61,500"]);
  await expect(page.locator("#sides .place").first()).toContainText("Paid in full.");
  await page.locator(".side").first().getByRole("button", { name: "Trust this one" }).click();
  await expect(page.locator("#settle")).toHaveText("2 disagreements to settle");
  await expect(page.locator(".fact.lost")).toContainText("$61,500");
  await page.locator('.tag[aria-label*="How much stock"]').click();
  await page.click("#reopen");
  await expect(page.locator("#settle")).toHaveText("3 disagreements to settle");
  await page.click("#settle");
  await page.click("#both");
  await expect(page.locator("#settle")).toHaveText("2 disagreements to settle");
});

test("a question lights the cards its answer rests on", async ({ page }) => {
  await go(page);
  await page.getByRole("button", { name: "Was the landlord late?" }).click();
  await expect(page.locator(".fact.lit")).toHaveCount(3);
  await expect(page.locator(".fact.dim")).toHaveCount(5);
  await expect(page.locator("#say")).toContainText("due by 10 March");
});

test("the slider and Play tell the story day by day", async ({ page }) => {
  await go(page);
  await page.locator("#slide").focus();
  await page.keyboard.press("Home");
  await expect(page.locator("#day")).toHaveText("Up to 3 March 2026");
  await expect(page.locator(".fact:not(.later)")).toHaveCount(3);
  await expect(page.locator(".tag.red")).toHaveCount(0);
  await page.click("#play");
  await expect(page.locator("#day")).toHaveText("The whole story", { timeout: 9000 });
  await expect(page.locator(".fact:not(.later)")).toHaveCount(8);
  await expect(page.locator("#play")).not.toHaveClass(/on/);
});

test("documents are read, pinned as they come, and every quote is checked", async ({ page }) => {
  const store = await go(page);
  await read(page);
  const { req } = await page.evaluate(() => (window as unknown as Preview).tasks[0]!);
  expect(req.data).toContain("The person wants to find out: Was the claim honest?");
  expect(req.data).toContain("5 March 2026 | Harbor Street, bay 4 | Pipe checked, no fault found.");
  expect(req.prompt).not.toContain("Harbor Street");
  await expect(page.locator("#title")).toHaveText("Was the claim honest?");
  await expect(page.locator(".fact.missing")).toHaveCount(1);
  await expect(page.locator(".fact.missing")).toContainText("Not found word for word");
  await expect(page.locator("#say")).toContainText("1 quote could not be found word for word");
  await expect(page.locator("#say")).toContainText("One pair disagrees");
  await page.waitForTimeout(600);
  await go(page, "", store);
  await expect(page.locator("#title")).toHaveText("Was the claim honest?");
  await page.locator(".fact", { hasText: "there is water" }).click();
  await expect(page.locator("#cardPlace")).toContainText("Can someone look at the pipe this week?");
  await expect(page.locator("#cardCheck")).toContainText("Checked");
});

test("PDF, Word, Excel and text are read in the page; a picture says what to do", async ({ page }) => {
  await go(page);
  await page.click("#new");
  await page.setInputFiles("#pick", ["Lease.pdf", "Plumber's report.docx", "Supplier invoices.xlsx", "Alarm company call.txt", "Claim form.png"].map((f) => `${DOCS}/${f}`));
  await expect(page.locator("#files .bad")).toContainText("A picture.");
  await expect(page.locator("#folder")).toHaveAttribute("open", "");
  await page.click("#addGo");
  await expect(page.locator("#say")).toContainText("from 4 documents");
  const data = await page.evaluate(() => (window as unknown as Preview).tasks[0]!.req.data);
  for (const s of ["within 7 days of written notice", "corroded for months", "Total for February | 48200", "20 cm deep"]) expect(data).toContain(s);
});

test("a failed read leaves no empty board and keeps the files", async ({ page }) => {
  await go(page, "&fail");
  await page.click("#new");
  await page.setInputFiles("#pick", `${DOCS}/Email from Priya.txt`);
  await page.click("#addGo");
  await expect(page.locator("#addSay")).toContainText("usage limit");
  await expect(page.locator("#files li")).toHaveCount(1);
  await page.click("#addNo");
  await expect(page.locator("#title")).toHaveText("Who pays for the flooded storeroom?");
  await page.click("#boards");
  await expect(page.locator("#boardList li")).toHaveCount(1);
});

test("Stop keeps what was already pinned", async ({ page }) => {
  await go(page);
  await page.evaluate(() => { (window as unknown as Preview).pace = 200; });
  await answers(page, [READ]);
  await page.click("#new");
  await page.setInputFiles("#pick", [`${DOCS}/Email from Priya.txt`, `${DOCS}/Maintenance log.xlsx`]);
  await page.click("#addGo");
  await expect(page.locator("#workingSay")).toContainText(/facts? pinned/);
  await page.click("#stop");
  await expect(page.locator("#say")).toContainText("Stopped. ");
  await expect(page.locator("#working")).toBeHidden();
  await expect(page.locator(".fact").first()).toBeVisible();
});

test("a folder's quotes are checked by a second run, and no folder is explained", async ({ page }) => {
  await go(page);
  await answers(page, [[{ none: true }], [{ title: "The claim" }, { fact: "n1", doc: "Claim form.png", quote: "No sign of a leak" }, { fact: "n2", doc: "Lease.pdf", quote: "within 9 days" }, { unread: "Report.docx", why: "Not a kind it can open" }], [{ check: "f3", found: false }, { check: "f1", found: true }, { check: "f2", found: true, around: "Q: when? No sign of a leak before then." }]]);
  await page.click("#new");
  await page.click("#folder summary");
  await page.click("#readFolder");
  await expect(page.locator("#addSay")).toContainText("was given no folder");
  await page.click("#readFolder");
  await expect(page.locator("#say")).toContainText("Pinned 2 facts");
  const { ids, data } = await page.evaluate(() => { const t = (window as unknown as Preview).tasks; return { ids: t.length, data: t[2]!.req.data! }; });
  expect(ids).toBe(3);
  expect(data).toContain('"file":"Claim form.png","quote":"No sign of a leak"');
  await expect(page.locator("#say")).toContainText("Now drop the Word, Excel or PowerPoint file");
  await expect(page.locator("#sub")).toContainText("2 of 3 documents");
  await page.click("#docs");
  await expect(page.locator("#docList")).toContainText("this app can: drop it on the board");
  await answers(page, [[], [], [], [{ fact: "n1", doc: "d6", quote: "rust was easy to see" }]]);
  await page.click("#more");
  await page.setInputFiles("#pick", { name: "Report.docx", mimeType: "application/octet-stream", buffer: readFileSync(`${DOCS}/Plumber's report.docx`) });
  await page.click("#addGo");
  await expect(page.locator("#sub")).toContainText("3 documents");
});

test("a typed question goes to the agent, which may pin what it finds", async ({ page }) => {
  await go(page);
  await read(page);
  await answers(page, [[], [{ facts: ["f3", "n1"] }, { fact: "n1", doc: "d1", quote: "Can someone look at the pipe this week?" }]], ["", "Priya did, on 3 March.\nSee the email."]);
  await page.fill("#question", "Who asked first?");
  await page.keyboard.press("Enter");
  await expect(page.locator("#say")).toHaveText("Priya did, on 3 March.\nSee the email.");
  await expect(page.locator(".fact")).toHaveCount(4);
  await expect(page.locator(".fact.lit")).toHaveCount(2);
  await expect(page.locator(".chip").first()).toHaveText("Who asked first?");
  const t = await page.evaluate(() => (window as unknown as Preview).tasks[1]!.req);
  expect(t.after).toBe("t0");
  expect(t.data).toContain("The person's question: Who asked first?");
});

test("a string pulled between two cards is tested by the agent", async ({ page }) => {
  await go(page);
  await answers(page, [[{ holds: "yes", why: "both on bay 4" }], [{ holds: "no" }], [{ holds: "clash", ask: "Who is right?" }]], ["Both name bay 4.", "Nothing connects them.", "They cannot both be true."]);
  const from = page.locator(".fact", { hasText: "corroded" }), to = await box(page, "Total delivered");
  await from.hover();
  const p = (await from.locator(".pull").boundingBox())!;
  await drag(page, [p.x + p.width / 2, p.y + p.height / 2], [to.x + 60, to.y + 60]);
  await expect(page.locator("#tied p")).toHaveCount(2);
  await page.click("#tieTest");
  await expect(page.locator("#tieSay")).toHaveText("Both name bay 4.");
  await expect(page.locator("#tieText")).toHaveValue("both on bay 4");
  await page.click("#tieTest");
  await expect(page.locator("#tieSay")).toHaveText("Nothing connects them.");
  await expect(page.locator(".string.doubt")).toHaveCount(1);
  await page.click("#tieTest");
  await expect(page.locator("#compareTitle")).toHaveText("Who is right?");
  await page.click("#compareNo");
  await expect(page.locator(".tag.red")).toHaveCount(4);
});

test("a note is written, dated, connected and taken down", async ({ page }) => {
  await go(page);
  await page.click("#note");
  await page.fill("#cardNote", "Tom phoned me that night");
  await page.fill("#cardDate", "2026-03-14");
  await page.locator("#cardTo").selectOption({ index: 1 });
  await page.click("#cardOk");
  await page.fill("#tieText", "same day");
  await page.click("#tieOk");
  await expect(page.locator(".fact.note")).toContainText("Tom phoned me that night");
  await expect(page.locator(".string")).toHaveCount(9);
  await page.locator(".fact.note").click();
  await page.click("#cardOff");
  await expect(page.locator(".fact")).toHaveCount(8);
  await page.click("#undo");
  await expect(page.locator(".fact")).toHaveCount(9);
});

test("the agent switched off is asked for on the click, and a no is respected", async ({ page }) => {
  await go(page, "&off");
  await page.evaluate(() => { (window as unknown as Preview).refuse = true; });
  await page.fill("#question", "Anything?");
  await page.click("#ask button");
  await expect(page.locator("#say")).toContainText("choose Allow");
  expect(await page.evaluate(() => [(window as unknown as Preview).asked, (window as unknown as Preview).tasks.length])).toEqual([["agent-read"], 0]);
});

test("boards are switched, renamed, copied and deleted", async ({ page }) => {
  await go(page);
  await read(page);
  await page.click("#boards");
  await expect(page.locator("#boardList li")).toHaveCount(2);
  await page.fill("#name", "The bay 4 case");
  await expect(page.locator("#title")).toHaveText("The bay 4 case");
  await page.click("#copy");
  await expect(page.locator("#clip")).toHaveValue(/^The bay 4 case\n\nSTILL TO SETTLE\n- Was there a fault\?/);
  await page.click("#delete");
  await page.click("#delete");
  await expect(page.locator("#title")).toHaveText("Who pays for the flooded storeroom?");
});

test("agents list, read and add to boards, and never settle one", async ({ page }) => {
  await go(page);
  await read(page);
  const call = (name: string, input: unknown = {}) => page.evaluate(([t, i]) => (window as unknown as Preview).tools[t as string]!(i), [name, input] as const);
  expect(await call("list_boards")).toMatchObject({ boards: [{ name: "Was the claim honest?", facts: 3, disagreements_to_settle: 1 }, { name: "Who pays for the flooded storeroom?", facts: 8 }] });
  const b = (await call("get_board")) as { facts: { id: string }[]; disagreements: unknown[] };
  expect(b.disagreements).toMatchObject([{ settled: "not yet" }]);
  expect(await call("add_fact", { quote: "Bay 4 was dry", source: "Site visit", disagrees_with: b.facts[0]!.id, why: "Was bay 4 wet?" })).toMatchObject({ board: "Was the claim honest?" });
  await expect(page.locator(".fact", { hasText: "Bay 4 was dry" })).toBeVisible();
  await expect(page.locator("#settle")).toHaveText("2 disagreements to settle");
  expect(await call("add_fact", { board: "flooded", quote: "x", source: "y" })).toMatchObject({ board: "Who pays for the flooded storeroom?" });
  expect(await call("get_board", { board: "nope" })).toMatchObject({ error: expect.stringContaining("No board") });
});

test("a tool never writes to a board the agent is writing to", async ({ page }) => {
  await go(page);
  await read(page);
  await page.evaluate(() => { (window as unknown as Preview).pace = 300; });
  await answers(page, [[], [{ facts: ["f3"] }]], ["", "Someone did, in the end."]);
  await page.fill("#question", "Who?");
  await page.click("#ask button");
  await expect(page.locator("#working")).toBeVisible();
  expect(await page.evaluate(() => (window as unknown as Preview).tools["add_fact"]!({ quote: "x", source: "y" }))).toMatchObject({ error: expect.stringContaining("Try again") });
  await expect(page.locator("#say")).toHaveText("Someone did, in the end.", { timeout: 9000 });
});

test("a note left blank is not kept", async ({ page }) => {
  await go(page);
  await page.click("#note");
  await page.keyboard.press("Escape");
  await expect(page.locator(".fact")).toHaveCount(8);
});

test("the widget shows the board opened last and opens the page", async ({ page }) => {
  const store = await go(page);
  for (const [w, h] of [[150, 150], [314, 150], [314, 314]] as const) {
    await page.setViewportSize({ width: w, height: h });
    await page.goto(`/widget.html?store=${store}`);
    await expect(page.locator(".open")).toHaveText("3 to settle");
    await expect(page.locator(".mini rect")).toHaveCount(8);
    expect(await page.evaluate(() => [document.documentElement.scrollWidth <= innerWidth, document.documentElement.scrollHeight <= innerHeight])).toEqual([true, true]);
  }
  await page.locator(".widget").click();
  expect(await page.evaluate(() => (window as unknown as Preview).opened)).toBe(true);
});

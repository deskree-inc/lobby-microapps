import { spawn, type ChildProcess } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { chromium, expect, test, type Browser, type BrowserContext, type Page } from "@playwright/test";

// The page in a plain browser, through dev/preview.mjs: dist/ with a stand-in for window.lobby that runs dist/host.js
// beside the page. Lobby itself runs only on macOS and its shared sessions need a relay, so this is where a whole
// standup is played, and where two tabs hold a real voice call with the browser's made-up microphone.
// CHROMIUM names another browser to launch.
const here = path.dirname(fileURLToPath(import.meta.url));
const PORT = 4398;
const base = `http://localhost:${PORT}/page.html`;
let server: ChildProcess;
let browser: Browser;
let context: BrowserContext;
let page: Page;
let errors: string[];

test.beforeAll(async () => {
  server = spawn(process.execPath, [path.join(here, "../dev/preview.mjs"), String(PORT)], { stdio: ["ignore", "pipe", "inherit"] });
  await new Promise<void>((resolve) => server.stdout!.once("data", () => resolve()));
  browser = await chromium.launch({ ...(process.env.CHROMIUM ? { executablePath: process.env.CHROMIUM } : {}), args: ["--use-fake-device-for-media-stream", "--use-fake-ui-for-media-stream"] });
});
test.afterAll(async () => { await browser?.close(); server?.kill(); });
const watch = (p: Page) => p.on("pageerror", (e) => errors.push(e.message));
test.beforeEach(async () => {
  context = await browser.newContext();
  page = await context.newPage();
  errors = [];
  watch(page);
});
test.afterEach(async () => {
  expect(errors).toEqual([]);
  await context.close();
});

const calls = (p: Page) => p.evaluate(() => (window as unknown as { previewCalls: { app: string; tool: string; input: Record<string, unknown> }[] }).previewCalls);

test("the host brings their agents' standup, shares it, runs the turns, and the standup is kept", async () => {
  await page.goto(base);
  await expect(page.locator(".seat")).toHaveCount(5);
  await page.getByRole("button", { name: "Bring from Agent standup" }).click();
  await expect(page.getByLabel("Your update")).toHaveValue(/Moved the session bar into the page/);
  await page.getByLabel("Your update").fill("Moved the session bar into the page.\nNext: the reconnect notice.");
  await page.getByRole("button", { name: "Share", exact: true }).click();
  await expect(page.locator(".mine-note")).toHaveText("Shared with everyone here.", { timeout: 6000 });
  await expect(page.locator(".speaker")).toHaveText("5 of 5 shared an update");

  await page.getByLabel("Time for each person").selectOption("60");
  await page.getByRole("button", { name: "Start standup" }).click();
  await expect(page.locator(".stage-label")).toHaveText("Your turn");
  await expect(page.locator(".speaker")).toHaveText("Alex");
  await expect(page.locator(".said")).toHaveText("Moved the session bar into the page.\nNext: the reconnect notice.");
  await expect(page.locator(".timer")).toHaveText(/^0:5\d$/);
  await expect(page.locator(".upnext")).toHaveText("Up next: Theo");
  // Crew radio's collision arrives as a heads-up once the standup starts.
  await expect(page.locator(".thing.is-heads-up .thing-text")).toHaveText("Theo · passkeys and Priya · billing-fix are both working in src/auth/.");

  await page.getByRole("button", { name: "I’m done" }).click();
  await expect(page.locator(".speaker")).toHaveText("Theo");
  await expect(page.locator(".said")).toContainText("Passkey sign-in is in review.");
  // The made-up people hand over by themselves; the host can also move on for one of them.
  await page.getByRole("button", { name: "Next person" }).click();
  await expect(page.locator(".speaker")).toHaveText(/Standup done in 0:\d\d/, { timeout: 15_000 });
  await expect(page.locator(".was")).toHaveCount(1);

  const tool = await page.evaluate(() => (window as unknown as { previewTools: Record<string, { execute: (i: unknown) => Promise<unknown> }> }).previewTools.list_standups!.execute({})) as { standups: { people: { name: string; update: string }[]; raised: { kind: string; from: string; to?: string }[] }[] };
  expect(tool.standups).toHaveLength(1);
  expect(tool.standups[0]!.people.map((x) => x.name)).toEqual(["Alex", "Theo", "Priya", "Sam", "Jun"]);
  expect(tool.standups[0]!.raised.map((x) => x.kind)).toEqual(["blocker", "question", "heads-up"]);

  await page.getByRole("button", { name: "New standup" }).click();
  await expect(page.locator(".stage-label")).toHaveText("Getting ready");
  await expect(page.locator(".thing")).toHaveCount(0);
});

test("a blocker goes to Handoff notes and a question for you to your Ask-me desk, each on a click", async () => {
  await page.goto(base);
  await expect(page.locator(".thing")).toHaveCount(2);
  await page.getByLabel("Project for notes and questions").fill("billing-api");
  await page.locator(".thing.is-blocker").getByRole("button", { name: "Save to Handoff notes" }).click();
  await expect(page.locator(".thing.is-blocker .thing-note")).toHaveText("Saved to Handoff notes, on billing-api.");
  await page.locator(".thing.is-question").getByRole("button", { name: "Send to my Ask-me desk" }).click();
  await expect(page.locator(".thing.is-question .thing-note")).toHaveText("On your Ask-me desk.");
  expect((await calls(page)).filter((c) => c.app !== "crew-radio")).toEqual([
    { app: "handoff-notes", tool: "add_note", input: { project: "billing-api", text: "The staging database is down, so the invoice test cannot run.", kind: "blocker", by: "Priya, in standup" } },
    { app: "ask-me-desk", tool: "ask_person", input: { project: "billing-api", question: "Can the recovery flow reuse the email code screen?", by: "Theo, in standup", context: "Asked in Standup room." } },
  ]);

  // Raising one, and taking it back.
  await page.getByLabel("What to raise").first().selectOption("question");
  await page.getByLabel("Who the question is for").selectOption({ label: "For Priya" });
  await page.locator(".raise-text").fill("<b>When is staging back?</b>");
  await page.getByRole("button", { name: "Add" }).click();
  const mine = page.locator(".thing").nth(2);
  await expect(mine.locator(".thing-text")).toHaveText("<b>When is staging back?</b>");
  await expect(mine.locator(".thing-who")).toHaveText("Alex to Priya");
  await expect(mine.getByRole("button", { name: "Send to my Ask-me desk" })).toHaveCount(0);
  await mine.getByRole("button", { name: "Remove" }).click();
  await expect(page.locator(".thing")).toHaveCount(2);
});

test("without the other microapps, each button says what is missing and the standup still runs", async () => {
  await page.goto(`${base}?apps=none`);
  await page.getByRole("button", { name: "Bring from Agent standup" }).click();
  await expect(page.locator(".mine-note")).toHaveText("Couldn’t reach Agent standup: That microapp is not installed.");
  await page.locator(".thing.is-blocker").getByRole("button", { name: "Save to Handoff notes" }).click();
  await expect(page.locator(".thing.is-blocker .thing-note")).toHaveText("Couldn’t reach Handoff notes: That microapp is not installed.");
  await page.getByRole("button", { name: "Start standup" }).click();
  await expect(page.locator(".speaker")).toHaveText("Alex");
  await expect(page.locator(".thing.is-heads-up")).toHaveCount(0);
});

test("a guest sees the host's standup, speaks on their turn, and cannot run it", async () => {
  await page.goto(`${base}?as=guest&hold=600`);
  await expect(page.locator(".upnext")).toHaveText("The host starts the standup.");
  await expect(page.getByRole("button", { name: "Start standup" })).toBeHidden();
  await expect(page.getByRole("button", { name: "Copy invitation" })).toBeHidden();
  await page.getByLabel("Your update").fill("Session bar moved.");
  await page.getByRole("button", { name: "Share", exact: true }).click();
  await expect(page.locator(".stage-label")).toHaveText("Your turn", { timeout: 15_000 });
  await expect(page.getByRole("button", { name: "Next person" })).toBeHidden();
  await expect(page.getByRole("button", { name: "End standup" })).toBeHidden();
  await page.getByRole("button", { name: "I’m done" }).click();
  await expect(page.locator(".speaker")).toHaveText(/Standup done/, { timeout: 15_000 });
  await expect(page.getByRole("button", { name: "New standup" })).toBeHidden();
  await expect(page.getByRole("button", { name: "Copy summary" })).toBeVisible();
});

test("two people join the voice call and hear each other; mute stops the sound; leaving ends the link", async () => {
  type V = { standupVoice: { received: () => Promise<Record<number, number>>; state: { links: Map<number, string> } } };
  const room = `r${Date.now()}`;
  await page.goto(`${base}?room=${room}&name=Alex`);
  const guest = await context.newPage();
  watch(guest);
  await guest.goto(`${base}?room=${room}&you=1&name=Theo`);
  await expect(page.locator(".seat")).toHaveCount(2);
  await expect(guest.locator(".seat")).toHaveCount(2);

  await page.getByRole("button", { name: "Join voice" }).click();
  await expect(page.locator(".call-line")).toHaveText("You are in the call. Nobody else is yet.");
  await expect(guest.locator(".call-line")).toHaveText("1 in the call. Join to talk with them.");
  await guest.getByRole("button", { name: "Join voice" }).click();
  await expect(page.locator(".call-line")).toHaveText("In the call with Theo.", { timeout: 15_000 });
  await expect(guest.locator(".call-line")).toHaveText("In the call with Alex.", { timeout: 15_000 });

  // Audio really arrives on both sides: the bytes received keep growing.
  const heard = (p: Page, from: number) => p.evaluate(async (f) => (await (window as unknown as V).standupVoice.received())[f] ?? 0, from);
  await expect.poll(() => heard(page, 1), { timeout: 10_000 }).toBeGreaterThan(2000);
  await expect.poll(() => heard(guest, 0), { timeout: 10_000 }).toBeGreaterThan(2000);
  // The browser's made-up microphone beeps, so each sees the other talking.
  await expect(page.locator(".seat.is-talking")).not.toHaveCount(0, { timeout: 10_000 });

  await guest.getByRole("button", { name: "Mute" }).click();
  await expect(page.locator('.seat[data-p="1"] .mic')).toHaveClass(/is-quiet/);
  await expect(guest.getByRole("button", { name: "Unmute" })).toHaveAttribute("aria-pressed", "true");

  await guest.getByRole("button", { name: "Leave voice" }).click();
  await expect(page.locator(".call-line")).toHaveText("You are in the call. Nobody else is yet.");
  expect(await page.evaluate(() => (window as unknown as V).standupVoice.state.links.size)).toBe(0);
  await guest.close();
});

test("not in a session: the two ways in, a refusal in Lobby's words, and past standups to copy", async () => {
  await page.goto(`${base}?as=none`);
  await expect(page.getByRole("heading", { name: "Stand up together" })).toBeVisible();
  await page.getByRole("button", { name: "Host a standup" }).click();
  await expect(page.locator(".problem")).toHaveText("Set a relay in settings first.");
  await expect(page.locator(".was-facts")).toHaveText("2 people · 6:12 · 1 raised");
  await page.getByRole("button", { name: "Clear" }).click();
  await expect(page.locator(".empty")).toBeVisible();
});

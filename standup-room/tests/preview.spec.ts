import { spawn, type ChildProcess } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { chromium, expect, test, type Browser, type BrowserContext, type Page } from "@playwright/test";

// The page in a plain browser, through dev/preview.mjs: dist/ with a stand-in for window.lobby that runs dist/host.js
// beside the page. Lobby itself runs only on macOS and its shared sessions need a relay, so this is where a whole
// standup is played, and where two tabs hold a real voice call with the browser's made-up microphone.
// CHROMIUM names another browser to launch.
const here = path.dirname(fileURLToPath(import.meta.url));
const PORT = Number(process.env.PREVIEW_PORT ?? 4398);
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

// What the page keeps out of sight until it is opened: the notes on the right, and one of their tabs.
const openNotes = async (p: Page, tab?: "Summary" | "Tasks") => {
  if (await p.locator(".open-notes").isVisible()) await p.locator(".open-notes").click();
  if (tab) await p.locator(`.seg [data-tab="${tab.toLowerCase()}"]`).click();
};
// The host turns transcription on with CC in the dock, and the notes open beside the call.
const notesOn = async (p: Page) => { await p.getByRole("button", { name: "Turn on transcription" }).click(); await openNotes(p); };
// The host lets in whoever waits at the door.
const letIn = async (host: Page) => {
  await host.locator(".door").click();
  await host.locator(".door-in").first().click();
  await expect(host.locator(".door")).toBeHidden();
};
const leaveStandup = async (p: Page) => { await p.getByRole("button", { name: "Leave", exact: true }).click(); };
// Holds the ask button, says the words into its own stream, and lets go.
const askAloud = async (p: Page, text: string) => {
  type H = { previewSpeech: { opened: number[]; hear(stream: number, text: string): boolean } };
  await expect(p.locator(".mute")).toHaveAttribute("aria-label", "Mute");
  await p.locator(".hold").dispatchEvent("pointerdown", { pointerId: 9 });
  await expect(p.locator(".hold-say span:visible")).toHaveText("Listening");
  await expect.poll(() => p.evaluate((t) => { const s = (window as unknown as H).previewSpeech; return s.opened.length > 0 && s.hear(s.opened[s.opened.length - 1]!, t); }, text), { timeout: 10_000 }).toBe(true);
  // (The made-up speech to text may add its own words for the made-up microphone's beeps.)
  await expect(p.locator(".asking-said")).toContainText(text);
  await p.waitForTimeout(600);   // a press under 0.3 seconds is a tap, which asks nothing
  await p.locator(".hold").dispatchEvent("pointerup", { pointerId: 9 });
};
// Holds the ask button while the words are heard on a given stream (the notes on, each voice has its own), and lets go.
const holdSay = async (p: Page, stream: number, text: string) => {
  type H = { previewSpeech: { deaf?: boolean; hear(stream: number, text: string): boolean } };
  // Only these words: the made-up microphone's beeps would add lines of their own.
  await p.evaluate(() => { (window as unknown as H).previewSpeech.deaf = true; });
  // (Long enough for the next piece of sound to arrive and close a line the beeps had half said.)
  await p.waitForTimeout(400);
  await p.locator(".hold").dispatchEvent("pointerdown", { pointerId: 7 });
  await expect(p.locator(".hold-say span:visible")).toHaveText("Listening");
  await p.evaluate(([s, t]) => (window as unknown as H).previewSpeech.hear(s as number, t as string), [stream, text]);
  await p.waitForTimeout(600);
  await p.locator(".hold").dispatchEvent("pointerup", { pointerId: 7 });
  await p.evaluate(() => { (window as unknown as H).previewSpeech.deaf = false; });
};
const linked = (p: Page, to: number) => expect(p.locator(`.seat[data-p="${to}"]`)).toHaveAttribute("data-link", "connected", { timeout: 15_000 });

test("the host brings their agents' standup, shares it, runs the turns, and the standup is kept", async () => {
  await page.goto(base);
  await expect(page.locator(".seat")).toHaveCount(5);
  await expect(page.locator(".sq")).toHaveCount(5);
  // Before the standup there is nothing to write: the squares only.
  await expect(page.locator(".spk")).toBeHidden();

  // Started, the squares are the queue: who is on, with their time, and who is next.
  await page.getByRole("button", { name: "Time and order" }).click();
  await page.getByRole("menuitemradio", { name: "60 seconds" }).click();
  await expect(page.getByRole("menuitemradio", { name: "60 seconds" })).toHaveAttribute("aria-checked", "true");
  await page.getByRole("button", { name: "Start standup" }).click();
  await expect(page.locator(".sq .tag-l")).toHaveText(["Now", "Next"]);
  await expect(page.locator(".seat.is-now .nm")).toHaveText("You");
  await expect(page.locator(".seat.is-now .sub")).toHaveText(/^0:5\d$/);
  await expect(page.locator(".seat:not(.is-now) .nm")).toHaveText(["Theo", "Priya", "Sam", "Jun"]);
  // Whoever speaks fills the left, everyone in a column on the right. Your update comes from Agent standup.
  await expect(page.locator(".stage")).toHaveClass(/is-running/);
  await expect(page.locator(".spk-name")).toHaveText("You");
  await expect(page.locator(".spk-body")).toHaveText("Your update from Agent standup shows here.");
  await page.getByRole("button", { name: "Fetch updates" }).click();
  await expect(page.locator(".spk-body")).toContainText("Moved the session bar into the page");
  await expect(page.getByRole("button", { name: "Fetch again" })).toBeVisible();
  await expect(page.locator('.seat[data-update="shared"]')).toHaveCount(5);
  // Crew radio's collision arrives as a task once the standup starts.
  await openNotes(page, "Tasks");
  await expect(page.locator(".thing.is-heads-up .thing-text")).toHaveText("Theo · passkeys and Priya · billing-fix are both working in src/auth/.");

  await page.getByRole("button", { name: "Finish my standup" }).click();
  await expect(page.locator(".seat.is-now .nm")).toHaveText("Theo");
  await expect(page.locator(".sq .tag-l")).toHaveText(["Now", "Next", "Done"]);
  // The left follows whoever speaks, with what they shared; only your own turn can fetch.
  await expect(page.locator(".spk-name")).toHaveText("Theo");
  await expect(page.locator(".spk-body")).toContainText("Passkey sign-in is in review.");
  await expect(page.locator(".fetch")).toBeHidden();
  // The made-up people hand over by themselves; the host can also move on for one of them.
  await page.getByRole("button", { name: "Pass to Priya" }).click();
  await expect(page.locator(".banner-text")).toHaveText(/Standup done in 0:\d\d/, { timeout: 15_000 });
  await expect(page.locator(".was-list .was")).toHaveCount(1);

  const tool = await page.evaluate(() => (window as unknown as { previewTools: Record<string, { execute: (i: unknown) => Promise<unknown> }> }).previewTools.list_standups!.execute({})) as { standups: { people: { name: string; update: string }[]; raised: { kind: string; from: string; to?: string }[] }[] };
  expect(tool.standups).toHaveLength(1);
  expect(tool.standups[0]!.people.map((x) => x.name)).toEqual(["Alex", "Theo", "Priya", "Sam", "Jun"]);
  expect(tool.standups[0]!.raised.map((x) => x.kind).sort()).toEqual(["blocker", "heads-up", "question"]);

  await page.getByRole("button", { name: "New standup" }).click();
  await expect(page.getByRole("button", { name: "Start standup" })).toBeVisible();
  await expect(page.locator(".banner")).toBeHidden();
  await expect(page.locator(".thing")).toHaveCount(0);
});

test("the host changes who is next by dragging a square or from the keyboard; ending the standup is beside starting it", async () => {
  await page.goto(`${base}?hold=60000`);
  await page.getByRole("button", { name: "Start standup" }).click();
  // Whoever speaks on the left; the order is changed in the column on the right.
  await expect(page.locator(".grid")).toBeVisible();
  await expect(page.locator(".spk-name")).toHaveText("You");
  const next = page.locator(".seat:not(.is-now) .nm");
  await expect(next).toHaveText(["Theo", "Priya", "Sam", "Jun"]);
  await expect(page.locator(".seat.is-now")).not.toHaveAttribute("draggable", "true");
  await page.locator('.seat[data-p="4"]').focus();
  await page.keyboard.press("Alt+ArrowLeft");
  await expect(next).toHaveText(["Theo", "Priya", "Jun", "Sam"]);
  await expect(page.locator('.seat[data-p="4"]')).toBeFocused();
  await page.dragAndDrop('.seat[data-p="3"]', '.seat[data-p="1"]', { targetPosition: { x: 10, y: 60 } });
  await expect(next).toHaveText(["Sam", "Theo", "Priya", "Jun"]);
  await page.getByRole("button", { name: "Finish my standup" }).click();
  await expect(page.locator(".seat.is-now .nm")).toHaveText("Sam");
  await expect(page.getByRole("button", { name: "Pass to Theo" })).toBeVisible();

  // Whoever speaks is marked and first in the column, and on the left.
  await expect(page.locator(".sq .nm").first()).toHaveText("Sam");
  await expect(page.locator(".spk-name")).toHaveText("Sam");

  await page.getByRole("button", { name: "End standup" }).click();
  await expect(page.locator(".banner-text")).toHaveText(/Standup done in/);
  await expect(page.getByRole("button", { name: "New standup" })).toBeVisible();
});

test("a blocker goes to Handoff notes and a question for you to your Ask-me desk, each on a click", async () => {
  await page.goto(base);
  await expect(page.locator(".insp")).toBeHidden();
  await openNotes(page, "Tasks");
  await expect(page.locator(".thing")).toHaveCount(2);
  await expect(page.locator('.seg [data-tab="tasks"]')).toHaveText("Tasks 2");
  await page.locator(".thing.is-blocker").getByRole("button", { name: "Save to Handoff notes" }).click();
  await expect(page.locator(".thing.is-blocker .thing-note")).toHaveText("Saved to Handoff notes, on Standup.");
  await page.locator(".thing.is-question").getByRole("button", { name: "Send to my Ask-me desk" }).click();
  await expect(page.locator(".thing.is-question .thing-note")).toHaveText("On your Ask-me desk.");
  expect((await calls(page)).filter((c) => c.app !== "crew-radio")).toEqual([
    { app: "handoff-notes", tool: "add_note", input: { project: "Standup", text: "The staging database is down, so the invoice test cannot run.", kind: "blocker", by: "Priya, in standup" } },
    { app: "ask-me-desk", tool: "ask_person", input: { project: "Standup", question: "Can the recovery flow reuse the email code screen?", by: "Theo, in standup", context: "Asked in Standup room." } },
  ]);

  // Adding a task, and taking it back.
  await expect(page.getByRole("button", { name: "Add", exact: true })).toBeDisabled();
  await page.getByRole("textbox", { name: "Add a task" }).fill("<b>Bring staging back</b>");
  await page.getByRole("button", { name: "Add", exact: true }).click();
  const mine = page.locator(".thing").nth(2);
  await expect(mine.locator(".thing-text")).toHaveText("<b>Bring staging back</b>");
  await expect(mine.locator(".thing-who")).toHaveText("Added by you");
  await mine.getByRole("button", { name: "Remove" }).click();
  await expect(page.locator(".thing")).toHaveCount(2);
});

test("without the other microapps, each button says what is missing and the standup still runs", async () => {
  await page.goto(`${base}?apps=none&hold=60000`);
  await page.getByRole("button", { name: "Start standup" }).click();
  await page.getByRole("button", { name: "Fetch updates" }).click();
  await expect(page.locator(".mine-note")).toHaveText("Couldn’t reach Agent standup: That microapp is not installed.");
  await openNotes(page, "Tasks");
  await page.locator(".thing.is-blocker").getByRole("button", { name: "Save to Handoff notes" }).click();
  await expect(page.locator(".thing.is-blocker .thing-note")).toHaveText("Couldn’t reach Handoff notes: That microapp is not installed.");
  await expect(page.locator(".seat.is-now .nm")).toHaveText("You");
  await expect(page.locator(".thing.is-heads-up")).toHaveCount(0);
});

test("a guest sees the host's standup, speaks on their turn, and cannot run it", async () => {
  await page.goto(`${base}?as=guest&hold=600`);
  await expect(page.locator(".seat")).toHaveCount(5);
  await expect(page.locator(".su")).toBeHidden();
  await expect(page.locator(".su-split")).toBeHidden();
  await expect(page.getByRole("button", { name: "Copy meeting link" })).toBeHidden();
  // The made-up host starts once this person is in; their turn comes third.
  await expect(page.locator(".seat.is-now.is-me")).toHaveCount(1, { timeout: 15_000 });
  await expect(page.locator(".spk-name")).toHaveText("You");
  await page.getByRole("button", { name: "Fetch updates" }).click();
  await expect(page.locator(".spk-body")).toContainText("Moved the session bar into the page");
  await expect(page.locator(".seat[draggable=true]")).toHaveCount(0);
  await expect(page.locator(".turn")).toHaveText("Finish my standup");
  await expect(page.locator(".su")).toBeHidden();
  await page.getByRole("button", { name: "Finish my standup" }).click();
  await expect(page.locator(".turn")).toBeHidden();
  await expect(page.locator(".banner-text")).toHaveText(/Standup done/, { timeout: 15_000 });
  await expect(page.locator(".su")).toBeHidden();
  // The summary is the host's agent's to write: a guest reads it, and until there is one is told so.
  await page.getByRole("button", { name: "Summary", exact: true }).first().click();
  await expect(page.locator(".sum-state")).toHaveText("The summary fills in as the meeting goes.");
  await expect(page.locator(".sum")).toBeEmpty();
  // The way out leaves at once, with nothing to confirm.
  await page.getByRole("button", { name: "Leave", exact: true }).click();
  await expect(page.getByRole("menuitem")).toHaveCount(0);
  await expect(page.locator("main.start:not(.waiting)")).toBeVisible();
});

test("two people in a standup are in its call and hear each other, with nothing to join; mute stops the sound; leaving ends the link", async () => {
  type V = { standupVoice: { received: () => Promise<Record<number, number>>; state: { links: Map<number, string> } } };
  const room = `r${Date.now()}`;
  await page.goto(`${base}?room=${room}&name=Alex`);
  const guest = await context.newPage();
  watch(guest);
  await guest.goto(`${base}?room=${room}&you=1&name=Theo`);
  // The guest waits at the door, with nothing of the standup, until the host lets them in.
  await expect(guest.getByRole("heading", { name: "Waiting to be let in" })).toBeVisible();
  await expect(guest.locator(".app")).toBeHidden();
  await expect(page.locator(".seat")).toHaveCount(1);
  await expect(page.locator(".door")).toHaveAttribute("aria-label", "Theo is at the door");
  await letIn(page);
  await expect(page.locator(".seat")).toHaveCount(2);
  await expect(guest.locator(".seat")).toHaveCount(2);

  // Coming in is being in the call, unmuted: there is no button to join it.
  await expect(page.getByRole("button", { name: "Join voice" })).toHaveCount(0);
  await expect(page.locator('.seat[data-p="0"]')).toHaveAttribute("data-voice", "on");
  await expect(page.getByRole("button", { name: "Mute", exact: true })).toHaveAttribute("aria-pressed", "false");
  await linked(page, 1);
  await linked(guest, 0);
  await expect(page.locator(".call-note")).toBeEmpty();

  // Audio really arrives on both sides: the bytes received keep growing.
  const heard = (p: Page, from: number) => p.evaluate(async (f) => (await (window as unknown as V).standupVoice.received())[f] ?? 0, from);
  await expect.poll(() => heard(page, 1), { timeout: 10_000 }).toBeGreaterThan(2000);
  await expect.poll(() => heard(guest, 0), { timeout: 10_000 }).toBeGreaterThan(2000);
  // The browser's made-up microphone beeps, so each sees the other talking.
  // Looked for on every frame: each beep is so short that a check a second apart can miss them all.
  await page.waitForFunction(() => document.querySelector(".seat.is-talking") !== null, undefined, { polling: "raf", timeout: 10_000 });

  // Another microphone, picked beside the mute button: the other side keeps hearing.
  await guest.getByRole("button", { name: "Choose a microphone" }).click();
  const mics = guest.locator(".mic-menu [role=menuitemradio]");
  await expect(mics.first()).toBeVisible();
  await expect(guest.locator('.mic-menu [aria-checked="true"]')).toHaveCount(1);
  await guest.locator('.mic-menu [aria-checked="false"]').first().click();
  await expect(guest.locator(".toast")).toHaveText(/^Using /);
  const before = await heard(page, 1);
  await expect.poll(() => heard(page, 1), { timeout: 10_000 }).toBeGreaterThan(before + 2000);

  // The host shows their screen: the guest sees the picture itself, beside the host's square's place.
  await page.getByRole("button", { name: "Show your screen" }).click();
  await expect(page.getByRole("button", { name: "Stop showing your screen" })).toHaveAttribute("aria-pressed", "true");
  const sees = (p: Page, who: number) => p.evaluate((w) => document.querySelector<HTMLVideoElement>(`.shot[data-p="${w}"] video`)?.videoWidth ?? 0, who);
  await expect.poll(() => sees(guest, 0), { timeout: 10_000 }).toBeGreaterThan(0);
  await expect(guest.locator('.grid .seat[data-p="0"]')).toHaveCount(0);
  await page.getByRole("button", { name: "Stop showing your screen" }).click();
  await expect(guest.locator(".shot")).toHaveCount(0);
  await expect(guest.locator('.grid .seat[data-p="0"]')).toHaveCount(1);

  await guest.getByRole("button", { name: "Mute", exact: true }).click();
  await expect(page.locator('.seat[data-p="1"]')).toHaveAttribute("data-voice", "quiet");
  await expect(page.locator('.seat[data-p="1"] .mk[title="Muted"]')).toBeVisible();
  await expect(guest.getByRole("button", { name: "Unmute" })).toHaveAttribute("aria-pressed", "true");

  await leaveStandup(guest);
  await expect(guest.getByRole("heading", { name: "Standup room" })).toBeVisible();
  await expect(page.locator(".seat")).toHaveCount(1);
  expect(await page.evaluate(() => (window as unknown as V).standupVoice.state.links.size)).toBe(0);
  await guest.close();
});

test("someone showing their screen takes the left, as big as it fits, with everyone else beside it", async () => {
  await page.setViewportSize({ width: 1400, height: 800 });
  await page.goto(`${base}?screens=1,2&heard=no`);
  await expect(page.locator('.seat[data-p="0"]')).toHaveAttribute("data-voice", "on");
  // Theo and Priya show theirs: two pictures that move, and the other three people as squares beside them.
  await expect(page.locator(".shot")).toHaveCount(2);
  await expect.poll(() => page.evaluate(() => [...document.querySelectorAll<HTMLVideoElement>(".shot video")].map((v) => v.videoWidth > 0)), { timeout: 10_000 }).toEqual([true, true]);
  await expect(page.locator(".shot .nm")).toHaveText(["Theo", "Priya"]);
  await expect(page.locator(".grid .seat")).toHaveCount(3);
  const box = async (sel: string) => (await page.locator(sel).boundingBox())!;
  const shots = await box(".screens"), grid = await box(".grid");
  expect(shots.x + shots.width).toBeLessThanOrEqual(grid.x);
  // The squares are no taller than the screens.
  expect(grid.height).toBeLessThanOrEqual(shots.height + 1);
  // A click on a screen fills the middle with it alone; another puts it back.
  await page.locator('.shot[data-p="1"]').click();
  await expect(page.locator(".shot")).toHaveCount(1);
  await expect(page.locator(".grid")).toBeHidden();
  await page.locator('.shot[data-p="1"]').click();
  await expect(page.locator(".shot")).toHaveCount(2);
  await expect(page.locator(".grid .seat")).toHaveCount(3);
  await page.screenshot({ path: "test-results/screens.png" });

  // Your own screen joins them; showing it again stops it.
  await page.getByRole("button", { name: "Show your screen" }).click();
  await expect(page.locator(".shot")).toHaveCount(3);
  await expect(page.locator('.shot[data-p="0"] .nm')).toHaveText("You");
  await page.getByRole("button", { name: "Stop showing your screen" }).click();
  await expect(page.locator(".shot")).toHaveCount(2);

  // Lobby refuses a screen to a microapp today: nothing is said, and nothing changes.
  await page.goto(`${base}?display=blocked&heard=no`);
  await expect(page.locator('.seat[data-p="0"]')).toHaveAttribute("data-voice", "on");
  await page.getByRole("button", { name: "Show your screen" }).click();
  await expect(page.locator(".shot")).toHaveCount(0);
  await expect(page.locator(".toast")).toBeHidden();
});

test("transcription is off until the host turns it on with CC; then the host's page writes down each voice, a stream a person", async () => {
  type S = { previewSpeech: { opened: number[]; closed: number[]; terms: string[]; samples: Record<number, number>; off(): void } };
  const speech = (p: Page) => p.evaluate(() => { const s = (window as unknown as S).previewSpeech; return { opened: s.opened, closed: s.closed, terms: s.terms, samples: s.samples }; });
  const room = `r${Date.now()}`;
  await page.goto(`${base}?room=${room}&name=Alex`);
  const guest = await context.newPage();
  watch(guest);
  await guest.goto(`${base}?room=${room}&you=1&name=Theo`);
  await letIn(page);
  await expect(page.locator(".seat")).toHaveCount(2);

  // In the call with transcription off: nothing is written down, and both are told the same.
  await linked(page, 1);
  await page.waitForTimeout(1500);
  expect((await speech(page)).opened).toEqual([]);
  await expect(page.locator(".noting")).toBeHidden();
  await openNotes(page);
  await openNotes(guest);
  await expect(page.locator(".blank-text")).toHaveText("Transcription is off. Turn it on with CC in the dock.");
  await expect(guest.locator(".blank-text")).toHaveText("Transcription is off. Alex can turn it on.");
  await expect(guest.locator(".cc")).toBeHidden();

  // The host turns it on: each voice in the call is written down on the host's Mac, a stream a person, with the
  // names here as the words to spell right. The guest's Mac opens none.
  await page.getByRole("button", { name: "Turn on transcription" }).click();
  await expect(page.locator(".cc")).toHaveAttribute("aria-pressed", "true");
  await expect(page.locator(".noting")).toHaveText("Lobby is taking notes");
  await expect(guest.locator(".noting")).toBeVisible();
  await expect.poll(async () => (await speech(page)).opened, { timeout: 10_000 }).toEqual([1, 2]);
  await expect(page.locator('.feed .line[data-p="0"]').first()).toHaveText(/You\s*I heard a whole second of sound\./, { timeout: 10_000 });
  expect((await speech(page)).terms).toEqual(expect.arrayContaining(["Lobby", "Alex", "Theo"]));
  await expect(page.locator('.feed .line[data-p="1"]').first()).toBeVisible({ timeout: 15_000 });
  await expect(page.locator(".feed .line", { hasText: "Theo" }).first()).toBeVisible();
  await expect(guest.locator(".feed .line", { hasText: "Alex" }).first()).toBeVisible();
  await expect(guest.locator('.feed .line[data-p="1"]').first()).toBeVisible();
  expect((await speech(guest)).opened).toEqual([]);
  // The audio is 16 kHz, as it is spoken: about a second's samples a second for each voice.
  const before = (await speech(page)).samples;
  await page.waitForTimeout(2000);
  const after = (await speech(page)).samples;
  for (const s of [1, 2]) { expect(after[s]! - before[s]!).toBeGreaterThan(24_000); expect(after[s]! - before[s]!).toBeLessThan(40_000); }

  // The guest leaves: their stream closes. The host turns transcription off: nothing is listening any more.
  await leaveStandup(guest);
  await expect.poll(async () => (await speech(page)).closed).toEqual([2]);
  await expect(page.locator(".noting")).toBeVisible();
  await page.getByRole("button", { name: "Turn off transcription" }).click();
  await expect.poll(async () => (await speech(page)).closed).toEqual([2, 1]);
  await expect(page.locator(".noting")).toBeHidden();
  await expect(page.locator('.seat[data-p="0"]')).toHaveAttribute("data-voice", "on");
  await guest.close();
});

test("a question asked aloud is answered aloud: a word at once, then the answer, into the call, and it stops when told", async () => {
  type S = { previewSpeech: { opened: number[]; said: string[]; hushes: number; hear(stream: number, text: string): boolean } };
  type K = { standupSpeaker: { talking: boolean }; standupVoice: { mix?: MediaStreamAudioDestinationNode; links: Map<number, { pc: RTCPeerConnection }> } };
  const said = (p: Page) => p.evaluate(() => (window as unknown as S).previewSpeech.said);
  const room = `r${Date.now()}`;
  await page.goto(`${base}?room=${room}&name=Alex`);
  const guest = await context.newPage();
  watch(guest);
  await guest.goto(`${base}?room=${room}&you=1&name=Theo`);
  await letIn(page);
  await linked(page, 1);
  await notesOn(page);
  await expect.poll(() => page.evaluate(() => (window as unknown as S).previewSpeech.opened.length), { timeout: 10_000 }).toBe(2);
  await expect(page.locator(".model")).toBeHidden();

  // Asked aloud: the host's page says a few words about the kind of question at once, then the agent's answer.
  await holdSay(page, 1, "who is blocked today?");
  await expect.poll(() => said(page)).toHaveLength(1);
  expect((await said(page))[0]).toMatch(/^(Looking at what’s in the way|Checking the blockers|Let me pull up what’s stuck|Let me check for blockers|Checking what’s been raised)\.$/);
  await expect.poll(() => said(page), { timeout: 10_000 }).toHaveLength(2);
  expect((await said(page))[1]).toMatch(/^Priya is blocked on the staging database/);
  await expect.poll(() => page.evaluate(() => (window as unknown as K).standupSpeaker.talking)).toBe(true);
  // The others are sent the host's microphone and its voice as one track; only the host's page asks Lobby to speak.
  expect(await page.evaluate(() => {
    const v = (window as unknown as K).standupVoice;
    const sent = [...v.links.values()][0]!.pc.getSenders().find((s) => s.track?.kind === "audio")?.track?.id;
    return sent !== undefined && sent === v.mix?.stream.getAudioTracks()[0]?.id;
  })).toBe(true);
  expect(await said(guest)).toEqual([]);

  // Told to stop while it talks: it stops, and says only that it has.
  // (The answer's sound runs six seconds; it is quiet again within two.)
  await holdSay(page, 1, "stop.");
  await expect.poll(() => said(page)).toHaveLength(3);
  expect((await said(page))[2]).toBe("Okay.");
  await expect.poll(() => page.evaluate(() => (window as unknown as K).standupSpeaker.talking), { timeout: 2_000 }).toBe(false);

  // A tap with nothing said asks nothing, and opens nothing.
  await page.locator(".hold").click();
  expect(await said(page)).toHaveLength(3);
  // Whoever holds the button, everyone sees who is asking.
  await page.locator(".hold").dispatchEvent("pointerdown", { pointerId: 3 });
  await expect(guest.locator(".asking-who")).toHaveText("Alex is asking");
  await page.waitForTimeout(400);
  await page.locator(".hold").dispatchEvent("pointerup", { pointerId: 3 });
  await guest.close();
});

test("holding the button asks aloud with no name, and only once it is let go", async () => {
  type S = { previewSpeech: { opened: number[]; closed: number[]; said: string[]; hear(stream: number, text: string): boolean } };
  const said = () => page.evaluate(() => (window as unknown as S).previewSpeech.said);
  await page.goto(`${base}?room=r${Date.now()}&name=Alex`);
  await expect(page.locator('.seat[data-p="0"]')).toHaveAttribute("data-voice", "on");
  const hold = page.locator(".hold");
  const streams = () => page.evaluate(() => { const s = (window as unknown as S).previewSpeech; return { opened: s.opened.length, closed: s.closed.length }; });
  // With the notes off, the host's Mac writes down only whoever holds the button, and only while they hold it.
  await expect(page.locator(".hold-say span:visible")).toHaveText("Hold to ask agent");
  await expect(page.locator(".noting")).toBeHidden();
  expect(await streams()).toEqual({ opened: 0, closed: 0 });
  await hold.dispatchEvent("pointerdown", { pointerId: 1 });
  await expect(page.locator(".hold-say span:visible")).toHaveText("Listening");
  await expect.poll(streams, { timeout: 10_000 }).toEqual({ opened: 1, closed: 0 });
  await page.evaluate(() => (window as unknown as S).previewSpeech.hear(1, "is staging back"));
  await expect(page.locator(".asking-who")).toHaveText("You’re asking");
  await expect(page.locator(".asking-said")).toHaveText("is staging back");
  await page.waitForTimeout(400);
  await hold.dispatchEvent("pointerup", { pointerId: 1 });
  await expect.poll(streams, { timeout: 5_000 }).toEqual({ opened: 1, closed: 1 });
  // Let go, the question becomes a small bubble, and the agent's answer takes the words' place.
  await expect(page.locator(".asking-who")).toBeHidden();
  await expect(page.locator(".asking-q")).toHaveText("You: is staging back");
  await expect(page.locator(".asking-said")).toHaveText(/^Priya is blocked on the staging database/, { timeout: 10_000 });
  // It is answered aloud, and nothing was kept as said: the question and its answer are all the transcript holds.
  await expect.poll(said, { timeout: 10_000 }).toHaveLength(2);
  await expect(page.locator(".noting")).toBeHidden();
  await openNotes(page);
  await expect(page.locator(".feed .answer")).toHaveCount(1);
  await expect(page.locator(".feed .line")).toHaveCount(0);
  await page.evaluate(() => { (window as unknown as S).previewSpeech.said.length = 0; });

  // With transcription on it is the same button, and what is said is kept.
  await page.getByRole("button", { name: "Turn on transcription" }).click();
  await expect.poll(() => page.evaluate(() => (window as unknown as S).previewSpeech.opened.length), { timeout: 10_000 }).toBe(2);
  await expect(page.locator(".hold-say span:visible")).toHaveText("Hold to ask agent");

  await hold.dispatchEvent("pointerdown", { pointerId: 1 });
  await expect(page.locator(".hold-say span:visible")).toHaveText("Listening");
  // The gradient says who is asking; their words come under it as they are written down.
  await expect(page.locator(".asking-who")).toHaveText("You’re asking");
  await expect(page.locator(".asking-said")).toBeHidden();
  await page.evaluate(() => (window as unknown as S).previewSpeech.hear(2, "who is blocked today"));
  await expect(page.locator(".asking-said")).toHaveText("who is blocked today");
  // Beside it, four bars move with the microphone (the browser's made-up one beeps).
  await expect(page.locator(".eq i")).toHaveCount(4);
  const loudest = await page.evaluate(() => new Promise<number>((done) => {
    let most = 0;
    const end = Date.now() + 3000;
    const look = () => {
      for (const b of document.querySelectorAll<HTMLElement>(".eq i")) most = Math.max(most, parseFloat(b.style.getPropertyValue("--l")) || 0);
      if (Date.now() < end) requestAnimationFrame(look); else done(most);
    };
    look();
  }));
  expect(loudest).toBeGreaterThan(0.05);
  expect(await said()).toEqual([]);
  await hold.dispatchEvent("pointerup", { pointerId: 1 });
  await expect(page.locator(".hold-say span:visible")).toHaveText("Hold to ask agent");
  await expect.poll(said, { timeout: 5_000 }).toHaveLength(1);
  expect((await said())[0]).toMatch(/^(Looking at what’s in the way|Checking the blockers|Let me pull up what’s stuck|Let me check for blockers|Checking what’s been raised)\.$/);
  // (The made-up speech to text adds its own line for each second of the made-up microphone's beeps.)
  await expect(page.locator(".answer-q").last()).toHaveText(/^who is blocked today/);
  await expect.poll(said, { timeout: 10_000 }).toHaveLength(2);
  // Space does the same from anywhere on the page.
  await page.locator(".stage").click({ position: { x: 5, y: 5 } });
  await page.keyboard.down("Space");
  await expect(page.locator(".hold-say span:visible")).toHaveText("Listening");
  await page.waitForTimeout(400);
  await page.keyboard.up("Space");
  await expect(page.locator(".hold-say span:visible")).toHaveText("Hold to ask agent");
});

test("with no voice on this Mac the note taker answers in text, and the host can fetch the voice", async () => {
  type S = { previewSpeech: { opened: number[]; said: string[]; hear(stream: number, text: string): boolean } };
  await page.goto(`${base}?room=r${Date.now()}&name=Alex&voice=missing`);
  await notesOn(page);
  await expect.poll(() => page.evaluate(() => (window as unknown as S).previewSpeech.opened.length), { timeout: 10_000 }).toBe(1);
  const get = page.getByRole("button", { name: "Download Agent voice" });
  await expect(get).toBeVisible();
  await expect(page.locator(".notes-line")).toHaveText("To answer aloud, it needs Agent voice, a one-time download on this Mac.");
  await holdSay(page, 1, "who is blocked today?");
  await expect(page.locator(".answer-text").last()).toContainText("Priya is blocked", { timeout: 10_000 });
  expect(await page.evaluate(() => (window as unknown as S).previewSpeech.said)).toEqual([]);
  await get.click();
  await expect(page.locator(".model")).toBeHidden({ timeout: 5_000 });
  await expect(page.locator(".notes-line")).toBeHidden();
  await holdSay(page, 1, "are you there?");
  await expect.poll(() => page.evaluate(() => (window as unknown as S).previewSpeech.said)).toEqual(["I’m here."]);
});

test("the host is told what speech to text lacks: the model once, its switch, or a Lobby without it; a guest is not", async () => {
  const model = page.getByRole("button", { name: "Download Speech to text" });
  await page.goto(`${base}?room=m${Date.now()}&name=Alex&speech=missing`);
  await openNotes(page);
  await expect(model).toBeHidden();
  await page.getByRole("button", { name: "Turn on transcription" }).click();
  await expect(page.locator(".notes-line")).toHaveText("Transcription needs Speech to text, a one-time download on this Mac.");
  await expect(page.locator(".noting")).toBeHidden();
  await model.click();
  await expect(page.locator(".noting")).toBeVisible();
  await expect(model).toBeHidden();
  await expect(page.locator(".notes-line")).toBeHidden();

  // The switch goes off while it listens: the stream closes, and the host gets the way to turn it back on.
  await page.evaluate(() => (window as unknown as { previewSpeech: { off(): void } }).previewSpeech.off());
  await expect(page.locator(".noting")).toBeHidden();
  const turnOn = page.getByRole("button", { name: "Turn on speech to text" });
  await expect(turnOn).toBeVisible();
  await turnOn.click();
  await expect(page.locator(".noting")).toBeVisible();

  await page.goto(`${base}?room=n${Date.now()}&name=Alex&speech=none`);
  await notesOn(page);
  await expect(page.locator(".notes-line")).toHaveText("Transcription needs a Mac with Apple silicon and macOS 15 or later.");
  await expect(model).toBeHidden();

  await page.goto(`${base}?as=guest&speech=missing`);
  await expect(page.getByRole("button", { name: "Mute", exact: true })).toBeVisible();
  await openNotes(page);
  await expect(model).toBeHidden();
  await expect(page.locator(".notes-line")).toBeHidden();
  await expect(page.locator(".cc")).toBeHidden();
});

test("not in a session: the two ways in, a refusal in Lobby's words, and past standups by name and date", async () => {
  await page.goto(`${base}?as=none`);
  await expect(page.getByRole("heading", { name: "Standup room" })).toBeVisible();
  await expect(page.locator(".app")).toBeHidden();
  await expect(page.locator(".lead:visible")).toHaveText("Team meeting with AI voice and notes.");
  await expect(page.getByRole("switch")).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Join with an invitation" })).toBeVisible();
  await page.getByRole("button", { name: "Host a standup" }).click();
  await expect(page.locator(".problem")).toHaveText("Set a relay in settings first.");
  // Past is the only list.
  await expect(page.locator('.seg.lists button')).toHaveText("Past");
  await expect(page.locator(".was-list .was-name")).toHaveText("Daily meeting");
  await expect(page.locator(".was-list .was-when")).toBeVisible();
  await expect(page.getByRole("button", { name: "Clear" })).toHaveCount(0);
});

test("the note taker shows what was said and answers a question asked by holding the button, and one typed after it follows on", async () => {
  type T = { previewTasks: { kind: string; taskId: string; keep?: boolean; project?: string; after?: string; prompt: string; data: string }[] };
  await page.goto(base);
  await expect(page.locator(".noting")).toHaveText("Lobby is taking notes");
  // Nothing is on the right until someone opens it; a question asked just now is answered over the stage.
  await expect(page.locator(".insp")).toBeHidden();
  await expect(page.locator(".asking-q")).toHaveText("Theo: what is blocking us right now?", { timeout: 10_000 });
  await expect(page.locator(".asking-said")).toHaveText(/^Priya is blocked/, { timeout: 10_000 });
  // Opening the notes leaves it over the stage; the question and answer are in the transcript too.
  await openNotes(page);
  await expect(page.locator(".asking-q")).toBeVisible();
  // Five lines were said; a person's name shows once for the lines they said in a row, and no half-said line stays.
  await expect(page.locator(".feed .line")).toHaveCount(5);
  await expect(page.locator(".feed .line.is-more")).toHaveCount(2);
  await expect(page.locator(".feed .line.is-live")).toHaveCount(0);
  await expect(page.locator(".feed .line").last()).toHaveText(/Theo\s*what is blocking us right now\?/);
  const first = page.locator(".feed .answer").first();
  await expect(first.locator(".answer-head")).toHaveText("Theo asked");
  await expect(first.locator(".answer-by")).toHaveText("Agent");
  await expect(first.locator(".answer-q")).toHaveText("what is blocking us right now?");
  await expect(first.locator(".answer-text")).toHaveText(/^Priya is blocked on the staging database: it is down.*email code screen\.$/, { timeout: 10_000 });
  await expect(first.getByRole("button", { name: "Stop" })).toBeHidden();
  // Asking by typing, at the foot of the transcript.
  await page.getByRole("textbox", { name: "Ask agent" }).fill("who is blocked?");
  await page.getByRole("button", { name: "Send" }).click();
  const typed = page.locator(".feed .answer").last();
  await expect(typed.locator(".answer-head")).toHaveText("You asked");
  await expect(typed.locator(".answer-q")).toHaveText("who is blocked?");
  await expect(typed.locator(".answer-text")).toHaveText(/^Priya is blocked/, { timeout: 10_000 });
  await expect(typed.locator(".typing")).toBeHidden();

  // The questions are one task and its follow-up; the summary, written on its own, is a task apart.
  const tasks = await page.evaluate(() => (window as unknown as T).previewTasks);
  const asked = tasks.filter((t) => t.data.includes("Question from"));
  expect(asked.map((t) => [t.kind, t.keep ?? null, t.project ?? null])).toEqual([["run", true, null], ["followUp", null, null]]);
  expect(asked[1]!.after).toBe(asked[0]!.taskId);
  expect(asked[0]!.data).toContain("Question from Theo, asked aloud:\nwhat is blocking us right now?");
  expect(tasks.filter((t) => !asked.includes(t)).map((t) => t.kind)).toContain("run");
  await expect(page.getByRole("button", { name: "Copy transcript" })).toBeVisible();
});

test("holding the button asks the host's agent, and the next question follows on from the last", async () => {
  type T = { previewTasks: { kind: string; taskId: string; keep?: boolean; project?: string; after?: string; data: string }[] };
  await page.goto(`${base}?heard=no`);
  await askAloud(page, "what is left");
  // Nothing opens for the answer: it is said aloud, and the orb turns until it is done.
  await expect(page.locator(".pop")).toHaveCount(0);
  await expect(page.locator(".hold")).toHaveAttribute("data-s", "thinking", { timeout: 10_000 });
  await expect(page.locator(".hold")).toHaveAttribute("data-s", "idle", { timeout: 10_000 });
  await askAloud(page, "who goes after Theo");
  await openNotes(page);
  await expect(page.locator(".feed .answer")).toHaveCount(2, { timeout: 10_000 });
  await expect(page.locator(".feed .answer").nth(1).locator(".answer-text")).toHaveText(/email code screen\.$/, { timeout: 10_000 });
  const asked = (await page.evaluate(() => (window as unknown as T).previewTasks)).filter((t) => t.data.includes("Question from"));
  expect(asked.map((t) => [t.kind, t.keep ?? null, t.project ?? null])).toEqual([["run", true, null], ["followUp", null, null]]);
  expect(asked[1]!.after).toBe(asked[0]!.taskId);
});

test("a guest with transcription off sees why; with the agent's switch off, a question asked aloud shows why", async () => {
  await page.goto(`${base}?as=guest&heard=no&agent=off`);
  await expect(page.locator(".seat")).toHaveCount(5);
  await expect(page.locator(".noting")).toBeHidden();
  await openNotes(page);
  await expect(page.locator(".blank-text")).toHaveText("Transcription is off. Maya can turn it on.");
  await expect(page.locator(".feed")).toBeHidden();
  await expect(page.getByRole("button", { name: "Copy transcript" })).toBeHidden();
  await page.goto(`${base}?heard=no&agent=off`);
  await askAloud(page, "what is left");
  await openNotes(page);
  await expect(page.locator(".feed .answer .answer-status")).toHaveText(/./, { timeout: 15_000 });
  await expect(page.locator(".feed .answer .answer-status")).toHaveText("Turn on “Read files with your agent” for Standup room in settings.");
  await expect(page.locator(".toast")).toHaveText("Turn on “Read files with your agent” for Standup room in settings.");
});

test("the summary is written on its own as the meeting goes, and is kept with the standup for agents to read", async () => {
  type W = { previewTools: Record<string, { execute: (input: unknown) => Promise<{ standups: { summary?: string; has_transcript: boolean; transcript?: string; note_taker?: { asked_by: string; asked: string; answer: string }[] }[] }> }> };
  await page.goto(`${base}?hold=200`);
  await expect(page.locator(".feed .answer .answer-text")).toHaveText(/email code screen\.$/, { timeout: 10_000 });
  await page.getByRole("button", { name: "Start standup" }).click();
  await page.getByRole("button", { name: "Finish my standup" }).click();
  await expect(page.locator(".banner-text")).toHaveText(/Standup done/, { timeout: 15_000 });
  // Nobody asks for it: the agent's summary is there, under the day and how long the standup took.
  await page.getByRole("button", { name: "Summary", exact: true }).first().click();
  await expect(page.locator(".sum .sum-day")).toHaveText(/^Standup, .+ \(\d+:\d\d\)$/, { timeout: 10_000 });
  await expect(page.locator(".sum .sum-head").first()).toHaveText("Action items");
  await expect(page.locator(".sum")).toContainText("Theo: Ask Maya about the email code screen.");
  await expect(page.getByRole("button", { name: "Write the notes" })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Copy summary" })).toBeVisible();
  const kept = () => page.evaluate(async () => (await (window as unknown as W).previewTools.list_standups!.execute({})).standups[0]);
  await expect.poll(async () => (await kept())?.summary ?? "", { timeout: 10_000 }).toContain("Action items");
  // What the note taker was asked is kept with it.
  expect((await kept())?.note_taker?.map((n) => [n.asked_by, n.asked])).toEqual([["Theo", "what is blocking us right now?"]]);
  // So is what was said. An agent gets it only when it asks: it is long.
  expect((await kept())?.has_transcript).toBe(true);
  expect((await kept())?.transcript).toBeUndefined();
  const words = (await page.evaluate(async () => (await (window as unknown as W).previewTools.list_standups!.execute({ transcript: true })).standups[0]))?.transcript ?? "";
  expect(words).toMatch(/^Theo: Passkey sign-in is in review\./);
  expect(words).toContain("\n\nPriya: ");
  expect(words).not.toMatch(/\n\nTheo: [^\n]*\n\nTheo: /);
});

test("standups are kept in Lobby alone until the person picks a folder; then each is three files there, and the list reads the folder too", async () => {
  type F = { previewFiles: Map<string, string> };
  const files = () => page.evaluate(() => [...(window as unknown as F).previewFiles.keys()].sort());
  const file = (path: string) => page.evaluate((p) => (window as unknown as F).previewFiles.get(p) ?? "", path);
  // A Lobby from before folders: nothing is offered, and the list is as it was.
  await page.goto(`${base}?as=none&folder=no`);
  await expect(page.locator(".was-list .was")).toHaveCount(1);
  await expect(page.locator(".keep")).toBeHidden();
  await expect(page.locator(".kept")).toBeHidden();

  // No folder yet: the person is told what that means, and picks one. What Lobby kept so far goes into it.
  await page.goto(`${base}?as=none`);
  await expect(page.locator(".keep-text")).toHaveText("Save your standups to a folder so nothing gets deleted.");
  // Its own section, above the list.
  expect(await page.evaluate(() => document.querySelector(".keep")!.getBoundingClientRect().bottom <= document.querySelector(".past")!.getBoundingClientRect().top)).toBe(true);
  expect(await files()).toEqual([]);
  await page.getByRole("button", { name: "Choose folder" }).click();
  // Picked, the offer goes; a small line under the list says where they are saved, with Change.
  await expect(page.locator(".keep")).toBeHidden();
  await expect(page.locator(".kept-text")).toHaveText("Standups are saved to “Standups”.");
  await expect(page.getByRole("button", { name: "Change" })).toBeVisible();
  expect(await page.evaluate(() => document.querySelector(".kept")!.getBoundingClientRect().top >= document.querySelector(".was-list")!.getBoundingClientRect().bottom)).toBe(true);
  await expect.poll(files).toHaveLength(3);
  const dir = (await files())[0]!.split("/")[0]!;
  expect(dir).toMatch(/^\d{4}-\d{2}-\d{2} \d{2}\.\d{2} Daily meeting$/);
  expect(await files()).toEqual([`${dir}/summary.md`, `${dir}/tasks.md`, `${dir}/transcript.md`]);
  expect(await file(`${dir}/summary.md`)).toMatch(/^# Daily meeting\n.+ \(6:12\)\n\n## Updates\n\n\*\*Maya\*\* \(1:20\)\nShipped the invoice export\./);
  expect(await file(`${dir}/tasks.md`)).toContain("- [ ] Blocker, Theo: Waiting on the staging database.");
  expect(await file(`${dir}/transcript.md`)).toContain("Transcription was off.");
  // Saved, it is still one row: the folder's copy is the same standup.
  await expect(page.locator(".was-list .was")).toHaveCount(1);

  // A folder picked before, holding a standup Lobby no longer keeps: it is listed with Lobby's own, newest first.
  await page.goto(`${base}?as=none&folder=picked`);
  await expect(page.locator(".kept-text")).toHaveText("Standups are saved to “Standups”.");
  await expect(page.locator(".keep")).toBeHidden();
  await expect(page.locator(".was-list .was")).toHaveCount(2);
  await expect(page.locator(".was-list .was-when").last()).toHaveText(/Nov 3/);
});

test("choosing a folder writes only what it lacks, two standups in a minute keep a folder each, and what Lobby let go is still listed", async () => {
  type W = { previewFiles: Map<string, string>; lobby: { state: { get: (k: string) => Promise<unknown>; set: (k: string, v: unknown) => Promise<void> } } };
  const files = () => page.evaluate(() => [...(window as unknown as W).previewFiles.keys()].map((p) => p.split("/")[0]!).filter((d, i, all) => all.indexOf(d) === i).sort());
  await page.goto(`${base}?as=none`);
  // A second standup, kept in the same minute as the first.
  await page.evaluate(async () => {
    const { state } = (window as unknown as W).lobby;
    const [one] = await state.get("past") as Record<string, unknown>[];
    await state.set("past", [one, { ...one, id: "a-2", items: [] }]);
  });
  await page.getByRole("button", { name: "Choose folder" }).click();
  await expect.poll(files).toHaveLength(2);
  const [first, second] = await files();
  expect(second).toBe(`${first} 2`);

  // The person edits one file and removes the other standup; choosing the folder again keeps the edit.
  await page.evaluate(([a, b]) => {
    const all = (window as unknown as W).previewFiles;
    all.set(`${a}/summary.md`, "My own words");
    for (const p of [...all.keys()]) if (p.startsWith(`${b}/`)) all.delete(p);
  }, [first!, second!]);
  await page.getByRole("button", { name: "Change" }).click();
  await expect.poll(files).toEqual([first, second]);
  expect(await page.evaluate((a) => (window as unknown as W).previewFiles.get(`${a}/summary.md`), first)).toBe("My own words");

  // Past the 30 Lobby keeps, a standup is still listed from the folder.
  await page.evaluate(() => (window as unknown as W).lobby.state.set("past", []));
  await page.getByRole("button", { name: "Change" }).click();
  await expect(page.locator(".was-list .was")).toHaveCount(2);
});

test("a host's page that comes back to a call being written down goes on writing it down", async () => {
  await page.goto(`${base}?hold=600000&noting=yes&heard=no`);
  await expect(page.getByRole("button", { name: "Turn off transcription" })).toBeVisible();
  await expect.poll(() => page.evaluate(() => (window as unknown as { previewSpeech: { opened: number[] } }).previewSpeech.opened.length), { timeout: 10_000 }).toBeGreaterThan(0);
});

test("a meeting where nobody starts the standup is still kept when it ends, with what was said, and saved to the folder", async () => {
  type F = { previewFiles: Map<string, string> };
  type W = { previewTools: Record<string, { execute: (input: unknown) => Promise<{ standups: { has_transcript: boolean; transcript?: string }[] }> }> };
  await page.goto(`${base}?hold=600000&folder=picked`);
  await expect(page.locator(".feed .line")).toHaveCount(5, { timeout: 10_000 });
  // Nobody presses Start standup; the host hangs up.
  await page.getByRole("button", { name: "End meeting" }).click();
  await expect(page.getByRole("heading", { name: "Standup room" })).toBeVisible();
  await expect(page.locator(".was-list .was")).toHaveCount(2);
  const kept = await page.evaluate(async () => (await (window as unknown as W).previewTools.list_standups!.execute({ transcript: true })).standups[0]);
  expect(kept?.transcript).toMatch(/^Theo: Passkey sign-in is in review\./);
  await expect.poll(() => page.evaluate(() => [...(window as unknown as F).previewFiles.entries()].filter(([path]) => !path.startsWith("2026-11-03") && path.endsWith("/transcript.md")).map(([, text]) => text)[0] ?? "")).toContain("**Theo:** Passkey sign-in is in review.");
});

test("a meeting where someone only added a task is kept, with the task in the folder", async () => {
  type F = { previewFiles: Map<string, string> };
  await page.goto(`${base}?room=t${Date.now()}&name=Alex&speech=none&agent=off&folder=picked`);
  await openNotes(page, "Tasks");
  await page.locator(".raise-text").fill("Renew the certificate");
  await page.keyboard.press("Enter");
  await expect(page.locator(".thing-text")).toHaveText("Renew the certificate");
  await page.getByRole("button", { name: "End meeting" }).click();
  await expect(page.locator(".was-list .was")).toHaveCount(2);
  await expect.poll(() => page.evaluate(() => [...(window as unknown as F).previewFiles.entries()].filter(([path]) => !path.startsWith("2026-11-03") && path.endsWith("/tasks.md")).map(([, text]) => text)[0] ?? "")).toContain("Renew the certificate");
});

test("a past standup opens with its summary, transcript and tasks, each to copy; one found only in the folder is read from its files", async () => {
  // What the page copies is caught here: a headless browser's clipboard cannot be read back.
  await page.addInitScript(() => { Object.defineProperty(navigator, "clipboard", { value: { writeText: async (t: string) => { (window as unknown as { copied: string }).copied = t; } } }); });
  const copied = () => page.evaluate(() => (window as unknown as { copied: string }).copied);
  await page.goto(`${base}?as=none&folder=picked`);
  await expect(page.locator(".was-list .was")).toHaveCount(2);

  // The one Lobby kept: written out from what it kept.
  await page.locator(".was-list .was").first().click();
  await expect(page.locator("main.start:not(.waiting)")).toBeHidden();
  await expect(page.getByRole("heading", { name: "Daily meeting" })).toBeVisible();
  await expect(page.locator(".view-when")).toHaveText(/\(6:12\)$/);
  await expect(page.locator(".view-seg [aria-pressed=true]")).toHaveText("Summary");
  await expect(page.locator(".view-body")).toContainText("Shipped the invoice export.");
  await expect(page.locator(".view-body")).not.toContainText("# Daily meeting");
  await page.getByRole("button", { name: "Copy summary" }).click();
  await expect(page.getByRole("button", { name: "Copied" })).toBeVisible();
  expect(await copied()).toMatch(/^# Daily meeting\n/);
  await page.locator(".view-seg").getByRole("button", { name: "Tasks" }).click();
  await expect(page.locator(".view-body li")).toHaveText("Blocker, Theo: Waiting on the staging database.");
  await page.getByRole("button", { name: "Copy tasks" }).click();
  expect(await copied()).toContain("- [ ] Blocker, Theo: Waiting on the staging database.");
  await page.locator(".view-seg").getByRole("button", { name: "Transcript" }).click();
  await expect(page.locator(".view-body")).toHaveText("Transcription was off.");
  // Back, by its button or Escape.
  await page.keyboard.press("Escape");
  await expect(page.getByRole("heading", { name: "Standup room" })).toBeVisible();
  await expect(page.locator(".view")).toBeHidden();

  // The one only the folder has: its three files.
  await page.locator(".was-list .was").last().click();
  await expect(page.locator(".view-when")).toHaveText("Tuesday, November 3, 2026, 9:30 AM (4:10)");
  await expect(page.locator(".view-body")).toContainText("Send the invoice export for review.");
  await page.locator(".view-seg").getByRole("button", { name: "Transcript" }).click();
  await expect(page.locator(".view-body")).toHaveText("Maya: The invoice export is done.");
  await page.getByRole("button", { name: "Back" }).click();
  await expect(page.locator(".was-list .was")).toHaveCount(2);
});

type T = { previewTeam: { offline: () => void; online: () => void }; previewWake: (() => void)[]; previewNotes?: { title: string; body: string }[] };
const soon = (min: number) => { const d = new Date(Date.now() + min * 60_000); return new Date(d.getTime() - d.getTimezoneOffset() * 60_000).toISOString().slice(0, 16); };

test("the next standup is planned in the team's folder: offered until one is picked, then set, moved and called off for everyone, offline too", async () => {
  // A Lobby with no folders offers nothing; one with them asks for the team's own.
  await page.goto(`${base}?as=none&folder=no`);
  await expect(page.locator(".next")).toBeHidden();
  await page.goto(`${base}?as=none`);
  await expect(page.locator(".next-text")).toContainText("Plan standups in a folder your team shares.");
  await page.getByRole("button", { name: "Choose team folder" }).click();
  await expect(page.locator(".next-when")).toHaveText("No standup planned");
  await expect(page.getByRole("button", { name: "Call it off" })).toBeHidden();

  // Two people with the same folder.
  await page.goto(`${base}?as=none&team=one`);
  const ben = await context.newPage();
  watch(ben);
  await ben.goto(`${base}?as=none&team=one`);
  const look = (p: Page) => p.evaluate(() => { window.dispatchEvent(new Event("focus")); });
  const when = (p: Page) => p.locator(".next-when");
  await expect(when(ben)).toHaveText("No standup planned");
  await ben.evaluate(() => (window as unknown as T).previewTeam.offline());

  // A time that has passed is refused; every weekday is kept.
  await page.getByRole("button", { name: "Plan a standup" }).click();
  await expect(page.getByLabel("First one")).toBeFocused();
  await page.getByLabel("First one").fill("2020-01-06T10:00");
  await page.getByLabel("Repeats").selectOption("once");
  await page.getByRole("button", { name: "Save for everyone" }).click();
  await expect(page.locator(".next-problem")).toHaveText("That time has passed. Pick a later one.");
  await page.getByLabel("First one").fill(soon(24 * 60));
  await page.getByRole("button", { name: "Save for everyone" }).click();
  await expect(when(page)).toHaveText(/^Tomorrow, /);

  // Ben is offline and sees nothing of it until the drive is back.
  await look(ben);
  await expect(when(ben)).toHaveText("No standup planned");
  await ben.evaluate(() => (window as unknown as T).previewTeam.online());
  await look(ben);
  await expect(when(ben)).toHaveText(/^Tomorrow, /);
  // Ben calls it off, for both.
  await ben.getByRole("button", { name: "Call it off" }).click();
  await expect(when(ben)).toHaveText("No standup planned");
  await look(page);
  await expect(when(page)).toHaveText("No standup planned");
});

test("Return in the time field saves the plan, once however long it is held, and not from the calendar button", async () => {
  await page.goto(`${base}?as=none&team=keys`);
  // How many times this person's plan was saved, as its file in the team's folder counts it.
  const saves = () => page.evaluate(() => { const [f] = Object.values((window as unknown as { previewTeam: { read(): Record<string, { text: string }> } }).previewTeam.read()); return f ? (JSON.parse(f.text) as { count: number }).count : 0; });
  const plan = page.getByRole("button", { name: /^(Plan a standup|Change time)$/ }), first = page.getByLabel("First one"), form = page.locator(".next-form");
  await plan.click();
  await first.fill("2020-01-06T10:00");
  await page.getByLabel("Repeats").selectOption("once");
  await first.press("Enter");
  await expect(page.locator(".next-problem")).toHaveText("That time has passed. Pick a later one.");
  await first.fill(soon(24 * 60));
  // The calendar button is the last stop inside the field: Return opens the calendar there.
  await page.getByLabel("Repeats").focus();
  await page.keyboard.press("Shift+Tab");
  await page.keyboard.press("Enter");
  await page.keyboard.press("Escape");
  await page.waitForTimeout(300);
  expect(await saves()).toBe(0);
  if (await form.isHidden()) await plan.click();
  await first.fill(soon(24 * 60));
  for (let i = 0; i < 8; i++) { await page.keyboard.down("Enter"); await page.waitForTimeout(50); }
  await page.keyboard.up("Enter");
  await expect(page.locator(".next-when")).toHaveText(/^Tomorrow, /);
  await page.waitForTimeout(300);
  await expect(form).toBeHidden();
  expect(await saves()).toBe(1);
});

test("a reminder comes once for a standup about to start, and the widget says when the next one is", async () => {
  await page.goto(`${base}?as=none&team=two`);
  await page.getByRole("button", { name: "Plan a standup" }).click();
  await page.getByLabel("First one").fill(soon(8));
  await page.getByLabel("Repeats").selectOption("once");
  await page.getByRole("button", { name: "Save for everyone" }).click();
  await expect(page.locator(".next-has")).toBeVisible();
  const wake = () => page.evaluate(() => { for (const f of (window as unknown as T).previewWake) f(); });
  const notes = () => page.evaluate(() => (window as unknown as T).previewNotes ?? []);
  await wake();
  await page.getByRole("button", { name: "Remind me before it starts" }).click();
  await expect(page.getByRole("button", { name: "Stop reminding me" })).toBeVisible();
  expect(await notes()).toHaveLength(0);
  await wake();
  await expect.poll(notes).toHaveLength(1);
  expect((await notes())[0]!.title).toMatch(/^Standup at \d/);
  await wake();
  await page.waitForTimeout(300);
  expect(await notes()).toHaveLength(1);
  const widget = await context.newPage();
  watch(widget);
  await widget.goto(`${base.replace("page.html", "widget.html")}?as=none&team=two`);
  await expect(widget.locator(".state")).toHaveText(/^(Today|Tomorrow), /);
});

test("the widget says whether a standup is on and how many people are in it, with no buttons", async () => {
  const widget = base.replace("page.html", "widget.html");
  await page.goto(`${widget}?as=none`);
  await expect(page.locator(".state")).toHaveText("No standup");
  await expect(page.locator(".dot")).toBeHidden();
  // The picture: the table alone and faint, with nobody around it.
  await expect(page.locator(".mark .table")).toHaveAttribute("fill-opacity", ".1");
  await expect(page.locator(".mark .seat")).toHaveCount(0);
  await page.goto(widget);
  await expect(page.locator(".state")).toHaveText("Live · 5 people");
  await expect(page.locator(".dot")).toBeVisible();
  // Live, the table is green and each person is a circle around it.
  await expect(page.locator(".mark .table.is-live")).toHaveCSS("fill", /rgb\((52, 211, 153|5, 150, 105)\)/);   // Lobby's green, dark or light
  await expect(page.locator(".mark .seat")).toHaveCount(5);
  await expect(page.locator("button")).toHaveCount(0);
});

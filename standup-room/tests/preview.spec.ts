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

// What the page keeps out of sight until it is opened: the notes on the right, and one of their tabs.
const openNotes = async (p: Page, tab?: "Summary" | "Tasks") => {
  if (await p.locator(".open-notes").isVisible()) await p.locator(".open-notes").click();
  if (tab) await p.locator(`.seg [data-tab="${tab.toLowerCase()}"]`).click();
};
// The host turns the notes on, which also takes them into the call.
const notesOn = async (p: Page) => { await openNotes(p); await p.locator(".notes-on").click(); };
const leaveStandup = async (p: Page) => { await p.getByRole("button", { name: "Leave", exact: true }).click(); await p.getByRole("menuitem", { name: "Leave standup" }).click(); };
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
const linked = (p: Page, to: number) => expect(p.locator(`.seat[data-p="${to}"]`)).toHaveAttribute("data-link", "connected", { timeout: 15_000 });

test("the host brings their agents' standup, shares it, runs the turns, and the standup is kept", async () => {
  await page.goto(base);
  await expect(page.locator(".seat")).toHaveCount(5);
  await expect(page.locator(".sq")).toHaveCount(5);
  // Their own update is theirs alone until the switch says everyone sees it.
  await page.locator(".seat.is-me").click();
  await page.getByRole("button", { name: "Bring from Agent standup" }).click();
  await expect(page.getByLabel("Your update")).toHaveValue(/Moved the session bar into the page/);
  await expect(page.locator(".share-say")).toHaveText("Only you see this");
  await page.getByLabel("Your update").fill("Moved the session bar into the page.\nNext: the reconnect notice.");
  await page.locator(".share").click();
  await expect(page.locator(".share")).toHaveAttribute("aria-checked", "true");
  await expect(page.locator(".share-say")).toHaveText("Everyone sees this");
  await expect(page.locator('.seat[data-update="shared"]')).toHaveCount(5, { timeout: 6000 });

  // Started, the squares are the queue: who is on, with their time, and who is next.
  await page.getByRole("button", { name: "Time and order" }).click();
  await page.getByRole("menuitemradio", { name: "60 seconds" }).click();
  await expect(page.getByRole("menuitemradio", { name: "60 seconds" })).toHaveAttribute("aria-checked", "true");
  await page.getByRole("button", { name: "Start standup" }).click();
  await expect(page.locator(".sq .tag-l")).toHaveText(["Now", "Next"]);
  await expect(page.locator(".seat.is-now .nm")).toHaveText("You");
  await expect(page.locator(".seat.is-now .sub")).toHaveText(/^0:5\d$/);
  await expect(page.locator(".seat:not(.is-now) .nm")).toHaveText(["Theo", "Priya", "Sam", "Jun"]);
  await expect(page.locator(".who-name")).toHaveText("You");
  await expect(page.locator(".who-sub")).toHaveText(/^0:5\d left$/);
  // Crew radio's collision arrives as a task once the standup starts.
  await openNotes(page, "Tasks");
  await expect(page.locator(".thing.is-heads-up .thing-text")).toHaveText("Theo · passkeys and Priya · billing-fix are both working in src/auth/.");

  await page.getByRole("button", { name: "Finish my standup" }).click();
  await expect(page.locator(".seat.is-now .nm")).toHaveText("Theo");
  await expect(page.locator(".sq .tag-l")).toHaveText(["Now", "Next", "Done"]);
  // The middle follows whoever speaks, with what they shared.
  await expect(page.locator(".who-name")).toHaveText("Theo");
  await expect(page.locator(".theirs .said")).toContainText("Passkey sign-in is in review.");
  // The made-up people hand over by themselves; the host can also move on for one of them.
  await page.getByRole("button", { name: "Pass to Priya" }).click();
  await expect(page.locator(".banner-text")).toHaveText(/Standup done in 0:\d\d/, { timeout: 15_000 });
  await expect(page.locator(".was")).toHaveCount(1);

  const tool = await page.evaluate(() => (window as unknown as { previewTools: Record<string, { execute: (i: unknown) => Promise<unknown> }> }).previewTools.list_standups!.execute({})) as { standups: { people: { name: string; update: string }[]; raised: { kind: string; from: string; to?: string }[] }[] };
  expect(tool.standups).toHaveLength(1);
  expect(tool.standups[0]!.people.map((x) => x.name)).toEqual(["Alex", "Theo", "Priya", "Sam", "Jun"]);
  expect(tool.standups[0]!.raised.map((x) => x.kind)).toEqual(["blocker", "question", "heads-up"]);

  await page.getByRole("button", { name: "New standup" }).click();
  await expect(page.getByRole("button", { name: "Start standup" })).toBeVisible();
  await expect(page.locator(".banner")).toBeHidden();
  await expect(page.locator(".thing")).toHaveCount(0);
});

test("the host changes who is next by dragging a square or from the keyboard; ending the standup is beside starting it", async () => {
  await page.goto(`${base}?hold=60000`);
  await page.getByRole("button", { name: "Start standup" }).click();
  // Whoever speaks fills the middle; Everyone shows the squares, where the order is changed.
  await expect(page.locator(".grid")).toBeHidden();
  await page.getByRole("button", { name: "Everyone" }).click();
  await expect(page.getByRole("button", { name: "Everyone" })).toBeHidden();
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

  // Still everyone, with whoever speaks marked and first; a click on a person shows them.
  await expect(page.locator(".sq .nm").first()).toHaveText("Sam");
  await page.locator('.sq[data-p="2"]').click();
  await expect(page.locator(".who-name")).toHaveText("Priya");
  await expect(page.locator(".who-sub")).toHaveText("Muted");
  await page.keyboard.press("Escape");
  await expect(page.locator(".grid")).toBeVisible();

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
  await page.getByLabel("Project", { exact: true }).fill("billing-api");
  await page.locator(".thing.is-blocker").getByRole("button", { name: "Save to Handoff notes" }).click();
  await expect(page.locator(".thing.is-blocker .thing-note")).toHaveText("Saved to Handoff notes, on billing-api.");
  await page.locator(".thing.is-question").getByRole("button", { name: "Send to my Ask-me desk" }).click();
  await expect(page.locator(".thing.is-question .thing-note")).toHaveText("On your Ask-me desk.");
  expect((await calls(page)).filter((c) => c.app !== "crew-radio")).toEqual([
    { app: "handoff-notes", tool: "add_note", input: { project: "billing-api", text: "The staging database is down, so the invoice test cannot run.", kind: "blocker", by: "Priya, in standup" } },
    { app: "ask-me-desk", tool: "ask_person", input: { project: "billing-api", question: "Can the recovery flow reuse the email code screen?", by: "Theo, in standup", context: "Asked in Standup room." } },
  ]);

  // Adding one, and taking it back.
  await page.getByLabel("What it is and who it is for").selectOption({ label: "Question for Priya" });
  await page.locator(".raise-text").fill("<b>When is staging back?</b>");
  await page.getByRole("button", { name: "Add", exact: true }).click();
  const mine = page.locator(".thing").nth(2);
  await expect(mine.locator(".thing-text")).toHaveText("<b>When is staging back?</b>");
  await expect(mine.locator(".thing-who")).toHaveText("Question from you to Priya");
  await expect(mine.getByRole("button", { name: "Send to my Ask-me desk" })).toHaveCount(0);
  await mine.getByRole("button", { name: "Remove" }).click();
  await expect(page.locator(".thing")).toHaveCount(2);
});

test("without the other microapps, each button says what is missing and the standup still runs", async () => {
  await page.goto(`${base}?apps=none`);
  await page.locator(".seat.is-me").click();
  await page.getByRole("button", { name: "Bring from Agent standup" }).click();
  await expect(page.locator(".mine-note")).toHaveText("Couldn’t reach Agent standup: That microapp is not installed.");
  await openNotes(page, "Tasks");
  await page.locator(".thing.is-blocker").getByRole("button", { name: "Save to Handoff notes" }).click();
  await expect(page.locator(".thing.is-blocker .thing-note")).toHaveText("Couldn’t reach Handoff notes: That microapp is not installed.");
  await page.getByRole("button", { name: "Start standup" }).click();
  await expect(page.locator(".seat.is-now .nm")).toHaveText("You");
  await expect(page.locator(".thing.is-heads-up")).toHaveCount(0);
});

test("a guest sees the host's standup, speaks on their turn, and cannot run it", async () => {
  await page.goto(`${base}?as=guest&hold=600`);
  await expect(page.locator(".seat")).toHaveCount(5);
  await expect(page.locator(".su")).toBeHidden();
  await expect(page.locator(".su-split")).toBeHidden();
  await expect(page.getByRole("button", { name: "Copy invitation" })).toBeHidden();
  await page.locator(".seat.is-me").click();
  await page.getByLabel("Your update").fill("Session bar moved.");
  await page.locator(".share").click();
  // The made-up host starts once this person has shared; their turn comes third.
  await expect(page.locator(".seat.is-now.is-me")).toHaveCount(1, { timeout: 15_000 });
  await expect(page.locator(".who-name")).toHaveText("You");
  await expect(page.locator(".seat[draggable=true]")).toHaveCount(0);
  await expect(page.locator(".turn")).toHaveText("Finish my standup");
  await expect(page.locator(".su")).toBeHidden();
  await page.getByRole("button", { name: "Finish my standup" }).click();
  await expect(page.locator(".turn")).toBeHidden();
  await expect(page.locator(".banner-text")).toHaveText(/Standup done/, { timeout: 15_000 });
  await expect(page.locator(".su")).toBeHidden();
  await page.getByRole("button", { name: "Summary", exact: true }).first().click();
  await expect(page.getByRole("button", { name: "Copy summary" })).toBeVisible();
  await expect(page.locator(".sum")).toContainText("Session bar moved.");
  await expect(page.getByRole("button", { name: "Write the notes" })).toBeHidden();
  // The way out asks once more, so a slip of the hand does not leave.
  await page.getByRole("button", { name: "Leave", exact: true }).click();
  await expect(page.getByRole("menuitem", { name: "Leave standup" })).toBeVisible();
  await expect(page.getByRole("menuitem")).toHaveCount(1);
});

test("two people in a standup are in its call and hear each other, with nothing to join; mute stops the sound; leaving ends the link", async () => {
  type V = { standupVoice: { received: () => Promise<Record<number, number>>; state: { links: Map<number, string> } } };
  const room = `r${Date.now()}`;
  await page.goto(`${base}?room=${room}&name=Alex`);
  const guest = await context.newPage();
  watch(guest);
  await guest.goto(`${base}?room=${room}&you=1&name=Theo`);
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
  await expect(page.locator(".seat.is-talking")).not.toHaveCount(0, { timeout: 10_000 });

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
  // Nobody is picked while a screen is shown: no way back to everyone is needed.
  await expect(page.getByRole("button", { name: "Everyone" })).toBeHidden();
  await page.screenshot({ path: "test-results/screens.png" });

  // Your own screen joins them; showing it again stops it.
  await page.getByRole("button", { name: "Show your screen" }).click();
  await expect(page.locator(".shot")).toHaveCount(3);
  await expect(page.locator('.shot[data-p="0"] .nm')).toHaveText("You");
  await page.getByRole("button", { name: "Stop showing your screen" }).click();
  await expect(page.locator(".shot")).toHaveCount(2);

  // Lobby refuses a screen to a microapp today: it says so, and nothing changes.
  await page.goto(`${base}?display=blocked&heard=no`);
  await expect(page.locator('.seat[data-p="0"]')).toHaveAttribute("data-voice", "on");
  await page.getByRole("button", { name: "Show your screen" }).click();
  await expect(page.locator(".toast")).toHaveText("Lobby doesn’t let Standup room show your screen yet.");
  await expect(page.locator(".shot")).toHaveCount(0);
});

test("notes are off until the host turns them on; then the host's page writes down each voice, a stream a person", async () => {
  type S = { previewSpeech: { opened: number[]; closed: number[]; terms: string[]; samples: Record<number, number>; off(): void } };
  const speech = (p: Page) => p.evaluate(() => { const s = (window as unknown as S).previewSpeech; return { opened: s.opened, closed: s.closed, terms: s.terms, samples: s.samples }; });
  const room = `r${Date.now()}`;
  await page.goto(`${base}?room=${room}&name=Alex`);
  const guest = await context.newPage();
  watch(guest);
  await guest.goto(`${base}?room=${room}&you=1&name=Theo`);
  await expect(page.locator(".seat")).toHaveCount(2);

  // In the call with notes off: nothing is written down, and both are told the same.
  await linked(page, 1);
  await page.waitForTimeout(1500);
  expect((await speech(page)).opened).toEqual([]);
  await expect(page.locator(".noting")).toBeHidden();
  await openNotes(page);
  await openNotes(guest);
  await expect(page.locator(".blank-title")).toHaveText("Notes are off");
  await expect(guest.locator(".blank-text")).toHaveText("Alex can turn them on. Everyone sees when they are on.");
  await expect(guest.locator(".notes-on")).toBeHidden();

  // The host turns them on: each voice in the call is written down on the host's Mac, a stream a person, with the
  // names here as the words to spell right. The guest's Mac opens none.
  await page.locator(".notes-on").click();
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

  // The guest leaves: their stream closes. The host turns the notes off: nothing is listening any more.
  await leaveStandup(guest);
  await expect.poll(async () => (await speech(page)).closed).toEqual([2]);
  await expect(page.locator(".noting")).toBeVisible();
  await page.getByRole("button", { name: "Turn off notes" }).click();
  await expect.poll(async () => (await speech(page)).closed).toEqual([2, 1]);
  await expect(page.locator(".noting")).toBeHidden();
  await expect(page.locator('.seat[data-p="0"]')).toHaveAttribute("data-voice", "on");
  await guest.close();
});

test("a question asked aloud is answered aloud: a word at once, then the answer, into the call, and it stops when told", async () => {
  type S = { previewSpeech: { opened: number[]; said: string[]; hushes: number; hear(stream: number, text: string): boolean } };
  type K = { standupSpeaker: { talking: boolean }; standupVoice: { mix?: MediaStreamAudioDestinationNode; links: Map<number, { pc: RTCPeerConnection }> } };
  const said = (p: Page) => p.evaluate(() => (window as unknown as S).previewSpeech.said);
  const hear = (text: string) => page.evaluate((t) => (window as unknown as S).previewSpeech.hear(1, t), text);
  const room = `r${Date.now()}`;
  await page.goto(`${base}?room=${room}&name=Alex`);
  const guest = await context.newPage();
  watch(guest);
  await guest.goto(`${base}?room=${room}&you=1&name=Theo`);
  await linked(page, 1);
  await notesOn(page);
  await expect.poll(() => page.evaluate(() => (window as unknown as S).previewSpeech.opened.length), { timeout: 10_000 }).toBe(2);
  await expect(page.locator(".model")).toBeHidden();

  // Asked aloud: it says the agent's own few words about the question as soon as they are written, then the answer.
  expect(await hear("Lobby, who is blocked today?")).toBe(true);
  await expect.poll(() => said(page)).toEqual(["Blockers, let me round them up."]);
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
  await hear("Lobby, stop.");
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
  await expect(page.locator(".asking")).toBeHidden();
  // It is answered aloud, and nothing was kept as said: the question and its answer are all the transcript holds.
  await expect.poll(said, { timeout: 10_000 }).toHaveLength(2);
  await expect(page.locator(".noting")).toBeHidden();
  await openNotes(page);
  await expect(page.locator(".feed .answer")).toHaveCount(1);
  await expect(page.locator(".feed .line")).toHaveCount(0);
  await page.evaluate(() => { (window as unknown as S).previewSpeech.said.length = 0; });

  // With the notes on it is the same button, and what is said is kept.
  await page.getByRole("button", { name: "Turn on notes" }).click();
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
  await expect.poll(said, { timeout: 5_000 }).toEqual(["Blockers, let me round them up."]);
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
  const get = page.getByRole("button", { name: "Get its voice (170 MB)" });
  await expect(get).toBeVisible();
  await expect(page.locator(".notes-line")).toHaveText("To have it answer aloud, this Mac needs its voice once.");
  await page.evaluate(() => (window as unknown as S).previewSpeech.hear(1, "Lobby, who is blocked today?"));
  await expect(page.locator(".answer-text").last()).toContainText("Priya is blocked", { timeout: 10_000 });
  expect(await page.evaluate(() => (window as unknown as S).previewSpeech.said)).toEqual([]);
  await get.click();
  await expect(page.locator(".model")).toBeHidden({ timeout: 5_000 });
  await expect(page.locator(".notes-line")).toBeHidden();
  await page.evaluate(() => (window as unknown as S).previewSpeech.hear(1, "Lobby, are you there?"));
  await expect.poll(() => page.evaluate(() => (window as unknown as S).previewSpeech.said)).toEqual(["I’m here."]);
});

test("the host is told what speech to text lacks: the model once, its switch, or a Lobby without it; a guest is not", async () => {
  const model = page.getByRole("button", { name: "Get the speech model (270 MB)" });
  await page.goto(`${base}?room=m${Date.now()}&name=Alex&speech=missing`);
  await openNotes(page);
  await expect(model).toBeHidden();
  await page.locator(".notes-on").click();
  await expect(page.locator(".notes-line")).toHaveText("To write down the call, this Mac needs the speech model once.");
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
  await expect(page.locator(".notes-line")).toHaveText("Writing down the call needs a Mac with Apple silicon and macOS 26 or later.");
  await expect(model).toBeHidden();

  await page.goto(`${base}?as=guest&speech=missing`);
  await expect(page.getByRole("button", { name: "Mute", exact: true })).toBeVisible();
  await openNotes(page);
  await expect(model).toBeHidden();
  await expect(page.locator(".notes-line")).toBeHidden();
  await expect(page.locator(".notes-switch")).toBeHidden();
});

test("not in a session: the two ways in, notes off until asked for, a refusal in Lobby's words, and past standups to copy", async () => {
  await page.goto(`${base}?as=none`);
  await expect(page.getByRole("heading", { name: "Standup room" })).toBeVisible();
  await expect(page.locator(".app")).toBeHidden();
  const takes = page.getByRole("switch", { name: "Lobby takes notes" });
  await expect(takes).toHaveAttribute("aria-checked", "false");
  await takes.click();
  await expect(takes).toHaveAttribute("aria-checked", "true");
  await expect(page.getByRole("button", { name: "Join with an invitation" })).toBeVisible();
  await page.getByRole("button", { name: "Host a standup" }).click();
  await expect(page.locator(".problem")).toHaveText("Set a relay in settings first.");
  await expect(page.locator(".was-facts")).toHaveText("2 people, 6:12, 1 task");
  await page.getByRole("button", { name: "Clear" }).click();
  await expect(page.locator(".past-none")).toBeVisible();
});

test("the note taker shows what was said, answers a question someone said and one asked by holding the button, and the host's agent reads the project", async () => {
  type T = { previewTasks: { kind: string; keep?: boolean; project?: string; after?: string; prompt: string; data: string }[] };
  await page.goto(`${base}?reads=/Users/alex/code/billing-api`);
  await expect(page.locator(".noting")).toHaveText("Lobby is taking notes");
  // Nothing is on the right until someone opens it; a question asked just now opens over the dock by itself.
  await expect(page.locator(".insp")).toBeHidden();
  await openNotes(page);
  // Five lines were said; a person's name shows once for the lines they said in a row, and no half-said line stays.
  await expect(page.locator(".feed .line")).toHaveCount(5);
  await expect(page.locator(".feed .line.is-more")).toHaveCount(2);
  await expect(page.locator(".feed .line.is-live")).toHaveCount(0);
  await expect(page.locator(".feed .line").last()).toHaveText(/Theo\s*Hey Lobby, what is blocking us right now\?/);
  const first = page.locator(".feed .answer").first();
  await expect(first.locator(".answer-head")).toHaveText("Theo asked Lobby aloud");
  await expect(first.locator(".answer-q")).toHaveText("what is blocking us right now?");
  await expect(first.locator(".answer-text")).toHaveText(/^Priya is blocked on the staging database: it is down.*email code screen\.$/, { timeout: 10_000 });
  await expect(first.getByRole("button", { name: "Stop" })).toBeHidden();

  const tasks = await page.evaluate(() => (window as unknown as T).previewTasks);
  expect(tasks.map((t) => [t.kind, t.keep ?? null, t.project ?? null, t.after ?? null])).toEqual([["run", true, "/Users/alex/code/billing-api", null]]);
  expect(tasks[0]!.data).toContain("Question from Theo, asked aloud:\nwhat is blocking us right now?");
  await expect(page.getByRole("button", { name: "Copy transcript" })).toBeVisible();
});

test("holding the button asks the host's agent, which reads the project, and the next question follows on from the last", async () => {
  type T = { previewTasks: { kind: string; keep?: boolean; project?: string; after?: string; data: string }[] };
  await page.goto(`${base}?heard=no&reads=/Users/alex/code/billing-api`);
  await askAloud(page, "what is left");
  // Nothing opens for the answer: it is said aloud, and the orb turns until it is done.
  await expect(page.locator(".pop")).toHaveCount(0);
  await expect(page.locator(".hold")).toHaveAttribute("data-s", "thinking", { timeout: 10_000 });
  await expect(page.locator(".hold")).toHaveAttribute("data-s", "idle", { timeout: 10_000 });
  await askAloud(page, "who goes after Theo");
  await openNotes(page);
  await expect(page.locator(".feed .answer")).toHaveCount(2, { timeout: 10_000 });
  await expect(page.locator(".feed .answer").nth(1).locator(".answer-text")).toHaveText(/email code screen\.$/, { timeout: 10_000 });
  const tasks = await page.evaluate(() => (window as unknown as T).previewTasks);
  expect(tasks.map((t) => [t.kind, t.keep ?? null, t.project ?? null, t.after ?? null])).toEqual([["run", true, "/Users/alex/code/billing-api", null], ["followUp", null, null, "task-1"]]);
});

test("a guest with the notes off sees why; with the agent's switch off, a question asked aloud shows why", async () => {
  await page.goto(`${base}?as=guest&heard=no&agent=off`);
  await expect(page.locator(".seat")).toHaveCount(5);
  await expect(page.locator(".noting")).toBeHidden();
  await openNotes(page);
  await expect(page.locator(".blank-title")).toHaveText("Notes are off");
  await expect(page.locator(".blank-text")).toHaveText("Maya can turn them on. Everyone sees when they are on.");
  await expect(page.locator(".feed")).toBeHidden();
  await expect(page.getByRole("button", { name: "Copy transcript" })).toBeHidden();
  await page.goto(`${base}?heard=no&agent=off`);
  await askAloud(page, "what is left");
  await openNotes(page);
  await expect(page.locator(".feed .answer .answer-status")).toHaveText(/./, { timeout: 15_000 });
  await expect(page.locator(".feed .answer .answer-status")).toHaveText("Turn on “Read files with your agent” for Standup room in settings.");
  await expect(page.locator(".toast")).toHaveText("Turn on “Read files with your agent” for Standup room in settings.");
});

test("after the standup the host has the note taker write the notes, and they are kept with it for agents to read", async () => {
  type W = { previewTools: Record<string, { execute: (input: unknown) => Promise<{ standups: { note_taker?: { asked_by: string; asked: string; answer: string }[] }[] }> }> };
  await page.goto(`${base}?hold=200`);
  await expect(page.locator(".feed .answer .answer-text")).toHaveText(/email code screen\.$/, { timeout: 10_000 });
  await page.getByRole("button", { name: "Start standup" }).click();
  await page.getByRole("button", { name: "Finish my standup" }).click();
  await expect(page.locator(".banner-text")).toHaveText(/Standup done/, { timeout: 15_000 });
  // The summary is the standup as it stands until the notes are written.
  await page.getByRole("button", { name: "Summary", exact: true }).first().click();
  await expect(page.locator(".sum")).toContainText("Passkey sign-in is in review.");
  await page.getByRole("button", { name: "Write the notes" }).click();
  await expect(page.locator(".sum")).toHaveText(/Theo: passkey sign-in is in review[^]*Next: Theo asks Maya about the email code screen\.$/, { timeout: 10_000 });
  await expect(page.getByRole("button", { name: "Write them again" })).toBeVisible();
  await expect.poll(async () => (await page.evaluate(() => (window as unknown as W).previewTools.list_standups!.execute({}))).standups[0]?.note_taker?.map((n) => n.asked_by)).toEqual(["Theo", "Alex"]);
});
